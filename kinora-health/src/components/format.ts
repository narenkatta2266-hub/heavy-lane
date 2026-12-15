export function fmtTime(d: Date, tz: string, locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: locale !== "en-GB" }).format(d);
}

export function fmtDate(d: Date, tz: string, locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(d);
}

export function fmtDateTime(d: Date, tz: string, locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function fmtDayTime(d: Date, tz: string, locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function ageYears(birth: Date, now = new Date()) {
  let a = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) a--;
  return a;
}

export function relTime(d: Date, now = new Date()) {
  const min = Math.round((now.getTime() - d.getTime()) / 60000);
  if (Math.abs(min) < 1) return "just now";
  if (min > 0 && min < 60) return `${min} min ago`;
  if (min < 0 && min > -60) return `in ${-min} min`;
  const h = Math.round(min / 60);
  if (h > 0 && h < 24) return `${h} h ago`;
  if (h < 0 && h > -24) return `in ${-h} h`;
  return `${Math.round(h / 24)} d ago`;
}

export function dayOfStay(admittedAt: Date, now = new Date()) {
  return Math.floor((now.getTime() - admittedAt.getTime()) / 86400000) + 1;
}
