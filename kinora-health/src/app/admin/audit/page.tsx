import { AppShell } from "@/components/AppShell";
import { Card, PageTitle, Pill } from "@/components/ui";
import { requireUser, regionOf, assertCan } from "@/lib/session";
import { db } from "@/lib/db";
import { verifyTenantChain, writeAudit } from "@/lib/audit";
import { fmtDateTime } from "@/components/format";

export const metadata = { title: "Audit trail" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  assertCan(user, "audit.view", { tenantId: user.tenantId });
  const { action } = await searchParams;
  const tz = regionOf(user).timezone;
  const chain = await verifyTenantChain(user.tenantId);
  const rows = await db.auditEvent.findMany({ where: { tenantId: user.tenantId, ...(action ? { action } : {}) }, orderBy: { seq: "desc" }, take: 200 });
  const patients = await db.patient.findMany({ where: { id: { in: rows.map((r) => r.patientId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const pname = new Map(patients.map((p) => [p.id, p.name]));
  await writeAudit(user, { action: "view", entityType: "AuditLog" });

  return (
    <AppShell user={user} wide>
      <PageTitle
        title="Audit trail"
        subtitle="Every view and change, hash-chained. Editing or deleting any row breaks the chain and is detected here."
        action={<Pill tone={chain.ok ? "ok" : "bad"}>{chain.ok ? `Chain verified · ${chain.count} entries` : `Chain broken at #${chain.seq}: ${chain.reason}`}</Pill>}
      />
      <form className="mb-4 flex gap-2">
        <select name="action" defaultValue={action ?? ""} className="field w-60" aria-label="Filter by action">
          <option value="">All actions</option>
          {["view", "login", "dose.given", "dose.held", "release", "grant", "revoke", "export", "document.upload", "exchange.link", "settings.familyPolicy"].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button className="btn btn-ghost">Filter</button>
      </form>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr><th className="p-2">#</th><th className="p-2">When</th><th className="p-2">Who</th><th className="p-2">Action</th><th className="p-2">Patient</th><th className="p-2">Detail</th><th className="p-2">Hash</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="p-2 font-mono text-xs">{r.seq}</td>
                  <td className="p-2 whitespace-nowrap">{fmtDateTime(r.at, tz)}</td>
                  <td className="p-2">{r.actorName} <span className="text-xs text-muted">{r.actorRole}</span></td>
                  <td className="p-2"><code>{r.action}</code> <span className="text-xs text-muted">{r.entityType}</span></td>
                  <td className="p-2">{r.patientId ? pname.get(r.patientId) : ""}</td>
                  <td className="p-2 max-w-xs truncate text-xs text-muted">{JSON.stringify(r.detail)}</td>
                  <td className="p-2 font-mono text-xs text-muted">{r.hash.slice(0, 10)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
