/**
 * Demo data. Everything here is fictional: names, hospitals, phone numbers.
 * Scenario: a 78-year-old man admitted to ICU with pneumonia and sepsis, on day 4
 * of his stay, improving. His grandson and daughter follow updates in Gujarati and
 * Hindi. A second tenant on the GLOBAL pack shows Arabic (right-to-left).
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import { hashPassword, encryptField, lookupHash, newCardNumber } from "../src/lib/crypto";
import { auditHash, GENESIS_HASH } from "../src/lib/audit-chain";
import { buildDoses, type MarOrder } from "../src/lib/mar";
import { toFamilyMessage, DEFAULT_FAMILY_POLICY, type CareEvent } from "../src/lib/family-policy";
import { VITALS, INTAKE_OUTPUT } from "../src/lib/lab-catalog";

const db = new PrismaClient();
const PASSWORD = "kinora-demo";
const now = new Date();
const H = 3600_000;
const D = 24 * H;

// Deterministic randomness so every seed looks the same.
let s = 42;
const rand = () => ((s = (s * 1664525 + 1013904223) % 4294967296), s / 4294967296);
const jitter = (a: number, b: number) => a + rand() * (b - a);
const r1 = (v: number) => Math.round(v * 10) / 10;

async function reset() {
  const tables = [
    "OutboundMessage", "AuditEvent", "DataRequest", "Consent", "Observation", "Document", "FamilyCall",
    "FamilyUpdate", "CareNote", "SampleOrder", "MedicationAdministration", "MedicationOrder", "Encounter",
    "GuardianLink", "OtpCode", "Condition", "Allergy", "User", "Patient", "Bed", "Ward", "Tenant",
  ];
  for (const t of tables) await db.$executeRawUnsafe(`DELETE FROM "${t}"`);
}

/* ---------- audit rows written directly with the same hash chain ---------- */
const auditState = new Map<string, { seq: number; hash: string }>();
const auditRows: Prisma.AuditEventCreateManyInput[] = [];
function audit(
  tenantId: string,
  at: Date,
  actor: { id: string | null; name: string; role: string },
  action: string,
  entityType: string,
  entityId: string | null,
  patientId: string | null,
  detail: Record<string, unknown> = {},
) {
  const st = auditState.get(tenantId) ?? { seq: 0, hash: GENESIS_HASH };
  const fields = {
    tenantId, seq: st.seq + 1, at, actorId: actor.id, actorName: actor.name, actorRole: actor.role,
    action, entityType, entityId, patientId, detail, prevHash: st.hash,
  };
  const hash = auditHash(fields);
  auditRows.push({ ...fields, detail: detail as Prisma.InputJsonValue, hash });
  auditState.set(tenantId, { seq: fields.seq, hash });
}

/* ---------- a tiny valid PDF so the records vault has a real file ---------- */
function tinyPdf(lines: string[]): Buffer {
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const text = lines.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 16} Td (${esc(l)}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

async function storeFile(tenantId: string, name: string, data: Buffer) {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const { createHash } = await import("node:crypto");
  const key = `${tenantId}/seed-${name}`;
  const full = path.resolve(process.env.STORAGE_DIR || "./storage", key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return { key, sha256: createHash("sha256").update(data).digest("hex"), size: data.length };
}

async function main() {
  await reset();
  const pw = hashPassword(PASSWORD);

  /* ================= Tenant 1: India pack ================= */
  const t = await db.tenant.create({
    data: { name: "Sabarmati Care Hospital (demo)", city: "Ahmedabad", regionCode: "in", familyPolicy: DEFAULT_FAMILY_POLICY },
  });
  const icu = await db.ward.create({ data: { tenantId: t.id, name: "Medical ICU" } });
  const beds = await Promise.all(
    ["ICU-1", "ICU-2", "ICU-3", "ICU-4", "ICU-5", "ICU-6", "ICU-7", "ICU-8"].map((label) =>
      db.bed.create({ data: { wardId: icu.id, label } }),
    ),
  );
  const ward2 = await db.ward.create({ data: { tenantId: t.id, name: "General Ward B" } });
  await Promise.all(["B-01", "B-02", "B-03", "B-04"].map((label) => db.bed.create({ data: { wardId: ward2.id, label } })));

  const staff = async (login: string, name: string, role: "ADMIN" | "DOCTOR" | "NURSE" | "LAB" | "FRONT_DESK", title: string) =>
    db.user.create({ data: { tenantId: t.id, login, name, role, title, passwordHash: pw } });
  const admin = await staff("ADM001", "Kavita Shah", "ADMIN", "Quality & Operations Head");
  const drMehta = await staff("DR001", "Dr. Anil Mehta", "DOCTOR", "Intensivist");
  const drDesai = await staff("DR002", "Dr. Sneha Desai", "DOCTOR", "Consultant Physician");
  const nPriya = await staff("NR001", "Priya Parmar", "NURSE", "Staff Nurse, ICU");
  const nMeena = await staff("NR002", "Meena Solanki", "NURSE", "Staff Nurse, ICU");
  const nRahul = await staff("NR003", "Rahul Chauhan", "NURSE", "Night Nurse, ICU");
  const lab = await staff("LB001", "Jignesh Rana", "LAB", "Lab Technician");
  await staff("FD001", "Pooja Joshi", "FRONT_DESK", "Front Desk");
  const nurseAt = (d: Date) => {
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(d));
    return h >= 8 && h < 14 ? nPriya : h >= 14 && h < 20 ? nMeena : nRahul;
  };

  /* ---------- the main patient ---------- */
  const abha = "91-4567-8912-3456";
  const ramanlal = await db.patient.create({
    data: {
      tenantId: t.id, cardNumber: "KN-7Q4M-2HXA", name: "Ramanlal Patel", sex: "M",
      birthDate: new Date("1948-03-14"), phone: "9876500000", bloodGroup: "B+",
      idType: "ABHA", idValueEnc: encryptField(abha), idValueHash: lookupHash(abha),
      allergies: { create: [{ substance: "Penicillin", reaction: "Skin rash, itching", severity: "moderate" }] },
      conditions: {
        create: [
          { name: "Type 2 diabetes mellitus", code: "E11.9", onset: new Date("2009-06-01") },
          { name: "Hypertension", code: "I10", onset: new Date("2011-01-01") },
          { name: "Chronic kidney disease, stage 3", code: "N18.3", onset: new Date("2021-09-01") },
          { name: "Community-acquired pneumonia with sepsis", code: "J18.9", onset: new Date(now.getTime() - 4 * D) },
        ],
      },
    },
  });
  await db.user.create({
    data: { tenantId: t.id, login: "9876500000", name: "Ramanlal Patel", role: "PATIENT", phone: "9876500000", locale: "gu", patientId: ramanlal.id },
  });
  const nikhil = await db.user.create({
    data: { tenantId: t.id, login: "9876500001", name: "Nikhil Patel", role: "GUARDIAN", phone: "9876500001", locale: "gu" },
  });
  const sunita = await db.user.create({
    data: { tenantId: t.id, login: "9876500002", name: "Sunita Patel", role: "GUARDIAN", phone: "9876500002", locale: "hi" },
  });
  await db.guardianLink.createMany({
    data: [
      { patientId: ramanlal.id, userId: nikhil.id, relation: "Grandson", channel: "whatsapp" },
      { patientId: ramanlal.id, userId: sunita.id, relation: "Daughter", channel: "sms" },
    ],
  });

  const admittedAt = new Date(now.getTime() - 3 * D - 9.5 * H);
  await db.consent.createMany({
    data: [
      { patientId: ramanlal.id, granteeName: "Family: Nikhil Patel, Sunita Patel", granteeKind: "guardian", purpose: "care_updates", grantedAt: admittedAt, expiresAt: new Date(admittedAt.getTime() + 30 * D), grantedBy: "Nikhil Patel (on behalf of patient, at admission desk)" },
      { patientId: ramanlal.id, granteeName: "Star Health Insurance (demo)", granteeKind: "facility", purpose: "insurance_claim", grantedAt: admittedAt, expiresAt: new Date(admittedAt.getTime() + 90 * D), grantedBy: "Nikhil Patel" },
      { patientId: ramanlal.id, granteeName: "Sunrise Diagnostics (demo)", granteeKind: "facility", purpose: "treatment", grantedAt: new Date("2024-02-10"), expiresAt: new Date("2024-03-10"), revokedAt: new Date("2024-02-20"), grantedBy: "Ramanlal Patel" },
    ],
  });

  /* ---------- older history (outpatient + a 2024 admission) ---------- */
  const old1 = await db.encounter.create({
    data: { tenantId: t.id, patientId: ramanlal.id, kind: "OUTPATIENT", status: "DISCHARGED", reason: "Diabetes review", attendingName: "Dr. Sneha Desai", admittedAt: new Date("2023-08-12T05:00:00Z"), dischargedAt: new Date("2023-08-12T06:00:00Z") },
  });
  const old2 = await db.encounter.create({
    data: {
      tenantId: t.id, patientId: ramanlal.id, kind: "INPATIENT", status: "DISCHARGED", reason: "Acute kidney injury after dehydration",
      attendingName: "Dr. Sneha Desai", admittedAt: new Date("2024-05-03T09:00:00Z"), dischargedAt: new Date("2024-05-07T07:00:00Z"),
      dischargeSummary: "Admitted with vomiting and dehydration; creatinine 2.4 mg/dL on admission, improved to 1.6 with IV fluids. Metformin stopped; switched to linagliptin. Review creatinine in 4 weeks.",
      summaryFinalAt: new Date("2024-05-07T07:00:00Z"),
    },
  });
  const old3 = await db.encounter.create({
    data: { tenantId: t.id, patientId: ramanlal.id, kind: "OUTPATIENT", status: "DISCHARGED", reason: "Diabetes and kidney review", attendingName: "Dr. Sneha Desai", admittedAt: new Date("2025-11-20T05:00:00Z"), dischargedAt: new Date("2025-11-20T06:00:00Z") },
  });
  const histLab = (enc: string, at: string, code: string, display: string, v: number, unit: string, lo: number, hi: number) =>
    ({ patientId: ramanlal.id, encounterId: enc, category: "LAB" as const, code, display, valueNum: v, unit, refLow: lo, refHigh: hi, effectiveAt: new Date(at), recordedBy: "Lab interface", source: "LAB_INTERFACE" as const, releasedToFamily: true });
  await db.observation.createMany({
    data: [
      histLab(old1.id, "2023-08-12T05:30:00Z", "4548-4", "HbA1c", 7.9, "%", 4, 5.6),
      histLab(old1.id, "2023-08-12T05:30:00Z", "2160-0", "Creatinine", 1.3, "mg/dL", 0.7, 1.3),
      histLab(old2.id, "2024-05-03T10:00:00Z", "2160-0", "Creatinine", 2.4, "mg/dL", 0.7, 1.3),
      histLab(old2.id, "2024-05-05T06:00:00Z", "2160-0", "Creatinine", 1.9, "mg/dL", 0.7, 1.3),
      histLab(old2.id, "2024-05-07T06:00:00Z", "2160-0", "Creatinine", 1.6, "mg/dL", 0.7, 1.3),
      histLab(old2.id, "2024-05-03T10:00:00Z", "2823-3", "Potassium", 5.4, "mmol/L", 3.5, 5.1),
      histLab(old3.id, "2025-11-20T05:30:00Z", "4548-4", "HbA1c", 7.2, "%", 4, 5.6),
      histLab(old3.id, "2025-11-20T05:30:00Z", "2160-0", "Creatinine", 1.5, "mg/dL", 0.7, 1.3),
      histLab(old3.id, "2025-11-20T05:30:00Z", "718-7", "Haemoglobin", 11.6, "g/dL", 13, 17),
    ],
  });
  const pdf = await storeFile(t.id, "discharge-2024.pdf", tinyPdf([
    "Sabarmati Care Hospital (demo) - DISCHARGE SUMMARY",
    "Patient: Ramanlal Patel   Age/Sex: 76/M   ABHA: XX-XXXX-XXXX-3456",
    "Admitted: 03 May 2024   Discharged: 07 May 2024",
    "Diagnosis: Acute kidney injury (pre-renal), dehydration; T2DM; HTN; CKD 3",
    "Course: IV fluids. Creatinine 2.4 -> 1.6 mg/dL. Metformin stopped.",
    "Discharge medicines: Linagliptin 5 mg OD, Amlodipine 5 mg OD, Atorvastatin 10 mg HS",
    "Follow-up: Creatinine in 4 weeks. Dr. Sneha Desai",
  ]));
  await db.document.create({
    data: { patientId: ramanlal.id, encounterId: old2.id, kind: "DISCHARGE_SUMMARY", title: "Discharge summary — AKI (May 2024)", fileName: "discharge-2024.pdf", mime: "application/pdf", size: pdf.size, storageKey: pdf.key, sha256: pdf.sha256, docDate: new Date("2024-05-07"), uploadedBy: "Hospital records", facility: "Sabarmati Care Hospital (demo)" },
  });
  const labPdf = await storeFile(t.id, "outside-lab-2025.pdf", tinyPdf([
    "City Pathology Lab (demo) - REPORT", "Patient: Ramanlal Patel   Date: 20 Nov 2025",
    "Test                 Result    Unit     Reference", "HbA1c                7.2       %        4.0-5.6",
    "Serum Creatinine     1.5       mg/dL    0.7-1.3", "Haemoglobin          11.6      g/dL     13.0-17.0",
  ]));
  await db.document.create({
    data: { patientId: ramanlal.id, encounterId: old3.id, kind: "LAB_REPORT", title: "Outside lab report — City Pathology (Nov 2025)", fileName: "outside-lab-2025.pdf", mime: "application/pdf", size: labPdf.size, storageKey: labPdf.key, sha256: labPdf.sha256, docDate: new Date("2025-11-20"), uploadedBy: "Pooja Joshi (front desk)", facility: "City Pathology Lab (demo)", extractedText: "HbA1c 7.2 % 4.0-5.6\nSerum Creatinine 1.5 mg/dL 0.7-1.3\nHaemoglobin 11.6 g/dL 13.0-17.0" },
  });

  /* ---------- current ICU admission ---------- */
  const enc = await db.encounter.create({
    data: { tenantId: t.id, patientId: ramanlal.id, kind: "INPATIENT", status: "ACTIVE", bedId: beds[2].id, reason: "Pneumonia with sepsis; type 2 diabetes; CKD stage 3", attendingName: "Dr. Anil Mehta", admittedAt },
  });
  const feed: { at: Date; e: CareEvent }[] = [{ at: new Date(admittedAt.getTime() + 20 * 60000), e: { kind: "admitted", ward: icu.name, bed: "ICU-3" } }];

  const orderDefs = [
    { drug: "Inj. Meropenem", dose: "1 g", route: "IV over 30 min", times: ["06:00", "14:00", "22:00"], instructions: "Renal dose. Check creatinine daily.", by: drMehta.name },
    { drug: "Tab. Metoprolol", dose: "25 mg", route: "Oral", times: ["08:00", "20:00"], instructions: "Hold if systolic BP < 100 or pulse < 60.", by: drMehta.name },
    { drug: "Inj. Pantoprazole", dose: "40 mg", route: "IV", times: ["08:00"], instructions: null, by: drMehta.name },
    { drug: "Inj. Enoxaparin", dose: "40 mg", route: "Subcutaneous", times: ["10:00"], instructions: "DVT prophylaxis.", by: drMehta.name },
    { drug: "Nebulisation Budesonide + Ipratropium", dose: "1 respule", route: "Inhaled", times: ["00:00", "08:00", "16:00"], instructions: null, by: drMehta.name },
    { drug: "Inj. Human Insulin (Regular)", dose: "as per sugar chart", route: "Subcutaneous", times: ["07:30", "12:30", "19:30"], instructions: "Sliding scale per bedside glucose.", by: drDesai.name },
  ];
  const orders = [];
  for (const o of orderDefs) {
    orders.push(await db.medicationOrder.create({
      data: { encounterId: enc.id, drug: o.drug, dose: o.dose, route: o.route, times: o.times, instructions: o.instructions, orderedBy: o.by, startAt: new Date(admittedAt.getTime() + H), createdAt: new Date(admittedAt.getTime() + H) },
    }));
  }
  orders.push(await db.medicationOrder.create({
    data: { encounterId: enc.id, drug: "Inj. Azithromycin", dose: "500 mg", route: "IV", times: ["10:00"], orderedBy: drMehta.name, startAt: new Date(admittedAt.getTime() + H), endAt: new Date(admittedAt.getTime() + 2 * D), status: "STOPPED", instructions: "Stopped after culture report." },
  }));

  // Generate the MAR history: almost all given on time, a few late, one held, one missed (internal only).
  const marOrders: MarOrder[] = orders.map((o) => ({ id: o.id, drug: o.drug, dose: o.dose, route: o.route, times: o.times, startAt: o.startAt, endAt: o.endAt, status: "ACTIVE" }));
  const past = buildDoses(marOrders, [], { from: admittedAt, to: new Date(now.getTime() - 35 * 60000), now, timeZone: "Asia/Kolkata" });
  let missedLeft = 1;
  let heldDone = false;
  for (const d of past) {
    const ageH = (now.getTime() - d.scheduledAt.getTime()) / H;
    if (missedLeft > 0 && ageH > 5 && ageH < 10 && d.drug.startsWith("Nebulisation")) {
      missedLeft--;
      continue; // no record: shows up as "missed" on the internal dashboard
    }
    const nurse = nurseAt(d.scheduledAt);
    if (!heldDone && d.drug === "Tab. Metoprolol" && ageH > 48) {
      heldDone = true;
      await db.medicationAdministration.create({ data: { orderId: d.orderId, encounterId: enc.id, scheduledAt: d.scheduledAt, status: "HELD", actedAt: new Date(d.scheduledAt.getTime() + 6 * 60000), nurseId: nurse.id, nurseName: nurse.name, reason: "BP 94/58. Held as per order; Dr. Mehta informed." } });
      continue;
    }
    const late = rand() < 0.06;
    const acted = new Date(d.scheduledAt.getTime() + (late ? jitter(38, 55) : jitter(-12, 18)) * 60000);
    await db.medicationAdministration.create({ data: { orderId: d.orderId, encounterId: enc.id, scheduledAt: d.scheduledAt, status: "GIVEN", actedAt: acted, nurseId: nurse.id, nurseName: nurse.name } });
    feed.push({ at: acted, e: { kind: "dose", status: "GIVEN", drug: d.drug, nurse: nurse.name.split(" ")[0] } });
  }

  // Vitals every 4 hours, improving over the stay.
  const obs: Prisma.ObservationCreateManyInput[] = [];
  const stayH = (now.getTime() - admittedAt.getTime()) / H;
  for (let h = 0.5; h < stayH - 0.5; h += 4) {
    const at = new Date(admittedAt.getTime() + h * H);
    const p = Math.min(1, h / 84); // 0 = admission, 1 = ~day 3.5
    const nurse = nurseAt(at);
    const v = (k: keyof typeof VITALS, value: number) =>
      obs.push({ patientId: ramanlal.id, encounterId: enc.id, category: "VITAL", code: VITALS[k].code, display: VITALS[k].display, valueNum: value, unit: VITALS[k].unit, refLow: VITALS[k].refLow, refHigh: VITALS[k].refHigh, effectiveAt: at, recordedBy: nurse.name, releasedToFamily: false });
    v("temperature", r1(101.9 - 3.1 * p + jitter(-0.3, 0.3)));
    v("heartRate", Math.round(114 - 30 * p + jitter(-4, 4)));
    v("spo2", Math.round(89 + 7 * p + jitter(-1, 1)));
    v("respRate", Math.round(27 - 9 * p + jitter(-1, 1)));
    v("systolic", Math.round(102 + 22 * p + jitter(-6, 6)));
    v("diastolic", Math.round(62 + 12 * p + jitter(-4, 4)));
    if (Math.round(h) % 8 < 4) v("glucose", Math.round(238 - 90 * p + jitter(-20, 20)));
    feed.push({ at, e: { kind: "vitals", nurse: nurse.name.split(" ")[0] } });
  }
  // Intake / output per 8-hour shift
  for (let h = 8; h < stayH; h += 8) {
    const at = new Date(admittedAt.getTime() + h * H);
    const p = Math.min(1, h / 84);
    const nurse = nurseAt(at);
    const io = (k: keyof typeof INTAKE_OUTPUT, value: number) =>
      obs.push({ patientId: ramanlal.id, encounterId: enc.id, category: "INTAKE_OUTPUT", code: INTAKE_OUTPUT[k].code, display: INTAKE_OUTPUT[k].display, valueNum: value, unit: INTAKE_OUTPUT[k].unit, effectiveAt: at, recordedBy: nurse.name });
    io("ivIntake", Math.round(900 - 500 * p));
    io("oralIntake", Math.round(150 + 450 * p));
    io("urineOutput", Math.round(380 + 320 * p + jitter(-40, 40)));
    if (h > 40 && Math.round(h) % 24 < 8) io("stool", 1);
  }
  // Daily labs, improving
  const labDays = [0.1, 1, 2, 3];
  const labSeries: [string, string, string, number, number, number[]][] = [
    ["6690-2", "White blood cells", "10^3/uL", 4, 11, [18.2, 16.1, 13.4, 11.4]],
    ["1988-5", "C-reactive protein", "mg/L", 0, 5, [168, 131, 77, 42]],
    ["33959-8", "Procalcitonin", "ng/mL", 0, 0.5, [4.2, 2.6, 1.1, 0.6]],
    ["2160-0", "Creatinine", "mg/dL", 0.7, 1.3, [1.9, 1.8, 1.6, 1.4]],
    ["2951-2", "Sodium", "mmol/L", 135, 145, [131, 133, 135, 136]],
    ["2823-3", "Potassium", "mmol/L", 3.5, 5.1, [4.9, 4.6, 4.4, 4.2]],
    ["718-7", "Haemoglobin", "g/dL", 13, 17, [10.8, 10.6, 10.9, 11.1]],
    ["777-3", "Platelets", "10^3/uL", 150, 410, [142, 158, 181, 205]],
  ];
  for (const [code, display, unit, lo, hi, vals] of labSeries) {
    labDays.forEach((day, i) => {
      const at = new Date(admittedAt.getTime() + day * D + 7 * H);
      if (at > now) return;
      obs.push({ patientId: ramanlal.id, encounterId: enc.id, category: "LAB", code, display, valueNum: vals[i], unit, refLow: lo, refHigh: hi, effectiveAt: at, recordedBy: lab.name, source: "LAB_INTERFACE", releasedToFamily: i < 3 && ["6690-2", "1988-5", "2160-0"].includes(code) });
    });
  }
  await db.observation.createMany({ data: obs });

  // Samples: ordered -> collected -> resulted -> released
  const sample = async (type: "BLOOD" | "URINE" | "STOOL" | "CULTURE" | "SPUTUM", test: string, orderedH: number, collectedH: number | null, resultedH: number | null, result: string | null, abnormal: boolean, releasedH: number | null, collector = nRahul) => {
    const at = (h: number | null) => (h == null ? null : new Date(admittedAt.getTime() + h * H));
    await db.sampleOrder.create({
      data: { encounterId: enc.id, type, test, status: resultedH != null ? "RESULTED" : collectedH != null ? "IN_LAB" : "ORDERED", orderedAt: at(orderedH)!, orderedBy: drMehta.name, collectedAt: at(collectedH), collectedBy: collectedH != null ? collector.name : null, resultedAt: at(resultedH), resultSummary: result, abnormal, releasedAt: at(releasedH), releasedBy: releasedH != null ? drMehta.name : null },
    });
    if (collectedH != null) feed.push({ at: at(collectedH)!, e: { kind: "sample_collected", sample: type, test } });
    if (releasedH != null) feed.push({ at: at(releasedH)!, e: { kind: "result_released", test, doctor: drMehta.name, message: abnormal ? undefined : undefined } });
  };
  await sample("CULTURE", "Blood culture (2 sets)", 0.3, 0.6, 50, "Klebsiella pneumoniae isolated. Sensitive to meropenem; resistant to ampicillin.", true, 52);
  await sample("URINE", "Urine routine & microscopy", 0.3, 1.5, 6, "Pus cells 2–3/hpf, sugar ++, no bacteria seen.", false, 9, nRahul);
  await sample("SPUTUM", "Sputum culture", 1, 10, null, null, false, null, nPriya);
  await sample("BLOOD", "CBC, CRP, renal panel", stayH - 4, stayH - 3, stayH - 1.5, "WBC 11.4, CRP 42, creatinine 1.4 — improving.", true, null, nRahul);
  await sample("STOOL", "Stool routine & C. difficile toxin", stayH - 2, null, null, null, false, null);

  // Notes and rounds
  const note = async (h: number, kind: "NURSING" | "ROUND" | "HANDOVER" | "PROCEDURE", text: string, author: { name: string; role: "NURSE" | "DOCTOR" }, familyText?: string) => {
    const at = new Date(admittedAt.getTime() + h * H);
    if (at > now) return;
    await db.careNote.create({ data: { encounterId: enc.id, kind, text, authorName: author.name, authorRole: author.role, familyText: familyText ?? null, createdAt: at } });
    if (kind === "ROUND") feed.push({ at, e: { kind: "round", doctor: author.name, familyText } });
    else if (familyText) feed.push({ at, e: { kind: "note", author: author.name.split(" ")[0], familyText } });
  };
  const DR = (u: { name: string }) => ({ name: u.name, role: "DOCTOR" as const });
  const NR = (u: { name: string }) => ({ name: u.name, role: "NURSE" as const });
  await note(0.4, "PROCEDURE", "Peripheral IV line 20G right forearm. Foley catheter inserted for strict output monitoring.", NR(nRahul));
  await note(1.2, "ROUND", "78M, T2DM/HTN/CKD3. Fever 4 days, breathlessness. RLL consolidation on X-ray. qSOFA 2. Started meropenem (penicillin allergy noted — rash only), O2 via nasal prongs 3 L, fluids cautiously given CKD. Sliding-scale insulin.", DR(drMehta), "He has a chest infection that has spread to the blood. We started strong antibiotics and oxygen. The next 48 hours are important; we are watching him closely.");
  await note(14, "NURSING", "Patient drowsy but arousable. Spiking 101.8F at 22:00, cold sponging given, paracetamol not given (not ordered, Dr informed). O2 3 L, SpO2 91%.", NR(nRahul));
  await note(24, "HANDOVER", "Night stable. Urine output 35–45 mL/h. Sugar 212 at 07:30, 4 units given. Family (grandson) called twice overnight.", NR(nRahul));
  await note(26, "ROUND", "Day 2. Fever curve settling, WBC 16.1. Blood culture preliminary: gram-negative bacilli. Stop azithromycin when culture final. Continue meropenem.", DR(drMehta), "Fever is coming down and his blood counts are improving. Continue the same antibiotic.");
  await note(36, "NURSING", "Sat up in bed with support, took 150 mL soup. Physiotherapy: chest exercises done.", NR(nMeena), "He sat up and had some soup this evening.");
  await note(50, "ROUND", "Day 3. Culture: Klebsiella sensitive to meropenem. O2 reduced to 1 L. Creatinine improving 1.6. Plan: continue 7 days, step-down planning in 48 h.", DR(drMehta), "The germ has been identified and our medicine works on it. Oxygen need is less. If he keeps improving we may shift him to the ward in 2 days.");
  await note(stayH - 3, "ROUND", "Day 4. Afebrile 24 h. SpO2 96% on room air trial. WBC 11.4, CRP 42. Diet: soft diabetic. Mobilise to chair.", DR(drDesai), "No fever for a day and he is breathing on his own without oxygen for short periods. Good progress.");
  await note(stayH - 1, "NURSING", "Mobilised to chair for 20 min with physio. Tolerating soft diet. Asked about grandson.", NR(nPriya), "He sat in a chair for 20 minutes today and asked about Nikhil.");

  // Family calls: many in the first days, fewer once updates started flowing (the ROI story).
  const callsPerDay = [7, 5, 3, 1];
  for (let d = 0; d < callsPerDay.length; d++) {
    for (let i = 0; i < callsPerDay[d]; i++) {
      const at = new Date(admittedAt.getTime() + d * D + jitter(1, 22) * H);
      if (at > now) continue;
      await db.familyCall.create({ data: { encounterId: enc.id, loggedBy: nurseAt(at).name, at } });
    }
  }

  // Publish the family feed and some outbound messages
  feed.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const f of feed) {
    const m = toFamilyMessage(f.e, DEFAULT_FAMILY_POLICY);
    if (!m) continue;
    await db.familyUpdate.create({ data: { encounterId: enc.id, kind: m.kind, msgKey: m.msgKey, params: m.params, createdAt: f.at } });
  }
  await db.outboundMessage.createMany({
    data: [
      { tenantId: t.id, channel: "whatsapp", to: "9876500001", locale: "gu", body: "Ramanlal: ડૉ. Anil Mehta આવ્યા. પરિવાર માટે સંદેશ: “The germ has been identified and our medicine works on it.”", status: "sent (demo)", createdAt: new Date(admittedAt.getTime() + 50 * H) },
      { tenantId: t.id, channel: "sms", to: "9876500002", locale: "hi", body: "Ramanlal: रिपोर्ट तैयार: Blood culture (2 sets). Dr. Anil Mehta ने देखी.", status: "sent (demo)", createdAt: new Date(admittedAt.getTime() + 52 * H) },
    ],
  });

  /* ---------- other ICU patients (lighter data) ---------- */
  const others = [
    { name: "Shantaben Trivedi", sex: "F", born: "1953-09-02", reason: "COPD exacerbation", bed: 0, dr: drDesai, meds: [["Nebulisation Salbutamol", "2.5 mg", "Inhaled", ["06:00", "12:00", "18:00", "00:00"]], ["Inj. Methylprednisolone", "40 mg", "IV", ["09:00"]]] },
    { name: "Imran Shaikh", sex: "M", born: "1981-01-19", reason: "Dengue with low platelets", bed: 1, dr: drDesai, meds: [["Tab. Paracetamol", "500 mg", "Oral", ["08:00", "14:00", "20:00"]], ["IV Normal Saline", "100 mL/h", "IV", ["08:00", "20:00"]]] },
    { name: "Lakshmi Iyer", sex: "F", born: "1964-06-30", reason: "Post-operative, hip replacement", bed: 3, dr: drMehta, meds: [["Inj. Cefuroxime", "1.5 g", "IV", ["06:00", "18:00"]], ["Inj. Enoxaparin", "40 mg", "Subcutaneous", ["10:00"]]] },
    { name: "Jayesh Bhatt", sex: "M", born: "1971-12-11", reason: "Diabetic ketoacidosis", bed: 4, dr: drDesai, meds: [["Insulin infusion", "per protocol", "IV", ["08:00", "12:00", "16:00", "20:00"]], ["Inj. Potassium chloride", "20 mEq", "IV", ["10:00", "22:00"]]] },
    { name: "Farida Bano", sex: "F", born: "1958-04-08", reason: "Heart failure, fluid overload", bed: 5, dr: drMehta, meds: [["Inj. Furosemide", "40 mg", "IV", ["08:00", "16:00"]], ["Tab. Ramipril", "2.5 mg", "Oral", ["09:00"]]] },
  ] as const;
  for (const o of others) {
    const p = await db.patient.create({ data: { tenantId: t.id, cardNumber: newCardNumber(), name: o.name, sex: o.sex, birthDate: new Date(o.born) } });
    const adm = new Date(now.getTime() - jitter(0.6, 2.2) * D);
    const e = await db.encounter.create({ data: { tenantId: t.id, patientId: p.id, kind: "INPATIENT", bedId: beds[o.bed].id, reason: o.reason, attendingName: o.dr.name, admittedAt: adm } });
    const mos: MarOrder[] = [];
    for (const [drug, dose, route, times] of o.meds) {
      const mo = await db.medicationOrder.create({ data: { encounterId: e.id, drug, dose, route, times: [...times], orderedBy: o.dr.name, startAt: adm } });
      mos.push({ id: mo.id, drug, dose, route, times: [...times], startAt: adm, status: "ACTIVE" });
    }
    for (const d of buildDoses(mos, [], { from: adm, to: new Date(now.getTime() - 40 * 60000), now, timeZone: "Asia/Kolkata" })) {
      if (rand() < 0.04) continue;
      const n = nurseAt(d.scheduledAt);
      await db.medicationAdministration.create({ data: { orderId: d.orderId, encounterId: e.id, scheduledAt: d.scheduledAt, status: "GIVEN", actedAt: new Date(d.scheduledAt.getTime() + jitter(-10, 25) * 60000), nurseId: n.id, nurseName: n.name } });
    }
    await db.observation.createMany({
      data: [
        { patientId: p.id, encounterId: e.id, category: "VITAL", code: VITALS.heartRate.code, display: VITALS.heartRate.display, valueNum: Math.round(jitter(72, 104)), unit: "/min", refLow: 60, refHigh: 100, effectiveAt: new Date(now.getTime() - jitter(1, 5) * H), recordedBy: nPriya.name },
        { patientId: p.id, encounterId: e.id, category: "VITAL", code: VITALS.spo2.code, display: VITALS.spo2.display, valueNum: Math.round(jitter(91, 99)), unit: "%", refLow: 94, refHigh: 100, effectiveAt: new Date(now.getTime() - jitter(1, 5) * H), recordedBy: nPriya.name },
      ],
    });
    if (o.name === "Imran Shaikh") {
      await db.observation.create({ data: { patientId: p.id, encounterId: e.id, category: "LAB", code: "777-3", display: "Platelets", valueNum: 38, unit: "10^3/uL", refLow: 150, refHigh: 410, effectiveAt: new Date(now.getTime() - 6 * H), recordedBy: lab.name, source: "LAB_INTERFACE" } });
      await db.sampleOrder.create({ data: { encounterId: e.id, type: "BLOOD", test: "Platelet count (6-hourly)", orderedAt: new Date(now.getTime() - 1 * H), orderedBy: drDesai.name } });
    }
  }

  /* ---------- audit trail (who opened what) ---------- */
  const actors = {
    mehta: { id: drMehta.id, name: drMehta.name, role: "DOCTOR" },
    priya: { id: nPriya.id, name: nPriya.name, role: "NURSE" },
    rahul: { id: nRahul.id, name: nRahul.name, role: "NURSE" },
    nikhil: { id: nikhil.id, name: nikhil.name, role: "GUARDIAN" },
    sunita: { id: sunita.id, name: sunita.name, role: "GUARDIAN" },
    admin: { id: admin.id, name: admin.name, role: "ADMIN" },
  };
  const a0 = admittedAt.getTime();
  audit(t.id, new Date(a0), { id: null, name: "Front desk", role: "FRONT_DESK" }, "create", "Encounter", enc.id, ramanlal.id, { reason: "admission" });
  audit(t.id, new Date(a0 + 5 * 60000), actors.nikhil, "grant", "Consent", null, ramanlal.id, { purpose: "care_updates", days: 30 });
  audit(t.id, new Date(a0 + 1.2 * H), actors.mehta, "view", "Patient", ramanlal.id, ramanlal.id, { screen: "doctor snapshot" });
  for (let h = 2; h < stayH; h += 7) {
    audit(t.id, new Date(a0 + h * H), h % 2 ? actors.rahul : actors.priya, "view", "Patient", ramanlal.id, ramanlal.id, { screen: "bedside chart" });
    audit(t.id, new Date(a0 + (h + 1.5) * H), h % 3 ? actors.nikhil : actors.sunita, "view", "FamilyFeed", enc.id, ramanlal.id, {});
  }
  audit(t.id, new Date(a0 + 26 * H), actors.mehta, "view", "Patient", ramanlal.id, ramanlal.id, { screen: "doctor snapshot" });
  audit(t.id, new Date(a0 + 52 * H), actors.mehta, "release", "SampleOrder", null, ramanlal.id, { test: "Blood culture (2 sets)" });
  audit(t.id, new Date(now.getTime() - 2 * H), actors.admin, "view", "AuditLog", null, null, {});

  /* ================= Tenant 2: GLOBAL pack (Arabic / RTL demo) ================= */
  const t2 = await db.tenant.create({ data: { name: "Harbourview Hospital (demo)", city: "Dubai", regionCode: "global", familyPolicy: { ...DEFAULT_FAMILY_POLICY, showMedicineNames: false } } });
  const w2 = await db.ward.create({ data: { tenantId: t2.id, name: "Cardiac Care Unit" } });
  const b2 = await db.bed.create({ data: { wardId: w2.id, label: "CCU-2" } });
  await db.user.create({ data: { tenantId: t2.id, login: "HV-ADM", name: "Sara Haddad", role: "ADMIN", passwordHash: pw, title: "Nursing Director" } });
  const hvNurse = await db.user.create({ data: { tenantId: t2.id, login: "HV-NR01", name: "Grace Thomas", role: "NURSE", passwordHash: pw, title: "Staff Nurse" } });
  await db.user.create({ data: { tenantId: t2.id, login: "HV-DR01", name: "Dr. Youssef Karim", role: "DOCTOR", passwordHash: pw, title: "Cardiologist" } });
  const p2 = await db.patient.create({ data: { tenantId: t2.id, cardNumber: "KN-3WJD-8RPT", name: "Khalid Al Mansoori", sex: "M", birthDate: new Date("1957-07-21"), phone: "+971500000010", idType: "PHONE", idValueEnc: encryptField("+971500000010"), idValueHash: lookupHash("+971500000010") } });
  const g2 = await db.user.create({ data: { tenantId: t2.id, login: "+971500000011", name: "Mariam Al Mansoori", role: "GUARDIAN", phone: "+971500000011", locale: "ar" } });
  await db.guardianLink.create({ data: { patientId: p2.id, userId: g2.id, relation: "Daughter", channel: "whatsapp" } });
  await db.consent.create({ data: { patientId: p2.id, granteeName: "Family: Mariam Al Mansoori", granteeKind: "guardian", purpose: "care_updates", expiresAt: new Date(now.getTime() + 30 * D), grantedBy: "Khalid Al Mansoori" } });
  const adm2 = new Date(now.getTime() - 1.3 * D);
  const e2 = await db.encounter.create({ data: { tenantId: t2.id, patientId: p2.id, kind: "INPATIENT", bedId: b2.id, reason: "Chest pain, NSTEMI; stent placed", attendingName: "Dr. Youssef Karim", admittedAt: adm2 } });
  const mo2 = await db.medicationOrder.create({ data: { encounterId: e2.id, drug: "Tab. Aspirin", dose: "75 mg", route: "Oral", times: ["09:00"], orderedBy: "Dr. Youssef Karim", startAt: adm2 } });
  await db.medicationOrder.create({ data: { encounterId: e2.id, drug: "Tab. Ticagrelor", dose: "90 mg", route: "Oral", times: ["09:00", "21:00"], orderedBy: "Dr. Youssef Karim", startAt: adm2 } });
  const ev2: CareEvent[] = [
    { kind: "admitted", ward: w2.name, bed: "CCU-2" },
    { kind: "round", doctor: "Dr. Youssef Karim", familyText: "The procedure went well. One stent was placed. He is resting comfortably." },
    { kind: "dose", status: "GIVEN", drug: mo2.drug, nurse: "Grace" },
    { kind: "vitals", nurse: "Grace" },
  ];
  for (const [i, e] of ev2.entries()) {
    const m = toFamilyMessage(e, { ...DEFAULT_FAMILY_POLICY, showMedicineNames: false });
    if (m) await db.familyUpdate.create({ data: { encounterId: e2.id, kind: m.kind, msgKey: m.msgKey, params: m.params, createdAt: new Date(adm2.getTime() + (i + 1) * 5 * H) } });
  }
  audit(t2.id, adm2, { id: hvNurse.id, name: hvNurse.name, role: "NURSE" }, "create", "Encounter", e2.id, p2.id, {});

  await db.auditEvent.createMany({ data: auditRows });

  console.log(`Seeded. Staff password: ${PASSWORD}`);
  console.log("Staff logins: ADM001 (admin), DR001/DR002 (doctors), NR001-NR003 (nurses), LB001 (lab), FD001 (front desk), HV-NR01 / HV-ADM (Harbourview, global pack)");
  console.log("Family logins (OTP shown on screen in demo mode): 9876500001 (Gujarati), 9876500002 (Hindi), +971500000011 (Arabic). Patient: 9876500000");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
