import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Card, PageTitle } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import { lookupHash } from "@/lib/crypto";
import { ageYears } from "@/components/format";

export const metadata = { title: "Records" };

export default async function RecordsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser(["FRONT_DESK", "NURSE", "DOCTOR", "LAB", "ADMIN"]);
  const { q } = await searchParams;
  const term = q?.trim() ?? "";
  const results = term
    ? await db.patient.findMany({
        where: {
          tenantId: user.tenantId,
          OR: [
            { name: { contains: term, mode: "insensitive" } },
            { cardNumber: term.toUpperCase() },
            { phone: term.replace(/[\s-]/g, "") },
            { idValueHash: lookupHash(term) },
          ],
        },
        include: { _count: { select: { documents: true } } },
        take: 20,
      })
    : [];
  return (
    <AppShell user={user}>
      <PageTitle title="Records & uploads" subtitle="Find a patient by Kinora card, national health ID (e.g. ABHA), phone or name — then scan or upload their old reports." />
      <form className="mb-5 flex gap-2" role="search">
        <input name="q" defaultValue={term} className="field text-lg" placeholder="KN-7Q4M-2HXA · 91-4567-8912-3456 · 9876500000 · Ramanlal" aria-label="Search" autoFocus />
        <button className="btn btn-primary">Find</button>
      </form>
      {term && (
        <Card title={`${results.length} match${results.length === 1 ? "" : "es"}`}>
          <ul className="divide-y divide-line">
            {results.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <Link href={`/records/${p.id}`} className="text-lg font-bold text-teal-800 hover:underline">{p.name}</Link>
                  <div className="text-sm text-muted">{p.cardNumber} · {ageYears(p.birthDate)} {p.sex} · {p._count.documents} documents</div>
                </div>
                <Link href={`/records/${p.id}`} className="btn btn-ghost text-sm">Open</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
