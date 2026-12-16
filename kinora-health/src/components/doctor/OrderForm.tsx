"use client";

import { useActionState } from "react";
import { addOrder } from "@/app/actions/doctor";
import type { ActionResult } from "@/app/actions/ward";

export function OrderForm({ encounterId }: { encounterId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addOrder, null);
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-6">
      <input type="hidden" name="encounterId" value={encounterId} />
      <input name="drug" className="field sm:col-span-2" placeholder="Drug, e.g. Tab. Paracetamol" aria-label="Drug" />
      <input name="dose" className="field" placeholder="Dose" aria-label="Dose" />
      <input name="route" className="field" placeholder="Route" aria-label="Route" list="routes" />
      <datalist id="routes"><option value="Oral" /><option value="IV" /><option value="Subcutaneous" /><option value="IM" /><option value="Inhaled" /></datalist>
      <input name="times" className="field sm:col-span-2" placeholder="Times: 08:00, 20:00" aria-label="Times" />
      <input name="instructions" className="field sm:col-span-4" placeholder="Instructions (optional), e.g. hold if pulse < 60" aria-label="Instructions" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="override" value="yes" className="min-h-0" /> Override allergy alert</label>
      <button className="btn btn-primary" disabled={pending}>Add order</button>
      {state && <p className={`sm:col-span-6 text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</p>}
    </form>
  );
}
