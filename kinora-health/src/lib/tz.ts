/** Small timezone helpers using only Intl (no extra dependency). */

function partsIn(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour),
    mi: Number(p.minute),
    s: Number(p.second),
  };
}

/** Offset of timeZone from UTC at the given instant, in milliseconds. */
export function tzOffsetMs(date: Date, timeZone: string): number {
  const p = partsIn(date, timeZone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The UTC instant for a wall-clock time ("HH:MM") on a local date in timeZone. */
export function zonedTimeToUtc(local: { y: number; m: number; d: number }, hhmm: string, timeZone: string): Date {
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(local.y, local.m - 1, local.d, h, mi);
  let offset = tzOffsetMs(new Date(guess), timeZone);
  let result = guess - offset;
  const offset2 = tzOffsetMs(new Date(result), timeZone);
  if (offset2 !== offset) {
    offset = offset2;
    result = guess - offset;
  }
  return new Date(result);
}

export function localDate(date: Date, timeZone: string) {
  const p = partsIn(date, timeZone);
  return { y: p.y, m: p.m, d: p.d };
}

export function addDays(local: { y: number; m: number; d: number }, days: number) {
  const t = new Date(Date.UTC(local.y, local.m - 1, local.d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
