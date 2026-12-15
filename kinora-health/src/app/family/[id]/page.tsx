import Link from "next/link";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { auditView } from "@/lib/audit";
import { encounterForFamily, feedText, FEED_ICON, INTL_LOCALE } from "@/lib/family";
import { translator, SPEECH_TAGS } from "@/i18n";
import { getRegion } from "@/regions";
import { Logo } from "@/components/Logo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ReadAloud } from "@/components/ReadAloud";
import { AutoRefresh } from "@/components/AutoRefresh";
import { dayOfStay } from "@/components/format";
import { analyteByCode } from "@/lib/lab-catalog";
import { displayValue, isAbnormal } from "@/lib/units";

function dayKeys(timeZone: string) {
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const now = Date.now();
  return { dayKey, today: dayKey(new Date(now)), yesterday: dayKey(new Date(now - 86400000)) };
}

export default async function FamilyFeed({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(["GUARDIAN", "PATIENT"]);
  const t = translator(user.locale);
  const { enc, decision } = await encounterForFamily(user, id);
  const region = getRegion(enc.tenant.regionCode);
  const loc = INTL_LOCALE[user.locale] ?? "en-IN";
  const back = user.role === "PATIENT" ? "/me" : "/family";

  if (!decision.allowed) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <Logo size={34} />
        <div className="card mt-6 p-6" role="alert">
          <h1 className="text-xl font-bold">🔒 {t("family.title")}</h1>
          <p className="mt-2 text-muted">{decision.reason}</p>
          <Link href={back} className="btn btn-ghost mt-4">{t("common.back")}</Link>
        </div>
      </main>
    );
  }

  await auditView(user, enc.patientId, "FamilyFeed", enc.id, "family view");

  const [feed, samples, labs, views] = await Promise.all([
    db.familyUpdate.findMany({ where: { encounterId: enc.id }, orderBy: { createdAt: "desc" }, take: 80 }),
    db.sampleOrder.findMany({ where: { encounterId: enc.id, releasedAt: { not: null } }, orderBy: { releasedAt: "desc" } }),
    db.observation.findMany({ where: { encounterId: enc.id, category: "LAB", releasedToFamily: true }, orderBy: { effectiveAt: "desc" } }),
    db.auditEvent.findMany({ where: { patientId: enc.patientId, action: "view" }, orderBy: { at: "desc" }, take: 8 }),
  ]);

  const { dayKey, today, yesterday } = dayKeys(region.timezone);
  const groups = new Map<string, typeof feed>();
  for (const f of feed) {
    const k = dayKey(f.createdAt);
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const time = (d: Date) => new Intl.DateTimeFormat(loc, { timeZone: region.timezone, hour: "numeric", minute: "2-digit" }).format(d);
  const dayLabel = (k: string, d: Date) =>
    k === today ? t("common.today") : k === yesterday ? t("common.yesterday") : new Intl.DateTimeFormat(loc, { timeZone: region.timezone, weekday: "long", day: "numeric", month: "long" }).format(d);

  // Latest released value per test
  const latestLab = new Map<string, (typeof labs)[number]>();
  for (const l of labs) if (!latestLab.has(l.code)) latestLab.set(l.code, l);

  const speech = [
    enc.patient.name,
    ...feed.slice(0, 5).map((f) => `${time(f.createdAt)}. ${feedText(user.locale, f.msgKey, f.params as Record<string, string>)}`),
  ].join(". ");

  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <AutoRefresh seconds={60} />
      <header className="mb-4 flex items-center justify-between gap-3">
        <Link href={back} aria-label={t("common.back")}><Logo size={32} /></Link>
        <LanguageSwitcher locales={Array.from(new Set([...region.locales, "en"]))} current={user.locale} back={`/family/${enc.id}`} label={t("common.language")} />
      </header>

      <section className="card mb-5 overflow-hidden">
        <div className="bg-teal-800 p-5 text-white">
          <div className="text-sm text-teal-100">{enc.tenant.name}</div>
          <h1 className="text-2xl font-bold" data-testid="family-patient-name">{enc.patient.name}</h1>
          <div className="mt-1 text-teal-100">
            {enc.status === "ACTIVE"
              ? `${t("family.wardBed", { ward: enc.bed?.ward.name ?? "", bed: enc.bed?.label ?? "" })} · ${t("family.admittedDay", { day: dayOfStay(enc.admittedAt) })}`
              : t("family.atHome")}
          </div>
          {enc.attendingName && <div className="mt-1 text-sm text-teal-100">{t("family.doctor", { name: enc.attendingName })}</div>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span className="text-sm text-muted">{feed[0] ? t("family.lastUpdate", { time: time(feed[0].createdAt) }) : ""}</span>
          <ReadAloud text={speech} lang={SPEECH_TAGS[user.locale] ?? "en-IN"} label={t("common.readAloud")} stopLabel={t("common.stop")} />
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-3 text-xl font-bold">{t("family.latest")}</h2>
        {feed.length === 0 && <p className="card p-5 text-muted">{t("family.none")}</p>}
        {[...groups.entries()].map(([k, items]) => (
          <div key={k} className="mb-4">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-amber-600">{dayLabel(k, items[0].createdAt)}</h3>
            <ol className="space-y-2">
              {items.map((f) => (
                <li key={f.id} className="card flex gap-3 p-4" data-testid="feed-item">
                  <span className="text-2xl" aria-hidden="true">{FEED_ICON[f.kind] ?? "•"}</span>
                  <div className="flex-1">
                    <p className="text-lg leading-snug">{feedText(user.locale, f.msgKey, f.params as Record<string, string>)}</p>
                    <time className="text-sm text-muted" dateTime={f.createdAt.toISOString()}>{time(f.createdAt)}</time>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section className="mb-6">
        <h2 className="mb-3 text-xl font-bold">{t("family.results")}</h2>
        {samples.length === 0 && latestLab.size === 0 && <p className="card p-5 text-muted">{t("family.noResults")}</p>}
        <div className="space-y-2">
          {samples.map((s) => (
            <div key={s.id} className="card p-4">
              <div className="font-bold">📄 {s.test}</div>
              <div className="text-sm text-muted">{s.releasedBy} · {s.releasedAt && time(s.releasedAt)}</div>
              {s.abnormal && <div className="mt-1 text-sm font-semibold text-due">{t("family.outside")}</div>}
            </div>
          ))}
          {[...latestLab.values()].map((l) => {
            const a = analyteByCode(l.code);
            const dv = displayValue(l, region.units);
            const bad = isAbnormal(l.valueNum, l.refLow, l.refHigh);
            return (
              <div key={l.id} className="card flex items-center justify-between gap-3 p-4">
                <div>
                  <div className="font-bold">{a?.plain ?? l.display}</div>
                  <div className={`text-sm ${bad ? "font-semibold text-due" : "text-ok"}`}>{bad ? `! ${t("family.outside")}` : `✓ ${t("family.normal")}`}</div>
                </div>
                <div className="text-end text-lg font-bold">{dv.value} <span className="text-sm font-normal text-muted">{dv.unit}</span></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card mb-6 p-4">
        <h2 className="mb-2 font-bold">👁 {t("family.whoViewed")}</h2>
        <ul className="space-y-1 text-sm">
          {views.map((v) => (
            <li key={v.id} className="flex justify-between gap-3">
              <span>{v.actorName} <span className="text-muted">({v.actorRole.toLowerCase()})</span></span>
              <span className="text-muted">{new Intl.DateTimeFormat(loc, { timeZone: region.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(v.at)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">🔒 {t("family.privacy")}</p>
      </section>
      <p className="pb-8 text-center text-sm text-muted">{t("family.questions")}</p>
    </div>
  );
}
