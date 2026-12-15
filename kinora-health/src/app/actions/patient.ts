"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, assertCan, regionOf } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

export async function grantConsent(form: FormData) {
  const user = await requireUser(["PATIENT"]);
  assertCan(user, "consent.manage", { patientId: user.patientId! });
  const region = regionOf(user);
  const purpose = region.consentPurposes.find((p) => p.code === String(form.get("purpose")));
  const grantee = String(form.get("grantee") ?? "").trim().slice(0, 120);
  if (!purpose || !grantee) throw new Error("Choose who and why");
  const days = Number(form.get("days")) || purpose.defaultDays;
  await db.$transaction(async (tx) => {
    const c = await tx.consent.create({
      data: { patientId: user.patientId!, granteeName: grantee, granteeKind: purpose.code === "care_updates" ? "guardian" : "facility", purpose: purpose.code, expiresAt: days ? new Date(Date.now() + days * 86400000) : null, grantedBy: user.name },
    });
    await writeAudit(user, { action: "grant", entityType: "Consent", entityId: c.id, patientId: user.patientId, detail: { purpose: purpose.code, grantee, days } }, tx);
  });
  revalidatePath("/me");
}

export async function revokeConsent(form: FormData) {
  const user = await requireUser(["PATIENT"]);
  const c = await db.consent.findUnique({ where: { id: String(form.get("consentId")) } });
  if (!c || c.patientId !== user.patientId) throw new Error("Not found");
  await db.$transaction(async (tx) => {
    await tx.consent.update({ where: { id: c.id }, data: { revokedAt: new Date() } });
    await writeAudit(user, { action: "revoke", entityType: "Consent", entityId: c.id, patientId: user.patientId, detail: { purpose: c.purpose } }, tx);
  });
  revalidatePath("/me");
}

export async function requestDataRight(form: FormData) {
  const user = await requireUser(["PATIENT"]);
  const type = String(form.get("type"));
  if (!["EXPORT", "CORRECT", "ERASE"].includes(type)) throw new Error("Unknown request");
  await db.$transaction(async (tx) => {
    const r = await tx.dataRequest.create({ data: { patientId: user.patientId!, type: type as "EXPORT" | "CORRECT" | "ERASE", note: String(form.get("note") ?? "").slice(0, 500) || null } });
    await writeAudit(user, { action: "data_request", entityType: "DataRequest", entityId: r.id, patientId: user.patientId, detail: { type } }, tx);
  });
  revalidatePath("/me");
}
