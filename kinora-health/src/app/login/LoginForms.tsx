"use client";

import { useActionState, useState } from "react";
import { requestOtp, staffLogin, verifyOtp, type LoginState } from "@/app/actions/auth";

type T = Record<string, string>;

export function LoginForms({ t, demo }: { t: T; demo: boolean }) {
  const [tab, setTab] = useState<"family" | "staff">("family");
  const [otpState, sendOtp, sending] = useActionState<LoginState, FormData>(requestOtp, {});
  const [verifyState, verify, verifying] = useActionState<LoginState, FormData>(verifyOtp, {});
  const [staffState, staff, staffPending] = useActionState<LoginState, FormData>(staffLogin, {});
  const sentTo = verifyState.otpSentTo ?? otpState.otpSentTo;
  const tr = (k: string) => t[k] ?? k;

  return (
    <div className="card overflow-hidden">
      <div role="tablist" className="grid grid-cols-2 border-b border-line">
        {(["family", "staff"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`py-3 text-sm font-bold ${tab === k ? "bg-white text-teal-800 shadow-[inset_0_-3px_0_#0F5C5C]" : "bg-ivory text-muted"}`}
          >
            {k === "family" ? `👪 ${tr("login.family")}` : `🩺 ${tr("login.staff")}`}
          </button>
        ))}
      </div>

      <div className="p-5">
        {tab === "family" ? (
          !sentTo ? (
            <form action={sendOtp} className="space-y-3">
              <label className="label" htmlFor="phone">{tr("login.phone")}</label>
              <input id="phone" name="phone" inputMode="tel" autoComplete="tel" required className="field text-lg" placeholder="98765 00001" />
              {otpState.error && <p className="text-sm text-bad" role="alert">{tr(otpState.error)}</p>}
              <button className="btn btn-primary w-full text-lg" disabled={sending}>{tr("login.sendCode")}</button>
            </form>
          ) : (
            <form action={verify} className="space-y-3">
              <p className="text-sm text-muted">{tr("login.codeSent")} <strong className="text-ink">{sentTo}</strong></p>
              {(verifyState.demoCode ?? otpState.demoCode) && (
                <p className="rounded-lg bg-amber-100 p-2 text-sm font-semibold" data-testid="demo-code">
                  {tr("login.demoCode").replace("{code}", (verifyState.demoCode ?? otpState.demoCode)!)}
                </p>
              )}
              <input type="hidden" name="phone" value={sentTo} />
              <label className="label" htmlFor="code">{tr("login.code")}</label>
              <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className="field text-center text-2xl tracking-[0.5em]" />
              {verifyState.error && <p className="text-sm text-bad" role="alert">{tr(verifyState.error)}</p>}
              <button className="btn btn-primary w-full text-lg" disabled={verifying}>{tr("login.verify")}</button>
            </form>
          )
        ) : (
          <form action={staff} className="space-y-3">
            <div>
              <label className="label" htmlFor="login">{tr("login.staffCode")}</label>
              <input id="login" name="login" autoComplete="username" required className="field uppercase" placeholder="NR001" />
            </div>
            <div>
              <label className="label" htmlFor="password">{tr("login.password")}</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
            </div>
            {staffState.error && <p className="text-sm text-bad" role="alert">{staffState.error}</p>}
            <button className="btn btn-primary w-full" disabled={staffPending}>{tr("login.signIn")}</button>
            {demo && <p className="text-xs text-muted">Demo password for all staff: <code>kinora-demo</code></p>}
          </form>
        )}
      </div>
    </div>
  );
}
