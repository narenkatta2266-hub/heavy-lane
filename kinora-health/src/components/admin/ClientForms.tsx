"use client";

import { useActionState } from "react";
import { importPatients, linkToExchange } from "@/app/actions/admin";
import type { ActionResult } from "@/app/actions/ward";

export function LinkExchangeButton({ label }: { label: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(linkToExchange, null);
  return (
    <form action={action} className="space-y-2">
      <button className="btn btn-primary" disabled={pending}>{pending ? "Linking…" : label}</button>
      {state && <p className={`text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</p>}
    </form>
  );
}

export function ImportForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(importPatients, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">CSV file</span>
        <input type="file" name="file" accept=".csv,text/csv" className="field" />
      </label>
      <label className="block">
        <span className="label">…or paste rows</span>
        <textarea name="csv" rows={5} className="field font-mono text-xs" placeholder={"name,sex,birthDate,phone,idType,idValue\nMeena Shah,F,1961-02-11,9876500111,ABHA,12-3456-7890-1234"} />
      </label>
      <button className="btn btn-primary" disabled={pending}>Import</button>
      {state && <pre className={`whitespace-pre-wrap text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</pre>}
    </form>
  );
}
