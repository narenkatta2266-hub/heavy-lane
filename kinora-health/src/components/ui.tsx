import type { ReactNode } from "react";

type Tone = "ok" | "due" | "bad" | "neutral" | "info";

const toneClass: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok border-ok/30",
  due: "bg-due-bg text-due border-due/30",
  bad: "bg-bad-bg text-bad border-bad/30",
  neutral: "bg-white text-muted border-line",
  info: "bg-teal-50 text-teal-800 border-teal-100",
};

const toneIcon: Record<Tone, string> = { ok: "✓", due: "◷", bad: "!", neutral: "•", info: "i" };

export function Pill({ tone = "neutral", children, icon = true }: { tone?: Tone; children: ReactNode; icon?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${toneClass[tone]}`}>
      {icon && <span aria-hidden="true">{toneIcon[tone]}</span>}
      {children}
    </span>
  );
}

export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-bold text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = "neutral" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  const color = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : tone === "due" ? "text-due" : "text-teal-800";
  return (
    <div className="card p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-1 text-3xl font-bold ${color}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line bg-ivory p-4 text-sm text-muted">{children}</p>;
}

export function PageTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
