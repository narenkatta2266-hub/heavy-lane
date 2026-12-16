import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PatientBanner } from "@/components/PatientBanner";
import { Card, Empty, Pill } from "@/components/ui";
import { TrendChart } from "@/components/TrendChart";
import { OrderForm } from "@/components/doctor/OrderForm";
import { NoteForm } from "@/components/ward/NoteForm";
import { requireUser, regionOf, assertCan } from "@/lib/session";
import { db } from "@/lib/db";
import { auditView } from "@/lib/audit";
import { displayValue, isAbnormal } from "@/lib/units";
import { analyteByCode, VITALS } from "@/lib/lab-catalog";
import { fmtDate, fmtDateTime } from "@/components/format";
import { generateDischargeDraft, releaseResult, saveDischarge, stopOrder, verifyObservation } from "@/app/actions/doctor";
import { orderSample } from "@/app/actions/records";

export const metadata = { title: "Patient snapshot" };

const FILTERS = ["all", "visits", "reports", "notes", "results"] as const;

export default async function DoctorPatient({ params, searchParams }: { params: Promise<{ patientId: string }>; searchParams: Promise<{ f?: string }> }) {
  const { patientId } = await params;
  const { f = "all" } = await searchParams;
  const user = await requireUser(["DOCTOR"]);
  const region = regionOf(user);
  const tz = region.timezone;

  const patient = await db.patient.findUnique({
    where: { id: patientId },
    include: {
      allergies: true,
      conditions: { orderBy: { onset: "desc" } },
      encounters: { orderBy: { admittedAt: "desc" }, include: { bed: { include: { ward: true } } } },
      documents: { orderBy: { docDate: "desc" } },
    },
  });
  if (!patient) notFound();
  assertCan(user, "patient.viewClinical", { tenantId: patient.tenantId });
  await auditView(user, patient.id, "Patient", patient.id, "doctor snapshot");

  const active = patient.encounters.find((e) => e.status === "ACTIVE" && e.kind === "INPATIENT");
  const [orders, labs, vitals, samples, notes, unverified] = await Promise.all([
    active ? db.medicationOrder.findMany({ where: { encounterId: active.id }, orderBy: [{ status: "asc" }, { createdAt: "asc" }] }) : Promise.resolve([]),
    db.observation.findMany({ where: { patientId, category: "LAB" }, orderBy: { effectiveAt: "asc" } }),
    active ? db.observation.findMany({ where: { encounterId: active.id, category: "VITAL" }, orderBy: { effectiveAt: "asc" } }) : Promise.resolve([]),
    db.sampleOrder.findMany({ where: { encounter: { patientId } }, orderBy: { orderedAt: "desc" } }),
    db.careNote.findMany({ where: { encounter: { patientId } }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.observation.findMany({ where: { patientId, verified: false }, include: { document: true } }),
  ]);

  // Group labs by analyte for trends and "latest abnormal"
  const byCode = new Map<string, typeof labs>();
  for (const l of labs.filter((x) => x.verified)) byCode.set(l.code, [...(byCode.get(l.code) ?? []), l]);
  const latestAbnormal = [...byCode.values()]
    .map((arr) => arr[arr.length - 1])
    .filter((l) => isAbnormal(l.valueNum, l.refLow, l.refHigh))
    .sort((a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime());
  const trendCodes = ["2160-0", "6690-2", "1988-5", "4548-4", "718-7", "2951-2", "33959-8", "777-3"].filter((c) => (byCode.get(c)?.length ?? 0) >= 2);

  const vitalSeries = (code: string) => vitals.filter((v) => v.code === code && v.valueNum != null);
  const toPts = (arr: { effectiveAt: Date; valueNum: number | null; code: string; unit: string | null; refLow: number | null; refHigh: number | null }[]) =>
    arr.map((o) => ({ t: o.effectiveAt, v: displayValue(o, region.units).value as number }));

  const toRelease = samples.filter((s) => s.status === "RESULTED" && !s.releasedAt);

  type Item = { at: Date; kind: (typeof FILTERS)[number]; title: string; body?: string; href?: string; tone?: "bad" | "ok" | "info" | "neutral" };
  const timeline: Item[] = [
    ...patient.encounters.map((e) => ({ at: e.admittedAt, kind: "visits" as const, title: `${e.kind === "INPATIENT" ? "Admission" : e.kind === "EMERGENCY" ? "Emergency visit" : "Outpatient visit"}: ${e.reason}`, body: e.dischargeSummary ?? undefined, tone: "info" as const })),
    ...patient.documents.map((d) => ({ at: d.docDate, kind: "reports" as const, title: `📎 ${d.title}`, body: d.facility ?? undefined, href: `/api/documents/${d.id}` })),
    ...notes.map((n) => ({ at: n.createdAt, kind: "notes" as const, title: `${n.kind === "ROUND" ? "Round" : n.kind.charAt(0) + n.kind.slice(1).toLowerCase()} — ${n.authorName}`, body: n.text })),
    ...samples.filter((s) => s.resultedAt).map((s) => ({ at: s.resultedAt!, kind: "results" as const, title: `🧪 ${s.test}`, body: s.resultSummary ?? undefined, tone: s.abnormal ? ("bad" as const) : ("ok" as const) })),
  ]
    .filter((i) => f === "all" || i.kind === f)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 60);

  return (
    <AppShell user={user} wide>
      <div className="mb-3 flex flex-wrap gap-3 text-sm no-print">
        <Link href="/doctor" className="text-teal-800 hover:underline">← My patients</Link>
        {active && <Link href={`/ward/${active.id}`} className="text-teal-800 hover:underline">Bedside chart</Link>}
        <a href={`/api/ips/${patient.id}`} className="text-teal-800 hover:underline">Download IPS (FHIR)</a>
      </div>
      <PatientBanner patient={patient} bed={active?.bed?.label} ward={active?.bed?.ward.name} attending={active?.attendingName} reason={active?.reason} admittedAt={active?.admittedAt} />

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Problems">
          <ul className="space-y-1 text-sm">
            {patient.conditions.map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span>{c.name}</span>
                <span className="text-muted">{c.code}{c.onset ? ` · since ${c.onset.getFullYear()}` : ""}</span>
              </li>
            ))}
            {!patient.conditions.length && <li className="text-muted">None recorded</li>}
          </ul>
        </Card>
        <Card title="Latest abnormal results">
          <ul className="space-y-1 text-sm">
            {latestAbnormal.slice(0, 8).map((l) => {
              const dv = displayValue(l, region.units);
              return (
                <li key={l.id} className="flex justify-between gap-2">
                  <span>{l.display}</span>
                  <span className="font-semibold text-bad">{dv.value} {dv.unit} <span className="font-normal text-muted">({fmtDate(l.effectiveAt, tz)})</span></span>
                </li>
              );
            })}
            {!latestAbnormal.length && <li className="text-muted">All latest results within range.</li>}
          </ul>
        </Card>
        <Card title="Needs your attention">
          <div className="space-y-3 text-sm">
            {toRelease.map((s) => (
              <form key={s.id} action={releaseResult} className="rounded-xl border border-due/40 bg-due-bg p-3">
                <input type="hidden" name="sampleId" value={s.id} />
                <div className="font-semibold">{s.test}</div>
                <div className="text-muted">{s.resultSummary}</div>
                <input name="message" className="field mt-2" placeholder="Plain-words message for family (optional)" />
                <button className="btn btn-primary mt-2 text-sm">Release to family</button>
              </form>
            ))}
            {unverified.map((o) => (
              <form key={o.id} action={verifyObservation} className="rounded-xl border border-line p-3">
                <input type="hidden" name="observationId" value={o.id} />
                <div><span className="font-semibold">{o.display}: {o.valueNum} {o.unit}</span> <Pill tone="due">unverified upload</Pill></div>
                <div className="text-xs text-muted">From “{o.document?.title}” — check against the source file.</div>
                {o.documentId && <a className="text-xs text-teal-800 underline" href={`/api/documents/${o.documentId}`} target="_blank">Open source file</a>}
                <div className="mt-2 flex gap-2">
                  <button name="decision" value="verify" className="btn btn-primary text-sm">Confirm</button>
                  <button name="decision" value="reject" className="btn btn-ghost text-sm">Reject</button>
                </div>
              </form>
            ))}
            {!toRelease.length && !unverified.length && <Empty>Nothing waiting.</Empty>}
          </div>
        </Card>
      </div>

      {active && (
        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          {[VITALS.temperature, VITALS.heartRate, VITALS.spo2].map((v) => {
            const s = vitalSeries(v.code);
            const last = s[s.length - 1];
            const dv = last ? displayValue(last, region.units) : null;
            return (
              <Card key={v.code} title={v.display} action={dv && <span className="text-lg font-bold">{dv.value} <span className="text-xs font-normal text-muted">{dv.unit}</span></span>}>
                {s.length ? <TrendChart label={v.display} points={toPts(s)} refLow={displayValue({ ...last, valueNum: v.refLow }, region.units).value as number} refHigh={displayValue({ ...last, valueNum: v.refHigh }, region.units).value as number} unit={dv?.unit} /> : <Empty>No readings</Empty>}
              </Card>
            );
          })}
        </div>
      )}

      <Card title="Lab trends — all visits, all hospitals" className="mt-5">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {trendCodes.map((code) => {
            const arr = byCode.get(code)!;
            const last = arr[arr.length - 1];
            const dv = displayValue(last, region.units);
            const a = analyteByCode(code);
            return (
              <div key={code}>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold">{a?.display ?? last.display}</span>
                  <span className={`font-bold ${isAbnormal(last.valueNum, last.refLow, last.refHigh) ? "text-bad" : "text-ink"}`}>{dv.value} <span className="text-xs font-normal text-muted">{dv.unit}</span></span>
                </div>
                <TrendChart label={last.display} points={toPts(arr)} refLow={dv.refLow} refHigh={dv.refHigh} unit={dv.unit} height={100} />
                <div className="text-[11px] text-muted">{fmtDate(arr[0].effectiveAt, tz)} → {fmtDate(last.effectiveAt, tz)} · {arr.length} results</div>
              </div>
            );
          })}
        </div>
      </Card>

      {active && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card title="Medicine orders">
            <ul className="mb-4 space-y-2 text-sm">
              {orders.map((o) => (
                <li key={o.id} className={`flex flex-wrap items-center gap-2 rounded-xl border p-2 ${o.status === "ACTIVE" ? "border-line" : "border-line bg-ivory text-muted line-through"}`}>
                  <span className="flex-1"><strong>{o.drug}</strong> {o.dose} · {o.route} · {o.times.join(", ")}</span>
                  {o.status === "ACTIVE" ? (
                    <form action={stopOrder}><input type="hidden" name="orderId" value={o.id} /><button className="btn btn-ghost text-xs">Stop</button></form>
                  ) : (
                    <span className="text-xs no-underline">{o.status.toLowerCase()}</span>
                  )}
                </li>
              ))}
            </ul>
            <OrderForm encounterId={active.id} />
            <form action={orderSample} className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              <input type="hidden" name="encounterId" value={active.id} />
              <select name="type" className="field w-32" aria-label="Sample type">
                {["BLOOD", "URINE", "STOOL", "CULTURE", "SPUTUM", "SWAB"].map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
              </select>
              <input name="test" className="field flex-1" placeholder="Test, e.g. Urine culture" aria-label="Test" />
              <button className="btn btn-ghost">Order sample</button>
            </form>
          </Card>
          <Card title="Round note">
            <NoteForm encounterId={active.id} role="DOCTOR" kinds={["ROUND", "PROCEDURE"]} />
          </Card>
        </div>
      )}

      {active && (
        <Card title="Discharge summary" className="mt-5" action={<form action={generateDischargeDraft}><input type="hidden" name="encounterId" value={active.id} /><button className="btn btn-accent text-sm">✨ Draft from the chart</button></form>}>
          <form action={saveDischarge} className="space-y-2">
            <input type="hidden" name="encounterId" value={active.id} />
            <textarea name="summary" rows={active.dischargeSummary ? 16 : 4} defaultValue={active.dischargeSummary ?? ""} key={active.dischargeSummary ?? "empty"} className="field font-mono text-sm" placeholder="Click “Draft from the chart” to start from what is already recorded." />
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-ghost" name="finalise" value="no">Save draft</button>
              <button className="btn btn-primary" name="finalise" value="yes">Sign and discharge</button>
            </div>
          </form>
        </Card>
      )}

      <Card title="Full history" className="mt-5" action={
        <div className="flex flex-wrap gap-1 no-print">
          {FILTERS.map((k) => (
            <Link key={k} href={`?f=${k}`} className={`rounded-full border px-3 py-1 text-xs font-semibold ${f === k ? "border-teal-800 bg-teal-800 text-white" : "border-line"}`}>{k}</Link>
          ))}
        </div>
      }>
        <ol className="relative space-y-3 border-s-2 border-teal-100 ps-5">
          {timeline.map((i, idx) => (
            <li key={idx} className="text-sm">
              <span className="absolute -start-[7px] mt-1.5 h-3 w-3 rounded-full bg-teal-800" aria-hidden="true" />
              <div className="text-xs text-muted">{fmtDateTime(i.at, tz)}</div>
              <div className="font-semibold">
                {i.href ? <a href={i.href} className="text-teal-800 underline" target="_blank">{i.title}</a> : i.title}{" "}
                {i.tone === "bad" && <Pill tone="bad">abnormal</Pill>}
              </div>
              {i.body && <p className="mt-0.5 whitespace-pre-line text-muted">{i.body}</p>}
            </li>
          ))}
        </ol>
      </Card>
    </AppShell>
  );
}
