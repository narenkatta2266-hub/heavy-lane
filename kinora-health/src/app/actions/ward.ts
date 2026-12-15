"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser, assertCan, regionOf } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { publishToFamily } from "@/lib/care";
import { buildDoses } from "@/lib/mar";
import { toMarOrders } from "@/lib/queries";
import { VITALS, INTAKE_OUTPUT } from "@/lib/lab-catalog";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

async function staffEncounter(encounterId: string) {
  const user = await requireUser();
  const enc = await db.encounter.findUnique({ where: { id: encounterId }, include: { bed: { include: { ward: true } } } });
  if (!enc) throw new Error("Admission not found");
  return { user, enc };
}

const DoseInput = z.object({
  encounterId: z.string().min(1),
  orderId: z.string().min(1),
  scheduledAt: z.string().datetime(),
  status: z.enum(["GIVEN", "HELD", "REFUSED"]),
  reason: z.string().max(300).optional(),
  clientId: z.string().min(8).max(64),
  actedAt: z.string().datetime().optional(), // when recorded offline, the real time of the action
});

/** Record a dose. Idempotent: an offline retry with the same clientId is a no-op. */
export async function recordDose(raw: z.input<typeof DoseInput>): Promise<ActionResult> {
  const parsed = DoseInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid dose data" };
  const input = parsed.data;
  try {
    const { user, enc } = await staffEncounter(input.encounterId);
    assertCan(user, "mar.record", { tenantId: enc.tenantId });
    if (input.status !== "GIVEN" && !input.reason?.trim()) return { ok: false, error: "Please give a reason" };

    const existing = await db.medicationAdministration.findUnique({ where: { clientId: input.clientId } });
    if (existing) return { ok: true, message: "Already recorded" };

    const order = await db.medicationOrder.findUnique({ where: { id: input.orderId } });
    if (!order || order.encounterId !== enc.id) return { ok: false, error: "Order not found for this patient" };
    const scheduledAt = new Date(input.scheduledAt);
    // The time must be one this order actually schedules.
    const region = regionOf(user);
    const valid = buildDoses(toMarOrders([order]), [], {
      from: new Date(scheduledAt.getTime() - 60000),
      to: new Date(scheduledAt.getTime() + 60000),
      now: new Date(),
      timeZone: region.timezone,
    }).some((d) => d.scheduledAt.getTime() === scheduledAt.getTime());
    if (!valid) return { ok: false, error: "That dose time is not on the order" };

    const actedAt = input.actedAt ? new Date(Math.min(new Date(input.actedAt).getTime(), Date.now())) : new Date();
    await db.$transaction(async (tx) => {
      const dup = await tx.medicationAdministration.findUnique({ where: { orderId_scheduledAt: { orderId: order.id, scheduledAt } } });
      if (dup) throw new Error(`Already recorded by ${dup.nurseName}`);
      const admin = await tx.medicationAdministration.create({
        data: {
          orderId: order.id, encounterId: enc.id, scheduledAt, status: input.status, actedAt,
          nurseId: user.id, nurseName: user.name, reason: input.reason?.trim() || null, clientId: input.clientId,
        },
      });
      await writeAudit(user, { action: `dose.${input.status.toLowerCase()}`, entityType: "MedicationAdministration", entityId: admin.id, patientId: enc.patientId, detail: { drug: order.drug, scheduledAt: input.scheduledAt, offline: Boolean(input.actedAt) } }, tx);
      await publishToFamily(tx, enc.id, { kind: "dose", status: input.status, drug: order.drug, nurse: user.name.split(" ")[0] });
    });
    revalidatePath(`/ward/${enc.id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save" };
  }
}

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

export async function recordVitals(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const { user, enc } = await staffEncounter(String(form.get("encounterId")));
    assertCan(user, "vitals.record", { tenantId: enc.tenantId });
    const fields: [keyof typeof VITALS, number | null, [number, number]][] = [
      ["systolic", num(form.get("systolic")), [40, 300]],
      ["diastolic", num(form.get("diastolic")), [20, 200]],
      ["heartRate", num(form.get("heartRate")), [20, 250]],
      ["spo2", num(form.get("spo2")), [50, 100]],
      ["temperature", num(form.get("temperature")), [90, 110]],
      ["respRate", num(form.get("respRate")), [4, 70]],
      ["glucose", num(form.get("glucose")), [10, 900]],
    ];
    const entered = fields.filter(([, v]) => v !== null);
    if (!entered.length) return { ok: false, error: "Enter at least one value" };
    for (const [k, v, [lo, hi]] of entered) {
      if (Number.isNaN(v) || (v as number) < lo || (v as number) > hi) return { ok: false, error: `${VITALS[k].display} looks wrong (${lo}–${hi})` };
    }
    const at = new Date();
    await db.$transaction(async (tx) => {
      await tx.observation.createMany({
        data: entered.map(([k, v]) => ({
          patientId: enc.patientId, encounterId: enc.id, category: "VITAL" as const, code: VITALS[k].code, display: VITALS[k].display,
          valueNum: v, unit: VITALS[k].unit, refLow: VITALS[k].refLow, refHigh: VITALS[k].refHigh, effectiveAt: at, recordedBy: user.name,
        })),
      });
      await writeAudit(user, { action: "vitals.record", entityType: "Observation", patientId: enc.patientId, detail: { count: entered.length } }, tx);
      await publishToFamily(tx, enc.id, { kind: "vitals", nurse: user.name.split(" ")[0] });
    });
    revalidatePath(`/ward/${enc.id}`);
    return { ok: true, message: "Vitals saved" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save" };
  }
}

export async function recordIO(form: FormData) {
  const { user, enc } = await staffEncounter(String(form.get("encounterId")));
  assertCan(user, "io.record", { tenantId: enc.tenantId });
  const kind = String(form.get("kind")) as keyof typeof INTAKE_OUTPUT;
  const value = Number(form.get("value"));
  const spec = INTAKE_OUTPUT[kind];
  if (!spec || !Number.isFinite(value) || value <= 0 || value > 5000) throw new Error("Invalid amount");
  await db.$transaction(async (tx) => {
    await tx.observation.create({
      data: { patientId: enc.patientId, encounterId: enc.id, category: "INTAKE_OUTPUT", code: spec.code, display: spec.display, valueNum: value, unit: spec.unit, effectiveAt: new Date(), recordedBy: user.name },
    });
    await writeAudit(user, { action: "io.record", entityType: "Observation", patientId: enc.patientId, detail: { kind, value } }, tx);
  });
  revalidatePath(`/ward/${enc.id}`);
}

export async function collectSample(form: FormData) {
  const user = await requireUser();
  const s = await db.sampleOrder.findUnique({ where: { id: String(form.get("sampleId")) }, include: { encounter: true } });
  if (!s) throw new Error("Sample not found");
  assertCan(user, "sample.collect", { tenantId: s.encounter.tenantId });
  if (s.status !== "ORDERED") return;
  await db.$transaction(async (tx) => {
    await tx.sampleOrder.update({ where: { id: s.id }, data: { status: "IN_LAB", collectedAt: new Date(), collectedBy: user.name } });
    await writeAudit(user, { action: "sample.collect", entityType: "SampleOrder", entityId: s.id, patientId: s.encounter.patientId, detail: { test: s.test } }, tx);
    await publishToFamily(tx, s.encounterId, { kind: "sample_collected", sample: s.type, test: s.test });
  });
  revalidatePath(`/ward/${s.encounterId}`);
  revalidatePath("/lab");
}

export async function addNote(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const { user, enc } = await staffEncounter(String(form.get("encounterId")));
    assertCan(user, "note.create", { tenantId: enc.tenantId });
    const text = String(form.get("text") ?? "").trim();
    const familyText = String(form.get("familyText") ?? "").trim();
    const kindRaw = String(form.get("kind") ?? (user.role === "DOCTOR" ? "ROUND" : "NURSING"));
    const kind = (["NURSING", "ROUND", "PROCEDURE", "HANDOVER"].includes(kindRaw) ? kindRaw : "NURSING") as "NURSING" | "ROUND" | "PROCEDURE" | "HANDOVER";
    if (text.length < 3) return { ok: false, error: "Write the note first" };
    if (text.length > 4000 || familyText.length > 500) return { ok: false, error: "Note is too long" };
    await db.$transaction(async (tx) => {
      const n = await tx.careNote.create({ data: { encounterId: enc.id, kind, text, familyText: familyText || null, authorName: user.name, authorRole: user.role as "NURSE" | "DOCTOR" } });
      await writeAudit(user, { action: "note.create", entityType: "CareNote", entityId: n.id, patientId: enc.patientId, detail: { kind, sharedWithFamily: Boolean(familyText) } }, tx);
      if (kind === "ROUND") await publishToFamily(tx, enc.id, { kind: "round", doctor: user.name, familyText: familyText || null });
      else if (familyText) await publishToFamily(tx, enc.id, { kind: "note", author: user.name.split(" ")[0], familyText });
    });
    revalidatePath(`/ward/${enc.id}`);
    revalidatePath(`/doctor/${enc.patientId}`);
    return { ok: true, message: familyText ? "Saved and shared with family" : "Saved (staff only)" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save" };
  }
}

export async function logFamilyCall(form: FormData) {
  const { user, enc } = await staffEncounter(String(form.get("encounterId")));
  assertCan(user, "familyCall.log", { tenantId: enc.tenantId });
  await db.familyCall.create({ data: { encounterId: enc.id, loggedBy: user.name } });
  revalidatePath(`/ward/${enc.id}`);
}
