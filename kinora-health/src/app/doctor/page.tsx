import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Card, PageTitle, Pill } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { wardBoard } from "@/lib/queries";
import { ageYears, dayOfStay } from "@/components/format";

export const metadata = { title: "My patients" };

export default async function DoctorHome({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser(["DOCTOR"]);
  const { q } = await searchParams;
  const board = await wardBoard(user);
  const mine = board.filter((b) => b.attendingName === user.name);
  const others = board.filter((b) => b.attendingName !== user.name);
  const pendingRelease = await db.sampleOrder.count({ where: { status: "RESULTED", releasedAt: null, encounter: { tenantId: user.tenantId } } });
  const unverified = await db.observation.count({ where: { verified: false, patient: { tenantId: user.tenantId } } });
  const found = q?.trim()
    ? await db.patient.findMany({
        where: { tenantId: user.tenantId, OR: [{ name: { contains: q.trim(), mode: "insensitive" } }, { cardNumber: { equals: q.trim().toUpperCase() } }, { phone: q.trim() }] },
        take: 10,
      })
    : [];

  const Row = ({ r }: { r: (typeof board)[number] }) => (
    <Link href={`/doctor/${r.patient.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3 hover:border-teal-700 hover:bg-teal-50" data-testid="doctor-patient">
      <span className="w-16 font-bold text-amber-600">{r.bed?.label}</span>
      <span className="min-w-40 flex-1">
        <span className="font-bold">{r.patient.name}</span> <span className="text-sm text-muted">{ageYears(r.patient.birthDate)} {r.patient.sex} · Day {dayOfStay(r.admittedAt)}</span>
        <span className="block text-sm text-muted">{r.reason}</span>
      </span>
      {r.summary.missed + r.summary.late > 0 && <Pill tone="bad">{r.summary.missed + r.summary.late} late/missed doses</Pill>}
      {r.inLab > 0 && <Pill tone="info">{r.inLab} in lab</Pill>}
    </Link>
  );

  return (
    <AppShell user={user}>
      <PageTitle title={`Good day, ${user.name}`} subtitle={user.title ?? undefined} />
      <div className="mb-5 flex flex-wrap gap-2">
        <Pill tone={pendingRelease ? "due" : "ok"}>{pendingRelease} results waiting for your review before families see them</Pill>
        <Pill tone={unverified ? "due" : "ok"}>{unverified} uploaded values to verify</Pill>
      </div>
      <form className="mb-5 flex gap-2" role="search">
        <input name="q" defaultValue={q} className="field" placeholder="Find any patient: name, Kinora card (KN-…), or phone" aria-label="Search patients" />
        <button className="btn btn-primary">Search</button>
      </form>
      {q && (
        <Card title={`Search results for “${q}”`} className="mb-5">
          <ul className="space-y-2">
            {found.map((p) => (
              <li key={p.id}><Link className="font-semibold text-teal-800 hover:underline" href={`/doctor/${p.id}`}>{p.name}</Link> <span className="text-sm text-muted">{p.cardNumber} · {ageYears(p.birthDate)} {p.sex}</span></li>
            ))}
            {!found.length && <li className="text-muted">No match.</li>}
          </ul>
        </Card>
      )}
      <Card title={`Under your care (${mine.length})`} className="mb-5">
        <div className="space-y-2">{mine.map((r) => <Row key={r.id} r={r} />)}</div>
      </Card>
      <Card title={`Other admitted patients (${others.length})`}>
        <div className="space-y-2">{others.map((r) => <Row key={r.id} r={r} />)}</div>
      </Card>
    </AppShell>
  );
}
