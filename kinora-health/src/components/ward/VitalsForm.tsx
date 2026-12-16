"use client";

import { useActionState } from "react";
import { recordVitals, type ActionResult } from "@/app/actions/ward";

const FIELDS: [string, string, string, string][] = [
  ["systolic", "BP systolic", "mmHg", "120"],
  ["diastolic", "BP diastolic", "mmHg", "80"],
  ["heartRate", "Pulse", "/min", "80"],
  ["spo2", "SpO₂", "%", "97"],
  ["temperature", "Temp", "°F", "98.6"],
  ["respRate", "Resp. rate", "/min", "16"],
  ["glucose", "Sugar (bedside)", "mg/dL", "140"],
];

export function VitalsForm({ encounterId, tempUnit }: { encounterId: string; tempUnit: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(recordVitals, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="encounterId" value={encounterId} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map(([name, label, unit, ph]) => (
          <label key={name} className="block">
            <span className="label">{label} <span className="font-normal">({name === "temperature" ? `°${tempUnit}` : unit})</span></span>
            <input name={name} inputMode="decimal" className="field text-lg" placeholder={ph} />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>Save vitals</button>
        {state && <span className={`text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</span>}
      </div>
    </form>
  );
}
