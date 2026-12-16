"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, assertCan } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { DEFAULT_FAMILY_POLICY, type FamilyPolicy } from "@/lib/family-policy";
import { REGION_PACKS, getRegion, getExchange, validateNationalId } from "@/regions";
import { encryptField, lookupHash, newCardNumber } from "@/lib/crypto";
import { ipsForPatient } from "@/lib/ips-data";
import type { ActionResult } from "./ward";

async function admin() {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  assertCan(user, "admin.manage", { tenantId: user.tenantId });
  return user;
}

export async function savePolicy(form: FormData) {
  const user = await admin();
  const policy = Object.fromEntries(Object.keys(DEFAULT_FAMILY_POLICY).map((k) => [k, form.get(k) === "on"])) as FamilyPolicy;
  policy.resultsNeedDoctorRelease = true; // not switchable: results always need a doctor's release
  await db.$transaction(async (tx) => {
    await tx.tenant.update({ where: { id: user.tenantId }, data: { familyPolicy: policy } });
    await writeAudit(user, { action: "settings.familyPolicy", entityType: "Tenant", entityId: user.tenantId, detail: policy }, tx);
  });
  revalidatePath("/admin/settings");
}

export async function setRegion(form: FormData) {
  const user = await admin();
  const code = String(form.get("region"));
  if (!REGION_PACKS[code]) throw new Error("Unknown region pack");
  await db.$transaction(async (tx) => {
    await tx.tenant.update({ where: { id: user.tenantId }, data: { regionCode: code } });
    await writeAudit(user, { action: "settings.region", entityType: "Tenant", entityId: user.tenantId, detail: { region: code } }, tx);
  });
  revalidatePath("/", "layout");
}

/** Link every active admission to the national exchange through the region's adapter. */
export async function linkToExchange(_: ActionResult | null): Promise<ActionResult> {
  const user = await admin();
  const tenant = await db.tenant.findUniqueOrThrow({ where: { id: user.tenantId } });
  const region = getRegion(tenant.regionCode);
  const exchange = getExchange(region);
  const encs = await db.encounter.findMany({ where: { tenantId: user.tenantId, status: "ACTIVE" }, include: { patient: true } });
  let linked = 0;
  let mock = false;
  for (const e of encs) {
    const ref = e.patient.idValueHash ?? e.patient.cardNumber;
    const link = await exchange.linkCareContext({ patientRef: ref, encounterId: e.id, display: e.reason });
    if (!link.ok) continue;
    const bundle = await ipsForPatient(e.patientId, { name: user.name, organisation: user.tenantName });
    const push = await exchange.pushDocument({ patientRef: ref, bundle });
    await writeAudit(user, { action: "exchange.link", entityType: "Encounter", entityId: e.id, patientId: e.patientId, detail: { exchange: exchange.name, reference: link.data.reference, receipt: push.ok ? push.data.receipt : null, mock: link.mock } });
    mock = mock || link.mock;
    linked++;
  }
  revalidatePath("/admin");
  return { ok: true, message: `${linked} admissions linked via ${exchange.name}${mock ? " (mock mode: no network call was made)" : ""}` };
}

/** CSV import: name,sex,birthDate,phone,idType,idValue */
export async function importPatients(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await admin();
  const tenant = await db.tenant.findUniqueOrThrow({ where: { id: user.tenantId } });
  const region = getRegion(tenant.regionCode);
  const file = form.get("file");
  const text = file instanceof File && file.size ? await file.text() : String(form.get("csv") ?? "");
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!rows.length) return { ok: false, error: "Nothing to import" };
  const header = rows[0].toLowerCase().replace(/\s/g, "");
  const body = header.startsWith("name,") ? rows.slice(1) : rows;
  if (body.length > 5000) return { ok: false, error: "Import at most 5,000 rows at a time" };
  const errors: string[] = [];
  let created = 0;
  for (const [i, line] of body.entries()) {
    const [name, sex, birth, phone, idType, idValue] = line.split(",").map((s) => s?.trim());
    const n = i + 2;
    if (!name || !["M", "F", "O"].includes((sex ?? "").toUpperCase())) {
      errors.push(`Row ${n}: name and sex (M/F/O) are required`);
      continue;
    }
    const bd = new Date(birth);
    if (Number.isNaN(bd.getTime())) {
      errors.push(`Row ${n}: birth date must be YYYY-MM-DD`);
      continue;
    }
    if (idType && idValue) {
      const err = validateNationalId(region, idType, idValue);
      if (err) {
        errors.push(`Row ${n}: ${err}`);
        continue;
      }
      if (await db.patient.findUnique({ where: { idValueHash: lookupHash(idValue) } })) {
        errors.push(`Row ${n}: a patient with this ${idType} already exists`);
        continue;
      }
    }
    await db.patient.create({
      data: {
        tenantId: user.tenantId, cardNumber: newCardNumber(), name, sex: sex.toUpperCase(), birthDate: bd, phone: phone || null,
        idType: idType || null, idValueEnc: idValue ? encryptField(idValue) : null, idValueHash: idValue ? lookupHash(idValue) : null,
      },
    });
    created++;
  }
  await writeAudit(user, { action: "import.patients", entityType: "Patient", detail: { created, errors: errors.length } });
  revalidatePath("/admin/import");
  return errors.length ? { ok: false, error: `${created} imported. ${errors.length} skipped:\n${errors.slice(0, 20).join("\n")}` } : { ok: true, message: `${created} patients imported` };
}
