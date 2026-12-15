import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, regionOf } from "@/lib/session";
import { db } from "@/lib/db";
import { translator } from "@/i18n";
import { Logo } from "@/components/Logo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { signOut } from "@/app/actions/auth";
import { dayOfStay } from "@/components/format";

export default async function FamilyHome() {
  const user = await requireUser(["GUARDIAN", "PATIENT"]);
  if (user.role === "PATIENT") redirect("/me");
  const t = translator(user.locale);
  const region = regionOf(user);
  const links = await db.guardianLink.findMany({
    where: { userId: user.id },
    include: { patient: { include: { encounters: { where: { kind: "INPATIENT" }, orderBy: { admittedAt: "desc" }, take: 1, include: { bed: { include: { ward: true } } } } } } },
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-5">
      <header className="mb-5 flex items-center justify-between gap-3">
        <Logo size={34} />
        <form action={signOut}><button className="btn btn-ghost text-sm">{t("common.signOut")}</button></form>
      </header>
      <div className="mb-5"><LanguageSwitcher locales={Array.from(new Set([...region.locales, "en"]))} current={user.locale} back="/family" label={t("common.language")} /></div>
      <h1 className="mb-4 text-2xl font-bold">{t("family.yourPeople")}</h1>
      <ul className="space-y-3">
        {links.map((l) => {
          const e = l.patient.encounters[0];
          const active = e && e.status === "ACTIVE";
          return (
            <li key={l.id}>
              <Link href={e ? `/family/${e.id}` : "#"} className="card flex items-center gap-4 p-5 hover:border-teal-700" data-testid="family-patient">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-800 text-xl font-bold text-white" aria-hidden="true">
                  {l.patient.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </div>
                <div className="flex-1">
                  <div className="text-xl font-bold">{l.patient.name}</div>
                  <div className="text-muted">
                    {active ? `${t("family.inHospital")} · ${t("family.wardBed", { ward: e.bed?.ward.name ?? "", bed: e.bed?.label ?? "" })} · ${t("family.admittedDay", { day: dayOfStay(e.admittedAt) })}` : t("family.atHome")}
                  </div>
                </div>
                <span className="text-2xl text-teal-800 rtl:rotate-180" aria-hidden="true">›</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
