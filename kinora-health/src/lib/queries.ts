import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { buildDoses, summarise, type MarAdmin, type MarOrder } from "./mar";
import type { SessionUser } from "./session";
import { getRegion } from "@/regions";

export const MAR_WINDOW_BACK_H = 12;
export const MAR_WINDOW_AHEAD_H = 12;

export function toMarOrders(orders: { id: string; drug: string; dose: string; route: string; times: string[]; instructions: string | null; startAt: Date; endAt: Date | null; status: string }[]): MarOrder[] {
  return orders.map((o) => ({ ...o, status: o.status as MarOrder["status"] }));
}

export function toMarAdmins(admins: { orderId: string; scheduledAt: Date; status: string; actedAt: Date; nurseName: string; reason: string | null }[]): MarAdmin[] {
  return admins.map((a) => ({ ...a, status: a.status as MarAdmin["status"] }));
}

/** Loads an encounter and checks it belongs to the user's hospital. */
export async function encounterForStaff(user: SessionUser, encounterId: string) {
  const enc = await db.encounter.findUnique({
    where: { id: encounterId },
    include: {
      patient: { include: { allergies: true, conditions: true } },
      bed: { include: { ward: true } },
    },
  });
  if (!enc || enc.tenantId !== user.tenantId) notFound();
  return enc;
}

export async function wardBoard(user: SessionUser) {
  const region = getRegion(user.regionCode);
  const now = new Date();
  const from = new Date(now.getTime() - MAR_WINDOW_BACK_H * 3600_000);
  const to = new Date(now.getTime() + MAR_WINDOW_AHEAD_H * 3600_000);
  const encs = await db.encounter.findMany({
    where: { tenantId: user.tenantId, status: "ACTIVE", kind: "INPATIENT" },
    include: {
      patient: { include: { allergies: true } },
      bed: { include: { ward: true } },
      medOrders: true,
      medAdmins: { where: { scheduledAt: { gte: from, lte: to } } },
      samples: { where: { status: { in: ["ORDERED", "COLLECTED", "IN_LAB"] } } },
      observations: { where: { category: "VITAL" }, orderBy: { effectiveAt: "desc" }, take: 1 },
    },
    orderBy: { bed: { label: "asc" } },
  });
  return encs.map((e) => {
    const doses = buildDoses(toMarOrders(e.medOrders), toMarAdmins(e.medAdmins), { from, to, now, timeZone: region.timezone });
    return {
      id: e.id,
      patient: e.patient,
      bed: e.bed,
      reason: e.reason,
      attendingName: e.attendingName,
      admittedAt: e.admittedAt,
      summary: summarise(doses.filter((d) => d.scheduledAt <= now || d.state === "due")),
      nextDue: doses.find((d) => d.state === "due" || d.state === "upcoming"),
      pendingSamples: e.samples.filter((s) => s.status === "ORDERED").length,
      inLab: e.samples.filter((s) => s.status !== "ORDERED").length,
      lastVitalsAt: e.observations[0]?.effectiveAt ?? null,
    };
  });
}
