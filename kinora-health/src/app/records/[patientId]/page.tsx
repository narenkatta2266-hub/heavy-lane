import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PatientBanner } from "@/components/PatientBanner";
import { Card, Empty, Pill } from "@/components/ui";
import { UploadForm } from "@/components/UploadForm";
import { requireUser, regionOf, assertCan } from "@/lib/session";
import { db } from "@/lib/db";
import { auditView } from "@/lib/audit";
import { fmtDate } from "@/components/format";
import { decryptField, maskId } from "@/lib/crypto";

export const metadata = { title: "Patient records" };

export default async function PatientRecords({ params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = await params;
  const user = await requireUser(["FRONT_DESK", "NURSE", "DOCTOR", "LAB", "ADMIN"]);
  const tz = regionOf(user).timezone;
  const patient = await db.patient.findUnique({
    where: { id: patientId },
    include: { allergies: true, documents: { orderBy: { docDate: "desc" }, include: { observations: true } } },
  });
  if (!patient) notFound();
  assertCan(user, "document.upload", { tenantId: patient.tenantId });
  await auditView(user, patient.id, "Patient", patient.id, "records");

  return (
    <AppShell user={user}>
      <div className="mb-3 text-sm"><Link href="/records" className="text-teal-800 hover:underline">← Find another patient</Link></div>
      <PatientBanner patient={patient} />
      {patient.idType && patient.idValueEnc && (
        <p className="mb-4 text-sm text-muted">{patient.idType}: <span className="font-mono">{maskId(decryptField(patient.idValueEnc))}</span> (stored encrypted)</p>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Add a report">
          <UploadForm patientId={patient.id} />
        </Card>
        <Card title={`Documents (${patient.documents.length})`}>
          <ul className="space-y-2">
            {patient.documents.map((d) => (
              <li key={d.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a href={`/api/documents/${d.id}`} target="_blank" className="font-semibold text-teal-800 hover:underline">📎 {d.title}</a>
                  <span className="text-muted">{fmtDate(d.docDate, tz)}</span>
                </div>
                <div className="text-xs text-muted">{d.kind.replace("_", " ").toLowerCase()} · {d.facility ?? "—"} · uploaded by {d.uploadedBy}</div>
                {d.observations.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {d.observations.map((o) => (
                      <Pill key={o.id} tone={o.verified ? "ok" : "due"}>{o.display} {o.valueNum} {o.unit}{o.verified ? "" : " · unverified"}</Pill>
                    ))}
                  </div>
                )}
              </li>
            ))}
            {!patient.documents.length && <Empty>No documents yet.</Empty>}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
