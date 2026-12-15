import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Card, PageTitle, Pill, Stat } from "@/components/ui";
import { LinkExchangeButton } from "@/components/admin/ClientForms";
import { requireUser, regionOf } from "@/lib/session";
import { pilotMetrics } from "@/lib/metrics";

export const metadata = { title: "Hospital dashboard" };

export default async function AdminHome() {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  const region = regionOf(user);
  const m = await pilotMetrics(user.tenantId, region.timezone);
  const maxCalls = Math.max(1, ...m.callsByDay.map((d) => d.perPatient));
  const first = m.callsByDay.find((d) => d.calls > 0);
  const last = m.callsByDay[m.callsByDay.length - 1];
  const drop = first && first.perPatient > 0 ? Math.round(((first.perPatient - last.perPatient) / first.perPatient) * 100) : null;

  return (
    <AppShell user={user} wide>
      <PageTitle title="Pilot dashboard" subtitle={`${user.tenantName} · last 7 days · ${m.activePatients} patients admitted now`} action={<Pill tone={m.chain.ok ? "ok" : "bad"}>Audit chain {m.chain.ok ? `intact (${m.chain.count} entries)` : "BROKEN"}</Pill>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Doses charted on time" value={m.onTimePct != null ? `${m.onTimePct}%` : "—"} hint={`Target ≥ 95% · ${m.dosesRecorded} doses recorded`} tone={m.onTimePct != null && m.onTimePct >= 95 ? "ok" : "due"} />
        <Stat label="Missed doses (24 h, internal)" value={m.missed24} hint="No record 60 min after due. Never shown to families." tone={m.missed24 ? "bad" : "ok"} />
        <Stat label="Family updates published" value={m.updates} hint={`${m.messages} sent by WhatsApp/SMS · ${m.feedViews} family visits to the feed`} />
        <Stat label="Discharge summary: draft → signed" value={m.dischargeMinutes != null ? `${m.dischargeMinutes} min` : "—"} hint="Drafted from the chart in one click" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card title="Family calls to the nursing station, per patient per day" className="lg:col-span-2" action={drop != null && drop > 0 ? <Pill tone="ok">−{drop}% since day 1 · target −40%</Pill> : null}>
          <div className="flex h-48 items-end gap-3" role="img" aria-label="Bar chart of family calls per patient per day">
            {m.callsByDay.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-sm font-bold">{d.perPatient}</span>
                <div className="w-full rounded-t-lg bg-teal-700" style={{ height: `${(d.perPatient / maxCalls) * 140 + 4}px` }} />
                <span className="text-xs text-muted">{new Date(`${d.day}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" })}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Nurses tap “Family called” on the bedside chart. Fewer calls = nurses spend more time on care.</p>
        </Card>
        <Card title={`National exchange: ${region.exchange.name}`}>
          <p className="mb-3 text-sm text-muted">Adapter status: <strong>{region.exchange.status}</strong>. Links each active admission and pushes an International Patient Summary.</p>
          <LinkExchangeButton label="Link active admissions" />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card title="Records">
          <p className="text-sm"><strong>{m.docs}</strong> documents in the vault · <strong>{m.unverified}</strong> uploaded values waiting for a doctor to verify.</p>
        </Card>
        <Card title="Held or refused doses">
          <p className="text-sm"><strong>{m.heldOrRefused}</strong> in 7 days, each with a reason recorded by the nurse.</p>
        </Card>
        <Card title="Settings">
          <ul className="space-y-1 text-sm">
            <li><Link className="text-teal-800 underline" href="/admin/settings">What families can see · region pack</Link></li>
            <li><Link className="text-teal-800 underline" href="/admin/audit">Audit trail</Link></li>
            <li><Link className="text-teal-800 underline" href="/admin/outbox">WhatsApp / SMS outbox</Link></li>
            <li><Link className="text-teal-800 underline" href="/admin/import">Import patients</Link></li>
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
