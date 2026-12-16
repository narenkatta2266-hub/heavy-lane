import "server-only";
import { db } from "./db";
import { buildIps } from "./ips";
import { decryptField } from "./crypto";

export async function ipsForPatient(patientId: string, author: { name: string; organisation: string }) {
  const p = await db.patient.findUniqueOrThrow({
    where: { id: patientId },
    include: {
      allergies: true,
      conditions: true,
      encounters: { where: { status: "ACTIVE" }, include: { medOrders: { where: { status: "ACTIVE" } } } },
      observations: { where: { category: { in: ["LAB", "VITAL"] } }, orderBy: { effectiveAt: "desc" }, take: 400 },
    },
  });
  // Latest value per code keeps the summary short, as IPS intends
  const latest = new Map<string, (typeof p.observations)[number]>();
  for (const o of p.observations) if (!latest.has(o.code)) latest.set(o.code, o);
  return buildIps({
    patient: { id: p.id, name: p.name, sex: p.sex === "M" ? "male" : p.sex === "F" ? "female" : "other", birthDate: p.birthDate, cardNumber: p.cardNumber, idType: p.idType, idValue: p.idValueEnc ? decryptField(p.idValueEnc) : null, phone: p.phone },
    author,
    allergies: p.allergies,
    conditions: p.conditions,
    medications: p.encounters.flatMap((e) => e.medOrders),
    results: [...latest.values()],
  });
}
