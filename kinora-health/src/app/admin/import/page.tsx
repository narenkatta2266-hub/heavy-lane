import { AppShell } from "@/components/AppShell";
import { Card, PageTitle } from "@/components/ui";
import { ImportForm } from "@/components/admin/ClientForms";
import { requireUser, regionOf } from "@/lib/session";

export const metadata = { title: "Import" };

export default async function ImportPage() {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  const region = regionOf(user);
  return (
    <AppShell user={user}>
      <PageTitle title="Import from your existing system" subtitle="Kinora sits beside your hospital software. Start with a patient list; lab and admission feeds (HL7 v2 ADT/ORU, FHIR) connect in the pilot setup." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Patients (CSV)"><ImportForm /></Card>
        <Card title={`Accepted ID types in ${region.name}`}>
          <ul className="space-y-2 text-sm">
            {region.idTypes.map((t) => (
              <li key={t.code}><code>{t.code}</code> — {t.label}. Example: <span className="font-mono">{t.example}</span></li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">IDs are checked against the region pack, stored encrypted (AES-256-GCM) and found by a keyed hash. Duplicates are skipped.</p>
        </Card>
      </div>
    </AppShell>
  );
}
