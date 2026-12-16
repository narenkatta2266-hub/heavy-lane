"use client";

import { useActionState } from "react";
import { uploadDocument } from "@/app/actions/records";
import type { ActionResult } from "@/app/actions/ward";

export function UploadForm({ patientId }: { patientId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(uploadDocument, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="patientId" value={patientId} />
      <label className="sm:col-span-2">
        <span className="label">File (PDF, photo or text, up to 15 MB)</span>
        <input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp,text/plain" capture="environment" className="field" required />
      </label>
      <label>
        <span className="label">Type</span>
        <select name="kind" className="field" defaultValue="LAB_REPORT">
          <option value="LAB_REPORT">Lab report</option>
          <option value="IMAGING">X-ray / scan report</option>
          <option value="PRESCRIPTION">Prescription</option>
          <option value="DISCHARGE_SUMMARY">Discharge summary</option>
          <option value="INSURANCE">Insurance</option>
          <option value="OTHER">Other</option>
        </select>
      </label>
      <label>
        <span className="label">Report date</span>
        <input type="date" name="docDate" className="field" />
      </label>
      <label>
        <span className="label">Title</span>
        <input name="title" className="field" placeholder="e.g. Kidney function test" />
      </label>
      <label>
        <span className="label">From (hospital / lab)</span>
        <input name="facility" className="field" placeholder="e.g. City Pathology Lab" />
      </label>
      <label className="sm:col-span-2">
        <span className="label">Values from a photo or scan (optional — type them as on the report)</span>
        <textarea name="pastedText" rows={3} className="field font-mono text-sm" placeholder={"Haemoglobin 11.2 g/dL 13-17\nSerum Creatinine 1.6 mg/dL 0.7-1.3"} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn btn-primary" disabled={pending}>{pending ? "Uploading…" : "Upload"}</button>
        {state && <span className={`text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</span>}
      </div>
      <p className="text-xs text-muted sm:col-span-2">Values read from files are marked <strong>unverified</strong> and never used as trusted results until a doctor confirms them against the source file.</p>
    </form>
  );
}
