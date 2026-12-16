import "server-only";
import { db } from "./db";
import { buildDoses, wasOnTime } from "./mar";
import { toMarAdmins, toMarOrders } from "./queries";
import { verifyTenantChain } from "./audit";

const DAY = 86400000;

/** The pilot's ROI numbers (see docs/research-and-business-plan.md, "Pilot success metrics"). */
export async function pilotMetrics(tenantId: string, timeZone: string) {
  const now = new Date();
  const since = new Date(now.getTime() - 7 * DAY);
  const [admins, encs, calls, updates, messages, feedViews, chain, docs, unverified, dischargeEvents] = await Promise.all([
    db.medicationAdministration.findMany({ where: { encounter: { tenantId }, actedAt: { gte: since } } }),
    db.encounter.findMany({ where: { tenantId, kind: "INPATIENT", OR: [{ status: "ACTIVE" }, { dischargedAt: { gte: since } }] }, include: { medOrders: true, medAdmins: { where: { scheduledAt: { gte: new Date(now.getTime() - DAY) } } } } }),
    db.familyCall.findMany({ where: { encounter: { tenantId }, at: { gte: since } }, select: { at: true } }),
    db.familyUpdate.count({ where: { encounter: { tenantId }, createdAt: { gte: since } } }),
    db.outboundMessage.count({ where: { tenantId, createdAt: { gte: since }, NOT: { body: { startsWith: "Kinora code" } } } }),
    db.auditEvent.count({ where: { tenantId, action: "view", entityType: "FamilyFeed", at: { gte: since } } }),
    verifyTenantChain(tenantId),
    db.document.count({ where: { patient: { tenantId } } }),
    db.observation.count({ where: { verified: false, patient: { tenantId } } }),
    db.auditEvent.findMany({ where: { tenantId, action: { in: ["discharge.draft", "discharge.finalise"] } }, orderBy: { at: "asc" } }),
  ]);

  const given = admins.filter((a) => a.status === "GIVEN");
  const onTime = given.filter((a) => wasOnTime(a.scheduledAt, a.actedAt));

  let missed24 = 0;
  for (const e of encs.filter((x) => x.status === "ACTIVE")) {
    const doses = buildDoses(toMarOrders(e.medOrders), toMarAdmins(e.medAdmins), { from: new Date(now.getTime() - DAY), to: now, now, timeZone });
    missed24 += doses.filter((d) => d.state === "missed").length;
  }

  // Family calls per admitted patient per day, last 5 days (local days)
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const days: { day: string; calls: number; patients: number; perPatient: number }[] = [];
  for (let i = 4; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const k = dayKey(d);
    const c = calls.filter((x) => dayKey(x.at) === k).length;
    const start = new Date(`${k}T00:00:00`);
    const p = encs.filter((e) => e.admittedAt <= new Date(start.getTime() + DAY) && (!e.dischargedAt || e.dischargedAt >= start)).length || 1;
    days.push({ day: k, calls: c, patients: p, perPatient: Math.round((c / p) * 10) / 10 });
  }

  // Draft → signature time for discharge summaries
  const firstDraft = new Map<string, Date>();
  const turnaround: number[] = [];
  for (const ev of dischargeEvents) {
    if (!ev.entityId) continue;
    if (ev.action === "discharge.draft" && !firstDraft.has(ev.entityId)) firstDraft.set(ev.entityId, ev.at);
    if (ev.action === "discharge.finalise" && firstDraft.has(ev.entityId)) turnaround.push((ev.at.getTime() - firstDraft.get(ev.entityId)!.getTime()) / 60000);
  }

  return {
    onTimePct: given.length ? Math.round((onTime.length / given.length) * 100) : null,
    dosesRecorded: admins.length,
    heldOrRefused: admins.filter((a) => a.status !== "GIVEN").length,
    missed24,
    callsByDay: days,
    updates,
    messages,
    feedViews,
    chain,
    docs,
    unverified,
    activePatients: encs.filter((e) => e.status === "ACTIVE").length,
    dischargeMinutes: turnaround.length ? Math.round(turnaround.reduce((a, b) => a + b, 0) / turnaround.length) : null,
  };
}
