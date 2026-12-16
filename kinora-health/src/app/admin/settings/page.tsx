import { AppShell } from "@/components/AppShell";
import { Card, PageTitle } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { readPolicy, type FamilyPolicy } from "@/lib/family-policy";
import { REGION_PACKS, getRegion } from "@/regions";
import { savePolicy, setRegion } from "@/app/actions/admin";
import { LOCALE_NAMES } from "@/i18n";

export const metadata = { title: "Family view & region" };

const LABELS: Record<keyof FamilyPolicy, [string, string]> = {
  showDoseGiven: ["Show medicines given", "“Medicine given (Nurse Priya)” appears when a dose is charted as given."],
  showMedicineNames: ["Include medicine names", "Off: families see “Scheduled medicine given” without the drug name."],
  showVitalsChecked: ["Show that vitals were checked", "Families see that a check happened, never the raw numbers."],
  showSampleCollected: ["Show samples collected", "e.g. “Urine sample collected for culture. Results after doctor review.”"],
  showDoctorRounds: ["Show doctor visits", "Plus the doctor's plain-words message when they write one."],
  resultsNeedDoctorRelease: ["Results need a doctor's release (always on)", "Lab results never reach families before a doctor has reviewed them."],
  sendMessages: ["Send updates by WhatsApp / SMS / voice", "Only to family members with consent. Uses the message outbox."],
};

export default async function Settings() {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  const tenant = await db.tenant.findUniqueOrThrow({ where: { id: user.tenantId } });
  const policy = readPolicy(tenant.familyPolicy);
  const region = getRegion(tenant.regionCode);

  return (
    <AppShell user={user}>
      <PageTitle title="Family view & region" subtitle="The hospital decides what families see. Late or missed doses are never shown to families — they stay on the internal ward board." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="What families see">
          <form action={savePolicy} className="space-y-3">
            {(Object.keys(LABELS) as (keyof FamilyPolicy)[]).map((k) => (
              <label key={k} className="flex gap-3 rounded-xl border border-line p-3">
                <input type="checkbox" name={k} defaultChecked={policy[k]} disabled={k === "resultsNeedDoctorRelease"} className="mt-1 h-5 min-h-0 w-5 accent-teal-800" />
                <span>
                  <span className="block font-semibold">{LABELS[k][0]}</span>
                  <span className="text-sm text-muted">{LABELS[k][1]}</span>
                </span>
              </label>
            ))}
            <button className="btn btn-primary">Save</button>
          </form>
        </Card>

        <Card title="Region pack">
          <form action={setRegion} className="mb-4 flex gap-2">
            <select name="region" defaultValue={tenant.regionCode} className="field" aria-label="Region pack">
              {Object.values(REGION_PACKS).map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
            <button className="btn btn-ghost">Switch</button>
          </form>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="font-semibold text-muted">Languages</dt><dd>{region.locales.map((l) => LOCALE_NAMES[l] ?? l).join(", ")}</dd>
            <dt className="font-semibold text-muted">Time zone</dt><dd>{region.timezone}</dd>
            <dt className="font-semibold text-muted">Units</dt><dd>Glucose {region.units.glucose} · creatinine {region.units.creatinine} · temperature °{region.units.temperature}</dd>
            <dt className="font-semibold text-muted">Health IDs</dt><dd>{region.idTypes.map((t) => t.label).join("; ")}</dd>
            <dt className="font-semibold text-muted">Consent purposes</dt><dd>{region.consentPurposes.map((p) => p.label).join("; ")}</dd>
            <dt className="font-semibold text-muted">Law</dt><dd><a className="text-teal-800 underline" href={region.privacyLaw.url} target="_blank" rel="noreferrer">{region.privacyLaw.name}</a><br /><span className="text-muted">{region.privacyLaw.summary}</span></dd>
            <dt className="font-semibold text-muted">Emergency access</dt><dd>{region.emergencyAccess}</dd>
            <dt className="font-semibold text-muted">Exchange</dt><dd>{region.exchange.name} ({region.exchange.status})</dd>
            <dt className="font-semibold text-muted">Retention</dt><dd>{region.retentionYears} years</dd>
          </dl>
        </Card>
      </div>
    </AppShell>
  );
}
