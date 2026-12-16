"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assertCan, regionOf } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { publishToFamily } from "@/lib/care";
import { draftDischargeSummary } from "@/lib/discharge";
import type { ActionResult } from "./ward";

async function encounterOf(id: string) {
  const enc = await db.encounter.findUnique({ where: { id } });
  if (!enc) throw new Error("Admission not found");
  return enc;
}

export async function addOrder(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const user = await requireUser(["DOCTOR"]);
    const enc = await encounterOf(String(form.get("encounterId")));
    assertCan(user, "order.create", { tenantId: enc.tenantId });
    const drug = String(form.get("drug") ?? "").trim();
    const dose = String(form.get("dose") ?? "").trim();
    const route = String(form.get("route") ?? "").trim();
    const times = String(form.get("times") ?? "")
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!drug || !dose || !route) return { ok: false, error: "Drug, dose and route are required" };
    if (!times.length || !times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return { ok: false, error: "Times must look like 08:00, 20:00" };
    const allergies = await db.allergy.findMany({ where: { patientId: enc.patientId } });
    const clash = allergies.find((a) => drug.toLowerCase().includes(a.substance.toLowerCase().slice(0, 6)));
    if (clash && form.get("override") !== "yes") return { ok: false, error: `Allergy alert: patient is allergic to ${clash.substance}. Tick "override" to order anyway.` };
    await db.$transaction(async (tx) => {
      const o = await tx.medicationOrder.create({
        data: { encounterId: enc.id, drug, dose, route, times: [...new Set(times)].sort(), instructions: String(form.get("instructions") ?? "").trim() || null, orderedBy: user.name, startAt: new Date() },
      });
      await writeAudit(user, { action: "order.create", entityType: "MedicationOrder", entityId: o.id, patientId: enc.patientId, detail: { drug, dose, route, times, allergyOverride: Boolean(clash) } }, tx);
    });
    revalidatePath(`/doctor/${enc.patientId}`);
    return { ok: true, message: `${drug} ordered` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save" };
  }
}

export async function stopOrder(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const o = await db.medicationOrder.findUnique({ where: { id: String(form.get("orderId")) }, include: { encounter: true } });
  if (!o) throw new Error("Order not found");
  assertCan(user, "order.create", { tenantId: o.encounter.tenantId });
  await db.$transaction(async (tx) => {
    await tx.medicationOrder.update({ where: { id: o.id }, data: { status: "STOPPED", endAt: new Date() } });
    await writeAudit(user, { action: "order.stop", entityType: "MedicationOrder", entityId: o.id, patientId: o.encounter.patientId, detail: { drug: o.drug } }, tx);
  });
  revalidatePath(`/doctor/${o.encounter.patientId}`);
}

export async function releaseResult(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const s = await db.sampleOrder.findUnique({ where: { id: String(form.get("sampleId")) }, include: { encounter: true } });
  if (!s) throw new Error("Sample not found");
  assertCan(user, "result.release", { tenantId: s.encounter.tenantId });
  if (s.status !== "RESULTED" || s.releasedAt) return;
  const message = String(form.get("message") ?? "").trim().slice(0, 400);
  await db.$transaction(async (tx) => {
    await tx.sampleOrder.update({ where: { id: s.id }, data: { releasedAt: new Date(), releasedBy: user.name } });
    // Lab values from the same day are released with the sample
    const from = new Date((s.resultedAt ?? new Date()).getTime() - 12 * 3600_000);
    await tx.observation.updateMany({ where: { encounterId: s.encounterId, category: "LAB", effectiveAt: { gte: from }, verified: true }, data: { releasedToFamily: true } });
    await writeAudit(user, { action: "release", entityType: "SampleOrder", entityId: s.id, patientId: s.encounter.patientId, detail: { test: s.test, message: Boolean(message) } }, tx);
    await publishToFamily(tx, s.encounterId, { kind: "result_released", test: s.test, doctor: user.name, message: message || undefined });
  });
  revalidatePath(`/doctor/${s.encounter.patientId}`);
}

export async function verifyObservation(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const o = await db.observation.findUnique({ where: { id: String(form.get("observationId")) }, include: { patient: true } });
  if (!o) throw new Error("Not found");
  assertCan(user, "observation.verify", { tenantId: o.patient.tenantId });
  const decision = String(form.get("decision"));
  await db.$transaction(async (tx) => {
    if (decision === "reject") await tx.observation.delete({ where: { id: o.id } });
    else await tx.observation.update({ where: { id: o.id }, data: { verified: true } });
    await writeAudit(user, { action: decision === "reject" ? "observation.reject" : "observation.verify", entityType: "Observation", entityId: o.id, patientId: o.patientId, detail: { code: o.code, value: o.valueNum } }, tx);
  });
  revalidatePath(`/doctor/${o.patientId}`);
}

export async function generateDischargeDraft(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const enc = await encounterOf(String(form.get("encounterId")));
  assertCan(user, "discharge.finalise", { tenantId: enc.tenantId });
  const text = await draftDischargeSummary(enc.id, regionOf(user));
  await db.$transaction(async (tx) => {
    await tx.encounter.update({ where: { id: enc.id }, data: { dischargeSummary: text } });
    await writeAudit(user, { action: "discharge.draft", entityType: "Encounter", entityId: enc.id, patientId: enc.patientId }, tx);
  });
  revalidatePath(`/doctor/${enc.patientId}`);
}

export async function saveDischarge(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const enc = await encounterOf(String(form.get("encounterId")));
  assertCan(user, "discharge.finalise", { tenantId: enc.tenantId });
  const text = String(form.get("summary") ?? "").trim();
  const finalise = form.get("finalise") === "yes";
  if (text.length < 20) throw new Error("Summary is too short");
  await db.$transaction(async (tx) => {
    await tx.encounter.update({
      where: { id: enc.id },
      data: finalise
        ? { dischargeSummary: text, summaryFinalAt: new Date(), status: "DISCHARGED", dischargedAt: new Date(), bedId: null }
        : { dischargeSummary: text },
    });
    if (finalise) {
      await tx.medicationOrder.updateMany({ where: { encounterId: enc.id, status: "ACTIVE" }, data: { status: "COMPLETED", endAt: new Date() } });
      await publishToFamily(tx, enc.id, { kind: "discharged" });
    }
    await writeAudit(user, { action: finalise ? "discharge.finalise" : "discharge.save", entityType: "Encounter", entityId: enc.id, patientId: enc.patientId }, tx);
  });
  revalidatePath(`/doctor/${enc.patientId}`);
  if (finalise) redirect(`/doctor/${enc.patientId}`);
}
