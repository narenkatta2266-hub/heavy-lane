import { addDays, localDate, zonedTimeToUtc } from "./tz";

/**
 * Medication Administration Record logic: turns active orders into the list of
 * doses a nurse should give, and classifies each one. Pure, so it is unit-tested.
 */
export type MarOrder = {
  id: string;
  drug: string;
  dose: string;
  route: string;
  times: string[];
  instructions?: string | null;
  startAt: Date;
  endAt?: Date | null;
  status: "ACTIVE" | "STOPPED" | "COMPLETED";
};

export type MarAdmin = {
  orderId: string;
  scheduledAt: Date;
  status: "GIVEN" | "HELD" | "REFUSED";
  actedAt: Date;
  nurseName: string;
  reason?: string | null;
};

export type DoseState = "upcoming" | "due" | "late" | "missed" | "given" | "held" | "refused";

export type Dose = {
  key: string;
  orderId: string;
  drug: string;
  dose: string;
  route: string;
  instructions?: string | null;
  scheduledAt: Date;
  state: DoseState;
  admin?: MarAdmin;
  minutesLate?: number;
};

/** Minutes either side of the scheduled time that count as on time. */
export const ON_TIME_WINDOW_MIN = 30;
/** After this many minutes without a record, a dose is flagged as missed (internal only). */
export const MISSED_AFTER_MIN = 60;

export function classify(scheduledAt: Date, now: Date, admin?: MarAdmin): DoseState {
  if (admin) return admin.status === "GIVEN" ? "given" : admin.status === "HELD" ? "held" : "refused";
  const diffMin = (now.getTime() - scheduledAt.getTime()) / 60000;
  if (diffMin < -ON_TIME_WINDOW_MIN) return "upcoming";
  if (diffMin <= ON_TIME_WINDOW_MIN) return "due";
  if (diffMin <= MISSED_AFTER_MIN) return "late";
  return "missed";
}

export function wasOnTime(scheduledAt: Date, actedAt: Date): boolean {
  return Math.abs(actedAt.getTime() - scheduledAt.getTime()) / 60000 <= ON_TIME_WINDOW_MIN;
}

/** All scheduled doses between from and to (inclusive), with their state at `now`. */
export function buildDoses(
  orders: MarOrder[],
  admins: MarAdmin[],
  opts: { from: Date; to: Date; now: Date; timeZone: string },
): Dose[] {
  const byKey = new Map(admins.map((a) => [`${a.orderId}|${a.scheduledAt.getTime()}`, a]));
  const startDay = addDays(localDate(opts.from, opts.timeZone), -1);
  const endDay = addDays(localDate(opts.to, opts.timeZone), 1);
  const doses: Dose[] = [];

  for (const o of orders) {
    for (let day = startDay; ; day = addDays(day, 1)) {
      for (const t of o.times) {
        const at = zonedTimeToUtc(day, t, opts.timeZone);
        if (at < opts.from || at > opts.to) continue;
        if (at < o.startAt) continue;
        if (o.endAt && at > o.endAt) continue;
        const admin = byKey.get(`${o.id}|${at.getTime()}`);
        // A stopped order still shows doses that were already acted on, but no new ones.
        if (o.status !== "ACTIVE" && !admin) continue;
        const state = classify(at, opts.now, admin);
        doses.push({
          key: `${o.id}|${at.toISOString()}`,
          orderId: o.id,
          drug: o.drug,
          dose: o.dose,
          route: o.route,
          instructions: o.instructions,
          scheduledAt: at,
          state,
          admin,
          minutesLate:
            state === "late" || state === "missed"
              ? Math.round((opts.now.getTime() - at.getTime()) / 60000)
              : undefined,
        });
      }
      if (day.y === endDay.y && day.m === endDay.m && day.d === endDay.d) break;
    }
  }
  return doses.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime() || a.drug.localeCompare(b.drug));
}

export function summarise(doses: Dose[]) {
  const acted = doses.filter((d) => d.admin);
  const given = doses.filter((d) => d.state === "given");
  const onTime = given.filter((d) => d.admin && wasOnTime(d.scheduledAt, d.admin.actedAt));
  return {
    total: doses.length,
    given: given.length,
    heldOrRefused: doses.filter((d) => d.state === "held" || d.state === "refused").length,
    due: doses.filter((d) => d.state === "due").length,
    late: doses.filter((d) => d.state === "late").length,
    missed: doses.filter((d) => d.state === "missed").length,
    onTimePct: given.length ? Math.round((onTime.length / given.length) * 100) : null,
    acted: acted.length,
  };
}
