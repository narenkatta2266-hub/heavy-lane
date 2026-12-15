import "server-only";
import { db } from "./db";
import type { RegionPack } from "@/regions";
import { displayValue } from "./units";

const fmt = (d: Date, tz: string) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(d);

/** Builds a first draft from what is already charted. The doctor edits and signs it. */
export async function draftDischargeSummary(encounterId: string, region: RegionPack) {
  const enc = await db.encounter.findUniqueOrThrow({
    where: { id: encounterId },
    include: {
      patient: { include: { allergies: true, conditions: true } },
      medOrders: true,
      samples: { where: { status: "RESULTED" } },
      notes: { where: { kind: "ROUND" }, orderBy: { createdAt: "asc" } },
      observations: { where: { category: "LAB" }, orderBy: { effectiveAt: "asc" } },
    },
  });
  const tz = region.timezone;
  const firstLast = new Map<string, { display: string; first: (typeof enc.observations)[number]; last: (typeof enc.observations)[number] }>();
  for (const o of enc.observations) {
    const e = firstLast.get(o.code);
    if (!e) firstLast.set(o.code, { display: o.display, first: o, last: o });
    else e.last = o;
  }
  const labLines = [...firstLast.values()]
    .filter((x) => x.first.id !== x.last.id)
    .map((x) => {
      const a = displayValue(x.first, region.units);
      const b = displayValue(x.last, region.units);
      return `- ${x.display}: ${a.value} → ${b.value} ${b.unit}`;
    });
  const active = enc.medOrders.filter((m) => m.status === "ACTIVE");
  const stopped = enc.medOrders.filter((m) => m.status !== "ACTIVE");
  return [
    `DISCHARGE SUMMARY — DRAFT (check and edit before signing)`,
    ``,
    `Patient: ${enc.patient.name} · Card ${enc.patient.cardNumber}`,
    `Admitted: ${fmt(enc.admittedAt, tz)} · Discharge: ${fmt(new Date(), tz)} · Consultant: ${enc.attendingName ?? ""}`,
    ``,
    `Reason for admission: ${enc.reason}`,
    `Known conditions: ${enc.patient.conditions.map((c) => c.name).join("; ") || "none recorded"}`,
    `Allergies: ${enc.patient.allergies.map((a) => `${a.substance}${a.reaction ? ` (${a.reaction})` : ""}`).join("; ") || "none known"}`,
    ``,
    `Hospital course:`,
    ...enc.notes.map((n) => `- ${fmt(n.createdAt, tz)}: ${n.text}`),
    ``,
    `Key investigations:`,
    ...enc.samples.map((s) => `- ${s.test}: ${s.resultSummary ?? "see report"}`),
    ...labLines,
    ``,
    `Medicines stopped during stay: ${stopped.map((m) => m.drug).join(", ") || "none"}`,
    `Medicines at discharge (review and convert to oral where needed):`,
    ...active.map((m) => `- ${m.drug} ${m.dose} ${m.route}, at ${m.times.join(", ")}`),
    ``,
    `Follow-up: ____________________`,
    `Warning signs to return: fever, breathlessness, confusion, reduced urine.`,
  ].join("\n");
}
