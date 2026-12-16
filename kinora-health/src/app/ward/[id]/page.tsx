import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PatientBanner } from "@/components/PatientBanner";
import { Card, Empty, Pill } from "@/components/ui";
import { DoseList, type DoseView } from "@/components/ward/DoseList";
import { VitalsForm } from "@/components/ward/VitalsForm";
import { NoteForm } from "@/components/ward/NoteForm";
import { requireUser, regionOf } from "@/lib/session";
import { db } from "@/lib/db";
import { encounterForStaff, toMarAdmins, toMarOrders, MAR_WINDOW_AHEAD_H, MAR_WINDOW_BACK_H } from "@/lib/queries";
import { buildDoses, summarise } from "@/lib/mar";
import { auditView } from "@/lib/audit";
import { collectSample, logFamilyCall, recordIO } from "@/app/actions/ward";
import { displayValue, isAbnormal } from "@/lib/units";
import { fmtDateTime, fmtTime, relTime } from "@/components/format";
import { VITALS } from "@/lib/lab-catalog";

export const metadata = { title: "Bedside chart" };

export default async function BedsidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(["NURSE", "DOCTOR", "ADMIN"]);
  const region = regionOf(user);
  const enc = await encounterForStaff(user, id);
  await auditView(user, enc.patientId, "Encounter", enc.id, "bedside chart");

  const now = new Date();
  const from = new Date(now.getTime() - MAR_WINDOW_BACK_H * 3600_000);
  const to = new Date(now.getTime() + MAR_WINDOW_AHEAD_H * 3600_000);
  const [orders, admins, vitals, io, samples, notes, calls] = await Promise.all([
    db.medicationOrder.findMany({ where: { encounterId: enc.id } }),
    db.medicationAdministration.findMany({ where: { encounterId: enc.id, scheduledAt: { gte: from, lte: to } } }),
    db.observation.findMany({ where: { encounterId: enc.id, category: "VITAL" }, orderBy: { effectiveAt: "desc" }, take: 60 }),
    db.observation.findMany({ where: { encounterId: enc.id, category: "INTAKE_OUTPUT", effectiveAt: { gte: new Date(now.getTime() - 24 * 3600_000) } } }),
    db.sampleOrder.findMany({ where: { encounterId: enc.id }, orderBy: { orderedAt: "desc" } }),
    db.careNote.findMany({ where: { encounterId: enc.id }, orderBy: { createdAt: "desc" }, take: 8 }),
    db.familyCall.count({ where: { encounterId: enc.id, at: { gte: new Date(now.getTime() - 24 * 3600_000) } } }),
  ]);

  const doses = buildDoses(toMarOrders(orders), toMarAdmins(admins), { from, to, now, timeZone: region.timezone });
  const sum = summarise(doses.filter((d) => d.scheduledAt <= now || d.state === "due"));
  const view: DoseView[] = doses.map((d) => ({
    key: d.key,
    orderId: d.orderId,
    drug: d.drug,
    dose: d.dose,
    route: d.route,
    instructions: d.instructions,
    scheduledAt: d.scheduledAt.toISOString(),
    time: fmtTime(d.scheduledAt, region.timezone, "en-GB"),
    state: d.state,
    by: d.admin?.nurseName,
    actedTime: d.admin ? fmtTime(d.admin.actedAt, region.timezone, "en-GB") : undefined,
    reason: d.admin?.reason,
    minutesLate: d.minutesLate,
  }));

  // Latest value of each vital
  const latest = new Map<string, (typeof vitals)[number]>();
  for (const v of vitals) if (!latest.has(v.code)) latest.set(v.code, v);
  const lastAt = vitals[0]?.effectiveAt;
  const ioSum = (code: string) => io.filter((o) => o.code === code).reduce((a, o) => a + (o.valueNum ?? 0), 0);
  const intake = ioSum("9000-2") + ioSum("8975-4");
  const output = ioSum("9187-6");

  return (
    <AppShell user={user} wide>
      <div className="mb-3 text-sm"><Link href="/ward" className="text-teal-800 hover:underline">← Ward board</Link></div>
      <PatientBanner patient={enc.patient} bed={enc.bed?.label} ward={enc.bed?.ward.name} attending={enc.attendingName} reason={enc.reason} admittedAt={enc.admittedAt}>
        <form action={logFamilyCall} className="no-print">
          <input type="hidden" name="encounterId" value={enc.id} />
          <button className="btn bg-white/15 text-sm text-white hover:bg-white/25" title="Tap whenever a relative phones the nursing station">
            📞 Family called ({calls} today)
          </button>
        </form>
      </PatientBanner>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <Card
            title="Medicines — last 12 h and next 12 h"
            action={
              <div className="flex gap-1">
                {sum.onTimePct != null && <Pill tone={sum.onTimePct >= 95 ? "ok" : "due"}>{sum.onTimePct}% on time</Pill>}
                {sum.missed > 0 && <Pill tone="bad">{sum.missed} missed</Pill>}
              </div>
            }
          >
            {view.length ? <DoseList encounterId={enc.id} doses={view} /> : <Empty>No active medicine orders.</Empty>}
          </Card>

          <Card title="Notes">
            <NoteForm encounterId={enc.id} role={user.role} kinds={user.role === "DOCTOR" ? ["ROUND", "PROCEDURE"] : ["NURSING", "HANDOVER", "PROCEDURE"]} />
            <ul className="mt-5 space-y-3 border-t border-line pt-4">
              {notes.map((n) => (
                <li key={n.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Pill tone={n.kind === "ROUND" ? "info" : "neutral"} icon={false}>{n.kind.toLowerCase()}</Pill>
                    <span className="font-semibold text-ink">{n.authorName}</span>
                    <span>{fmtDateTime(n.createdAt, region.timezone)}</span>
                  </div>
                  <p className="mt-1">{n.text}</p>
                  {n.familyText && <p className="mt-1 rounded-lg bg-teal-50 p-2 text-teal-900">👪 Shared with family: “{n.familyText}”</p>}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-2">
          <Card title="Vitals" action={lastAt && <span className="text-xs text-muted">Last {relTime(lastAt)}</span>}>
            <div className="mb-4 grid grid-cols-3 gap-2">
              {(["systolic", "heartRate", "spo2", "temperature", "respRate", "glucose"] as const).map((k) => {
                const v = latest.get(VITALS[k].code);
                const dv = v ? displayValue(v, region.units) : null;
                const bad = v && isAbnormal(v.valueNum, v.refLow, v.refHigh);
                const dia = k === "systolic" ? latest.get(VITALS.diastolic.code) : null;
                return (
                  <div key={k} className={`rounded-xl border p-2 text-center ${bad ? "border-bad/40 bg-bad-bg" : "border-line bg-ivory"}`}>
                    <div className="text-[11px] font-semibold text-muted">{k === "systolic" ? "BP" : VITALS[k].display.replace("Oxygen saturation (SpO2)", "SpO₂").replace("Body temperature", "Temp").replace("Respiratory rate", "Resp.").replace("Bedside glucose", "Sugar")}</div>
                    <div className={`text-lg font-bold ${bad ? "text-bad" : "text-ink"}`}>
                      {dv ? (k === "systolic" && dia ? `${dv.value}/${dia.valueNum}` : dv.value) : "—"}
                      {bad && <span className="sr-only"> (abnormal)</span>}
                    </div>
                    <div className="text-[10px] text-muted">{dv?.unit}</div>
                  </div>
                );
              })}
            </div>
            <VitalsForm encounterId={enc.id} tempUnit={region.units.temperature} />
          </Card>

          <Card title="Intake / output (24 h)" action={<span className="text-sm font-semibold">In {intake} mL · Out {output} mL</span>}>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["oralIntake", "Oral fluids", [100, 200]],
                ["ivIntake", "IV fluids", [250, 500]],
                ["urineOutput", "Urine", [100, 200]],
                ["stool", "Stool passed", [1]],
              ].flatMap(([kind, label, amounts]) =>
                (amounts as number[]).map((amt) => (
                  <form key={`${kind}-${amt}`} action={recordIO}>
                    <input type="hidden" name="encounterId" value={enc.id} />
                    <input type="hidden" name="kind" value={kind as string} />
                    <input type="hidden" name="value" value={amt} />
                    <button className="btn btn-ghost w-full text-sm">+ {label as string} {kind === "stool" ? "×1" : `${amt} mL`}</button>
                  </form>
                )),
              )}
            </div>
          </Card>

          <Card title="Samples (urine, stool, blood, cultures)">
            <ul className="space-y-2">
              {samples.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2 text-sm" data-testid="sample-row">
                  <span className="w-16 font-bold">{s.type.charAt(0) + s.type.slice(1).toLowerCase()}</span>
                  <span className="min-w-0 flex-1">{s.test}</span>
                  {s.status === "ORDERED" ? (
                    <form action={collectSample}>
                      <input type="hidden" name="sampleId" value={s.id} />
                      <button className="btn btn-accent text-sm">Collected now</button>
                    </form>
                  ) : s.status === "RESULTED" ? (
                    <Pill tone={s.abnormal ? "bad" : "ok"}>Result{s.releasedAt ? " · shared" : ""}</Pill>
                  ) : (
                    <Pill tone="info">In lab · {s.collectedAt ? fmtTime(s.collectedAt, region.timezone) : ""}</Pill>
                  )}
                </li>
              ))}
              {!samples.length && <Empty>No samples ordered.</Empty>}
            </ul>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
