"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
import { useRouter } from "next/navigation";
import { recordDose } from "@/app/actions/ward";

export type DoseView = {
  key: string;
  orderId: string;
  drug: string;
  dose: string;
  route: string;
  instructions?: string | null;
  scheduledAt: string;
  time: string;
  state: "upcoming" | "due" | "late" | "missed" | "given" | "held" | "refused";
  by?: string;
  actedTime?: string;
  reason?: string | null;
  minutesLate?: number;
};

type Queued = { encounterId: string; orderId: string; scheduledAt: string; status: "GIVEN" | "HELD" | "REFUSED"; reason?: string; clientId: string; actedAt: string };

const QUEUE_KEY = "kinora-mar-queue";
const readQueue = (): Queued[] => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const writeQueue = (q: Queued[]) => localStorage.setItem(QUEUE_KEY, JSON.stringify(q));

const HOLD_REASONS = ["BP / pulse below the limit on the order", "Patient fasting (NPO)", "Medicine not available from pharmacy", "Doctor asked to hold", "Patient off the ward (scan / procedure)"];

const STATE_UI: Record<DoseView["state"], { label: string; cls: string; icon: string }> = {
  upcoming: { label: "Upcoming", cls: "border-line bg-white text-muted", icon: "○" },
  due: { label: "Due now", cls: "border-due/40 bg-due-bg text-due", icon: "◷" },
  late: { label: "Late", cls: "border-bad/40 bg-bad-bg text-bad", icon: "!" },
  missed: { label: "Missed", cls: "border-bad/40 bg-bad-bg text-bad", icon: "!" },
  given: { label: "Given", cls: "border-ok/40 bg-ok-bg text-ok", icon: "✓" },
  held: { label: "Held", cls: "border-line bg-ivory text-ink", icon: "‖" },
  refused: { label: "Refused", cls: "border-line bg-ivory text-ink", icon: "✕" },
};

export function DoseList({ encounterId, doses }: { encounterId: string; doses: DoseView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, { state: DoseView["state"]; queued?: boolean }>>({});
  const [error, setError] = useState<string | null>(null);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [queued, setQueued] = useState(0);

  const flush = useCallback(async () => {
    const q = readQueue();
    if (!q.length || !navigator.onLine) {
      setQueued(q.length);
      return;
    }
    const left: Queued[] = [];
    for (const item of q) {
      const res = await recordDose(item).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok && res.error === "network") left.push(item);
    }
    writeQueue(left);
    setQueued(left.length);
    if (left.length < q.length) router.refresh();
  }, [router]);

  useEffect(() => {
    const t = setTimeout(flush, 0);
    window.addEventListener("online", flush);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", flush);
    };
  }, [flush]);

  function act(d: DoseView, status: "GIVEN" | "HELD" | "REFUSED", reason?: string) {
    setError(null);
    const item: Queued = { encounterId, orderId: d.orderId, scheduledAt: d.scheduledAt, status, reason, clientId: crypto.randomUUID(), actedAt: new Date().toISOString() };
    const newState = status === "GIVEN" ? "given" : status === "HELD" ? "held" : "refused";
    setOpen(null);
    if (!navigator.onLine) {
      writeQueue([...readQueue(), item]);
      setQueued(readQueue().length);
      setLocal((l) => ({ ...l, [d.key]: { state: newState, queued: true } }));
      return;
    }
    setLocal((l) => ({ ...l, [d.key]: { state: newState } }));
    start(async () => {
      const res = await recordDose({ ...item, actedAt: undefined }).catch(() => null);
      if (!res) {
        writeQueue([...readQueue(), item]);
        setQueued(readQueue().length);
        setLocal((l) => ({ ...l, [d.key]: { state: newState, queued: true } }));
        return;
      }
      if (!res.ok) {
        setError(res.error);
        setLocal((l) => {
          const rest = { ...l };
          delete rest[d.key];
          return rest;
        });
      }
      router.refresh();
    });
  }

  return (
    <div>
      {(!online || queued > 0) && (
        <div className="mb-3 rounded-xl border border-due/40 bg-due-bg p-3 text-sm font-semibold text-due" role="status">
          {online ? `Syncing ${queued} saved entr${queued === 1 ? "y" : "ies"}…` : `Offline — entries are saved on this device and will sync automatically. (${queued} waiting)`}
        </div>
      )}
      {error && <p className="mb-3 rounded-xl bg-bad-bg p-3 text-sm font-semibold text-bad" role="alert">{error}</p>}
      <ol className="space-y-2">
        {doses.map((d) => {
          const st = local[d.key]?.state ?? d.state;
          const ui = STATE_UI[st];
          const actionable = ["due", "late", "missed", "upcoming"].includes(st) && !local[d.key];
          return (
            <li key={d.key} className={`rounded-xl border p-3 ${ui.cls}`} data-testid="dose-row" data-state={st}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-14 font-mono text-lg font-bold text-ink">{d.time}</div>
                <div className="min-w-0 flex-1 text-ink">
                  <div className="font-bold">{d.drug} <span className="font-normal">{d.dose} · {d.route}</span></div>
                  {d.instructions && <div className="text-xs text-muted">{d.instructions}</div>}
                  {(d.by || local[d.key]) && (
                    <div className="text-xs text-muted">
                      {local[d.key]?.queued ? "Saved offline — will sync" : d.by ? `${ui.label} by ${d.by} at ${d.actedTime}` : "Saving…"}
                      {d.reason ? ` · ${d.reason}` : ""}
                    </div>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-bold">
                  <span aria-hidden="true">{ui.icon}</span>
                  {ui.label}
                  {(st === "late" || st === "missed") && d.minutesLate ? ` (${d.minutesLate} min)` : ""}
                </span>
                {actionable && (
                  <div className="flex gap-2">
                    <button className="btn btn-primary min-w-24" disabled={pending || st === "upcoming"} onClick={() => act(d, "GIVEN")} aria-label={`Mark ${d.drug} given`}>
                      ✓ Given
                    </button>
                    <button className="btn btn-ghost" disabled={pending} onClick={() => setOpen(open === d.key ? null : d.key)} aria-expanded={open === d.key}>
                      More
                    </button>
                  </div>
                )}
              </div>
              {open === d.key && (
                <div className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
                  <div className="sm:col-span-2 text-sm font-semibold text-ink">Not given — choose a reason:</div>
                  {HOLD_REASONS.map((r) => (
                    <button key={r} className="btn btn-ghost justify-start text-left text-sm" onClick={() => act(d, "HELD", r)}>‖ Held: {r}</button>
                  ))}
                  <button className="btn btn-ghost justify-start text-left text-sm" onClick={() => act(d, "REFUSED", "Patient refused")}>✕ Patient refused</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
