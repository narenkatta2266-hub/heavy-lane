"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser, assertCan } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { putFile } from "@/lib/storage";
import { sha256Hex } from "@/lib/crypto";
import { extractPdfText } from "@/lib/pdf-text";
import { parseLabText } from "@/lib/lab-parser";
import type { ActionResult } from "./ward";

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain"]);
const KINDS = ["LAB_REPORT", "IMAGING", "PRESCRIPTION", "DISCHARGE_SUMMARY", "INSURANCE", "OTHER"] as const;

export async function uploadDocument(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const patient = await db.patient.findUnique({ where: { id: String(form.get("patientId")) } });
    if (!patient) return { ok: false, error: "Patient not found" };
    assertCan(user, "document.upload", { tenantId: patient.tenantId });

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file" };
    if (file.size > MAX_BYTES) return { ok: false, error: "File is larger than 15 MB" };
    if (!ALLOWED.has(file.type)) return { ok: false, error: "Use PDF, JPG, PNG, WEBP or TXT" };
    const kindRaw = String(form.get("kind"));
    const kind = (KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as (typeof KINDS)[number]) : "OTHER";
    const title = String(form.get("title") ?? "").trim() || file.name;
    const docDate = new Date(String(form.get("docDate") || new Date().toISOString().slice(0, 10)));
    if (Number.isNaN(docDate.getTime()) || docDate > new Date()) return { ok: false, error: "Report date looks wrong" };

    const buf = Buffer.from(await file.arrayBuffer());
    // Magic-number check: the extension alone is not trusted
    if (file.type === "application/pdf" && buf.subarray(0, 5).toString() !== "%PDF-") return { ok: false, error: "That file is not a real PDF" };
    const key = await putFile(patient.tenantId, buf, file.name.split(".").pop() ?? "bin");
    const pasted = String(form.get("pastedText") ?? "");
    const fromFile = file.type === "application/pdf" ? extractPdfText(buf) : file.type === "text/plain" ? buf.toString("utf8") : "";
    const text = [fromFile, pasted].filter(Boolean).join("\n");
    const parsed = kind === "LAB_REPORT" ? parseLabText(text) : [];

    const active = await db.encounter.findFirst({ where: { patientId: patient.id, status: "ACTIVE" } });
    await db.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          patientId: patient.id, encounterId: active?.id, kind, title, fileName: file.name.slice(0, 200), mime: file.type, size: file.size,
          storageKey: key, sha256: sha256Hex(buf), docDate, uploadedBy: user.name, facility: String(form.get("facility") ?? "").trim() || null, extractedText: text.slice(0, 20000) || null,
        },
      });
      if (parsed.length) {
        await tx.observation.createMany({
          data: parsed.map((p) => ({
            patientId: patient.id, category: "LAB" as const, code: p.code, display: p.display, valueNum: p.value, unit: p.unit, refLow: p.refLow ?? null, refHigh: p.refHigh ?? null,
            effectiveAt: docDate, recordedBy: user.name, source: "UPLOAD" as const, verified: false, documentId: doc.id,
          })),
        });
      }
      await writeAudit(user, { action: "document.upload", entityType: "Document", entityId: doc.id, patientId: patient.id, detail: { kind, title, extractedValues: parsed.length } }, tx);
    });
    revalidatePath(`/records/${patient.id}`);
    return { ok: true, message: parsed.length ? `Saved. ${parsed.length} lab values found — marked unverified until a doctor confirms.` : "Saved." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed" };
  }
}

export async function enterLabResult(form: FormData) {
  const user = await requireUser(["LAB", "DOCTOR"]);
  const s = await db.sampleOrder.findUnique({ where: { id: String(form.get("sampleId")) }, include: { encounter: true } });
  if (!s) throw new Error("Sample not found");
  assertCan(user, "sample.result", { tenantId: s.encounter.tenantId });
  const summary = String(form.get("summary") ?? "").trim();
  if (!summary) throw new Error("Enter the result");
  const values = parseLabText(String(form.get("values") ?? ""));
  await db.$transaction(async (tx) => {
    await tx.sampleOrder.update({ where: { id: s.id }, data: { status: "RESULTED", resultedAt: new Date(), resultSummary: summary, abnormal: form.get("abnormal") === "on" } });
    if (values.length) {
      await tx.observation.createMany({
        data: values.map((v) => ({
          patientId: s.encounter.patientId, encounterId: s.encounterId, category: "LAB" as const, code: v.code, display: v.display, valueNum: v.value, unit: v.unit,
          refLow: v.refLow ?? null, refHigh: v.refHigh ?? null, effectiveAt: new Date(), recordedBy: user.name, source: "LAB_INTERFACE" as const, verified: true,
        })),
      });
    }
    await writeAudit(user, { action: "sample.result", entityType: "SampleOrder", entityId: s.id, patientId: s.encounter.patientId, detail: { test: s.test, values: values.length } }, tx);
  });
  revalidatePath("/lab");
}

export async function orderSample(form: FormData) {
  const user = await requireUser(["DOCTOR"]);
  const enc = await db.encounter.findUnique({ where: { id: String(form.get("encounterId")) } });
  if (!enc) throw new Error("Admission not found");
  assertCan(user, "order.create", { tenantId: enc.tenantId });
  const type = String(form.get("type")) as "BLOOD" | "URINE" | "STOOL" | "CULTURE" | "SPUTUM" | "SWAB" | "OTHER";
  const test = String(form.get("test") ?? "").trim();
  if (!test) throw new Error("Name the test");
  await db.$transaction(async (tx) => {
    const so = await tx.sampleOrder.create({ data: { encounterId: enc.id, type, test, orderedAt: new Date(), orderedBy: user.name } });
    await writeAudit(user, { action: "sample.order", entityType: "SampleOrder", entityId: so.id, patientId: enc.patientId, detail: { type, test } }, tx);
  });
  revalidatePath(`/doctor/${enc.patientId}`);
}

export async function findPatient(form: FormData) {
  const q = String(form.get("q") ?? "").trim();
  redirect(`/records?q=${encodeURIComponent(q)}`);
}

