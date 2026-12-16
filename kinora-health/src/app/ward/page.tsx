import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PageTitle, Pill } from "@/components/ui";
import { requireUser, regionOf } from "@/lib/session";
import { wardBoard } from "@/lib/queries";
import { ageYears, dayOfStay, fmtTime, relTime } from "@/components/format";

export const metadata = { title: "Ward board" };

export default async function WardPage() {
  const user = await requireUser(["NURSE", "DOCTOR", "ADMIN"]);
  const region = regionOf(user);
  const rows = await wardBoard(user);
  const totals = rows.reduce(
    (a, r) => ({ due: a.due + r.summary.due, late: a.late + r.summary.late, missed: a.missed + r.summary.missed, samples: a.samples + r.pendingSamples }),
    { due: 0, late: 0, missed: 0, samples: 0 },
  );

  return (
    <AppShell user={user} wide>
      <PageTitle
        title="Ward board"
        subtitle={`${rows.length} patients admitted · ${new Intl.DateTimeFormat("en-IN", { timeZone: region.timezone, dateStyle: "full", timeStyle: "short" }).format(new Date())}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Pill tone={totals.due ? "due" : "ok"}>{totals.due} doses due now</Pill>
            <Pill tone={totals.late + totals.missed ? "bad" : "ok"}>{totals.late + totals.missed} late or missed</Pill>
            <Pill tone={totals.samples ? "due" : "ok"}>{totals.samples} samples to collect</Pill>
          </div>
        }
      />
      <p className="mb-4 text-sm text-muted">Late and missed doses are shown to staff only. Families never see them.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => {
          const severe = r.patient.allergies.some((a) => a.severity === "severe" || a.substance);
          return (
            <Link key={r.id} href={`/ward/${r.id}`} className="card block p-4 transition hover:border-teal-700 hover:shadow-md" data-testid="ward-card">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-amber-600">{r.bed?.label} · {r.bed?.ward.name}</div>
                  <div className="text-lg font-bold">{r.patient.name}</div>
                  <div className="text-sm text-muted">
                    {ageYears(r.patient.birthDate)} {r.patient.sex} · Day {dayOfStay(r.admittedAt)} · {r.attendingName}
                  </div>
                </div>
                {severe && r.patient.allergies.length > 0 && <Pill tone="bad">Allergy</Pill>}
              </div>
              <p className="mt-2 line-clamp-1 text-sm">{r.reason}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.summary.due > 0 && <Pill tone="due">{r.summary.due} due</Pill>}
                {r.summary.late > 0 && <Pill tone="bad">{r.summary.late} late</Pill>}
                {r.summary.missed > 0 && <Pill tone="bad">{r.summary.missed} missed</Pill>}
                {r.pendingSamples > 0 && <Pill tone="due">{r.pendingSamples} sample{r.pendingSamples > 1 ? "s" : ""} to collect</Pill>}
                {r.summary.due + r.summary.late + r.summary.missed + r.pendingSamples === 0 && <Pill tone="ok">All up to date</Pill>}
              </div>
              <div className="mt-3 flex justify-between text-xs text-muted">
                <span>Next: {r.nextDue ? `${r.nextDue.drug} at ${fmtTime(r.nextDue.scheduledAt, region.timezone)}` : "—"}</span>
                <span>Vitals {r.lastVitalsAt ? relTime(r.lastVitalsAt) : "not yet"}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </AppShell>
  );
}
