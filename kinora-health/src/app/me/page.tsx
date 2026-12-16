import Link from "next/link";
import QRCode from "qrcode";
import { requireUser, regionOf } from "@/lib/session";
import { db } from "@/lib/db";
import { auditView } from "@/lib/audit";
import { translator } from "@/i18n";
import { INTL_LOCALE } from "@/lib/family";
import { Logo } from "@/components/Logo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { signOut } from "@/app/actions/auth";
import { grantConsent, revokeConsent, requestDataRight } from "@/app/actions/patient";
import { displayValue, isAbnormal } from "@/lib/units";
import { analyteByCode } from "@/lib/lab-catalog";
import { ageYears } from "@/components/format";

export default async function MyRecord() {
  const user = await requireUser(["PATIENT"]);
  const t = translator(user.locale);
  const region = regionOf(user);
  const loc = INTL_LOCALE[user.locale] ?? "en-IN";
  const date = (d: Date) => new Intl.DateTimeFormat(loc, { timeZone: region.timezone, day: "numeric", month: "short", year: "numeric" }).format(d);
  const dateTime = (d: Date) => new Intl.DateTimeFormat(loc, { timeZone: region.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);

  const p = await db.patient.findUniqueOrThrow({
    where: { id: user.patientId! },
    include: {
      allergies: true,
      conditions: true,
      encounters: { orderBy: { admittedAt: "desc" }, include: { medOrders: { where: { status: "ACTIVE" } } } },
      documents: { orderBy: { docDate: "desc" } },
      consents: { orderBy: { grantedAt: "desc" } },
      dataRequests: { orderBy: { createdAt: "desc" } },
      observations: { where: { category: "LAB" }, orderBy: { effectiveAt: "desc" } },
    },
  });
  await auditView(user, p.id, "Patient", p.id, "patient portal");
  const access = await db.auditEvent.findMany({ where: { patientId: p.id, actorId: { not: user.id } }, orderBy: { at: "desc" }, take: 15 });
  const qr = await QRCode.toString(`kinora:card:${p.cardNumber}`, { type: "svg", margin: 1, color: { dark: "#0F5C5C", light: "#FFFFFF" } });
  const active = p.encounters.find((e) => e.status === "ACTIVE");
  const latestLab = new Map<string, (typeof p.observations)[number]>();
  for (const o of p.observations) if (!latestLab.has(o.code)) latestLab.set(o.code, o);

  return (
    <div className="mx-auto max-w-3xl px-4 py-5">
      <header className="mb-4 flex items-center justify-between gap-3">
        <Logo size={34} />
        <form action={signOut}><button className="btn btn-ghost text-sm">{t("common.signOut")}</button></form>
      </header>
      <div className="mb-5"><LanguageSwitcher locales={Array.from(new Set([...region.locales, "en"]))} current={user.locale} back="/me" label={t("common.language")} /></div>
      <h1 className="mb-4 text-2xl font-bold">{t("patient.title")}</h1>

      <section className="card mb-5 grid items-center gap-4 overflow-hidden p-0 sm:grid-cols-[1fr_auto]">
        <div className="bg-gradient-to-br from-teal-800 to-teal-950 p-5 text-white">
          <Logo size={26} light />
          <div className="mt-4 text-2xl font-bold">{p.name}</div>
          <div className="text-teal-100">{ageYears(p.birthDate)} · {p.sex} · {p.bloodGroup ?? ""}</div>
          <div className="mt-3 font-mono text-xl tracking-widest" data-testid="card-number">{p.cardNumber}</div>
          <p className="mt-3 text-sm text-teal-100">{t("patient.cardHelp")}</p>
        </div>
        <div className="w-40 p-4" aria-label="QR code" dangerouslySetInnerHTML={{ __html: qr }} />
      </section>

      {active && (
        <Link href={`/family/${active.id}`} className="card mb-5 flex items-center justify-between p-4 font-semibold text-teal-800 hover:border-teal-700">
          🏥 {t("family.title")} — {t("family.inHospital")} <span className="rtl:rotate-180">›</span>
        </Link>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-2 font-bold">{t("patient.allergies")}</h2>
          {p.allergies.length ? p.allergies.map((a) => <p key={a.id} className="font-semibold text-bad">! {a.substance}{a.reaction ? ` — ${a.reaction}` : ""}</p>) : <p className="text-muted">{t("patient.none")}</p>}
          <h2 className="mb-2 mt-4 font-bold">{t("patient.conditions")}</h2>
          <ul className="space-y-1">{p.conditions.map((c) => <li key={c.id}>• {c.name}</li>)}</ul>
        </section>
        <section className="card p-4">
          <h2 className="mb-2 font-bold">{t("patient.medicines")}</h2>
          <ul className="space-y-1 text-sm">
            {p.encounters.flatMap((e) => e.medOrders).map((m) => <li key={m.id}>💊 {m.drug} {m.dose} · {m.times.join(", ")}</li>)}
            {!p.encounters.some((e) => e.medOrders.length) && <li className="text-muted">{t("patient.none")}</li>}
          </ul>
        </section>
      </div>

      <section className="card mb-5 p-4">
        <h2 className="mb-3 font-bold">{t("patient.labs")}</h2>
        <ul className="divide-y divide-line">
          {[...latestLab.values()].map((o) => {
            const dv = displayValue(o, region.units);
            const bad = isAbnormal(o.valueNum, o.refLow, o.refHigh);
            return (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-semibold">{analyteByCode(o.code)?.plain ?? o.display}</div>
                  <div className="text-xs text-muted">{date(o.effectiveAt)}{!o.verified && <span className="ms-2 font-semibold text-due">◷ {t("patient.unverified")}</span>}</div>
                </div>
                <div className={`text-end font-bold ${bad ? "text-due" : ""}`}>{dv.value} <span className="text-xs font-normal text-muted">{dv.unit}</span></div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card mb-5 p-4">
        <h2 className="mb-3 font-bold">{t("patient.visits")} & {t("patient.documents")}</h2>
        <ul className="space-y-2 text-sm">
          {p.encounters.map((e) => (
            <li key={e.id} className="rounded-xl bg-ivory p-3">
              <div className="font-semibold">{date(e.admittedAt)} — {e.reason}</div>
              {e.dischargeSummary && e.summaryFinalAt && <p className="mt-1 whitespace-pre-line text-muted">{e.dischargeSummary}</p>}
            </li>
          ))}
          {p.documents.map((d) => (
            <li key={d.id}><a className="font-semibold text-teal-800 underline" href={`/api/documents/${d.id}`} target="_blank">📎 {d.title}</a> <span className="text-muted">{date(d.docDate)}</span></li>
          ))}
        </ul>
        <a href={`/api/ips/${p.id}`} className="btn btn-ghost mt-3 text-sm">⬇ {t("patient.downloadIps")}</a>
      </section>

      <section className="card mb-5 p-4">
        <h2 className="mb-3 font-bold">🔐 {t("patient.consents")}</h2>
        <ul className="mb-4 space-y-2 text-sm">
          {p.consents.map((c) => {
            const live = !c.revokedAt && (!c.expiresAt || c.expiresAt > new Date());
            return (
              <li key={c.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${live ? "border-line" : "border-line bg-ivory text-muted"}`} data-testid="consent-row">
                <div>
                  <div className="font-semibold">{c.granteeName}</div>
                  <div className="text-xs">{region.consentPurposes.find((x) => x.code === c.purpose)?.label ?? c.purpose} · {c.revokedAt ? t("patient.revoked") : c.expiresAt ? t("patient.expires", { date: date(c.expiresAt) }) : t("patient.untilRevoked")}</div>
                </div>
                {live && (
                  <form action={revokeConsent}><input type="hidden" name="consentId" value={c.id} /><button className="btn btn-ghost text-sm">{t("patient.revoke")}</button></form>
                )}
              </li>
            );
          })}
        </ul>
        <form action={grantConsent} className="grid gap-2 sm:grid-cols-4">
          <input name="grantee" className="field sm:col-span-2" placeholder="Dr. / hospital / family member" aria-label="Who" required />
          <select name="purpose" className="field" aria-label="Purpose">
            {region.consentPurposes.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
          </select>
          <button className="btn btn-primary">{t("patient.grant")}</button>
        </form>
      </section>

      <section className="card mb-5 p-4">
        <h2 className="mb-3 font-bold">👁 {t("patient.accessLog")}</h2>
        <ul className="space-y-1 text-sm">
          {access.map((a) => (
            <li key={a.id} className="flex justify-between gap-3">
              <span>{a.actorName} <span className="text-muted">· {a.action} {a.entityType}</span></span>
              <span className="text-muted">{dateTime(a.at)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card mb-10 p-4">
        <h2 className="mb-1 font-bold">⚖️ {t("patient.rights")}</h2>
        <p className="mb-3 text-xs text-muted">{region.privacyLaw.name}</p>
        <div className="flex flex-wrap gap-2">
          {(["EXPORT", "CORRECT", "ERASE"] as const).map((k) => (
            <form key={k} action={requestDataRight}>
              <input type="hidden" name="type" value={k} />
              <button className="btn btn-ghost text-sm">{t(k === "EXPORT" ? "patient.export" : k === "CORRECT" ? "patient.correct" : "patient.erase")}</button>
            </form>
          ))}
        </div>
        {p.dataRequests.length > 0 && <p className="mt-3 text-sm text-ok">✓ {t("patient.requestSent")} ({p.dataRequests.length})</p>}
      </section>
    </div>
  );
}
