import { AppShell } from "@/components/AppShell";
import { Card, Empty, PageTitle, Pill } from "@/components/ui";
import { requireUser, regionOf } from "@/lib/session";
import { db } from "@/lib/db";
import { collectSample } from "@/app/actions/ward";
import { enterLabResult } from "@/app/actions/records";
import { fmtDateTime } from "@/components/format";

export const metadata = { title: "Samples" };

export default async function LabPage() {
  const user = await requireUser(["LAB", "DOCTOR"]);
  const tz = regionOf(user).timezone;
  const samples = await db.sampleOrder.findMany({
    where: { encounter: { tenantId: user.tenantId, status: "ACTIVE" }, status: { in: ["ORDERED", "COLLECTED", "IN_LAB"] } },
    include: { encounter: { include: { patient: true, bed: true } } },
    orderBy: { orderedAt: "asc" },
  });
  const toCollect = samples.filter((s) => s.status === "ORDERED");
  const inLab = samples.filter((s) => s.status !== "ORDERED");

  return (
    <AppShell user={user}>
      <PageTitle title="Sample worklist" subtitle="Urine, stool, blood and culture samples from ordered to resulted. Families only see results after the doctor releases them." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`To collect (${toCollect.length})`}>
          <ul className="space-y-2">
            {toCollect.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
                <Pill tone="due">{s.type.toLowerCase()}</Pill>
                <span className="flex-1"><strong>{s.test}</strong><br /><span className="text-muted">{s.encounter.patient.name} · {s.encounter.bed?.label} · ordered {fmtDateTime(s.orderedAt, tz)} by {s.orderedBy}</span></span>
                <form action={collectSample}><input type="hidden" name="sampleId" value={s.id} /><button className="btn btn-accent text-sm">Collected</button></form>
              </li>
            ))}
            {!toCollect.length && <Empty>Nothing to collect.</Empty>}
          </ul>
        </Card>
        <Card title={`In the lab (${inLab.length})`}>
          <ul className="space-y-3">
            {inLab.map((s) => (
              <li key={s.id} className="rounded-xl border border-line p-3 text-sm">
                <div><Pill tone="info">{s.type.toLowerCase()}</Pill> <strong>{s.test}</strong></div>
                <div className="text-muted">{s.encounter.patient.name} · collected {s.collectedAt ? fmtDateTime(s.collectedAt, tz) : "—"} by {s.collectedBy}</div>
                <form action={enterLabResult} className="mt-2 space-y-2">
                  <input type="hidden" name="sampleId" value={s.id} />
                  <input name="summary" className="field" placeholder="Result summary, e.g. No growth after 48 h" required />
                  <textarea name="values" rows={2} className="field font-mono text-xs" placeholder={"Optional values, one per line:\nCreatinine 1.3 mg/dL 0.7-1.3"} />
                  <label className="flex items-center gap-2"><input type="checkbox" name="abnormal" className="min-h-0" /> Abnormal</label>
                  <button className="btn btn-primary text-sm">Save result (goes to doctor for review)</button>
                </form>
              </li>
            ))}
            {!inLab.length && <Empty>No samples in the lab.</Empty>}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
