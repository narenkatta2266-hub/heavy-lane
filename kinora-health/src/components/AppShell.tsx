import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import type { SessionUser } from "@/lib/session";
import { signOut } from "@/app/actions/auth";
import { getRegion } from "@/regions";

const NAV: Record<string, { href: string; label: string }[]> = {
  NURSE: [{ href: "/ward", label: "Ward" }, { href: "/records", label: "Records" }],
  DOCTOR: [{ href: "/doctor", label: "My patients" }, { href: "/ward", label: "Ward board" }, { href: "/records", label: "Records" }],
  LAB: [{ href: "/lab", label: "Samples" }, { href: "/records", label: "Records" }],
  FRONT_DESK: [{ href: "/records", label: "Records & uploads" }],
  ADMIN: [
    { href: "/admin", label: "Dashboard" },
    { href: "/ward", label: "Ward board" },
    { href: "/admin/settings", label: "Family view & region" },
    { href: "/admin/audit", label: "Audit trail" },
    { href: "/admin/outbox", label: "Messages" },
    { href: "/admin/import", label: "Import" },
  ],
};

export function AppShell({ user, children, wide = false }: { user: SessionUser; children: ReactNode; wide?: boolean }) {
  const nav = NAV[user.role] ?? [];
  const region = getRegion(user.regionCode);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className={`mx-auto flex items-center gap-4 px-4 py-2 ${wide ? "max-w-7xl" : "max-w-6xl"}`}>
          <Link href="/" aria-label="Kinora home">
            <Logo size={30} />
          </Link>
          <nav className="flex flex-1 flex-wrap gap-1 text-sm" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2 font-semibold text-muted hover:bg-teal-50 hover:text-teal-800">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="hidden text-right text-xs leading-tight sm:block">
            <div className="font-semibold text-ink">{user.name}</div>
            <div className="text-muted">
              {user.title ?? user.role} · {user.tenantName} · {region.name}
            </div>
          </div>
          <form action={signOut}>
            <button className="btn btn-ghost text-sm">Sign out</button>
          </form>
        </div>
      </header>
      <main className={`mx-auto px-4 py-6 ${wide ? "max-w-7xl" : "max-w-6xl"}`}>{children}</main>
    </div>
  );
}
