import { createHash } from "node:crypto";
import type { NationalExchange } from "../types";

/**
 * Fallback exchange for regions without a national network connection yet:
 * records leave as International Patient Summary (IPS) FHIR documents that the
 * patient can download or hand to another provider.
 */
export class IpsExportExchange implements NationalExchange {
  readonly name = "IPS export";

  async verifyId() {
    return { ok: true as const, data: { verified: false }, mock: true };
  }

  async linkCareContext(input: { patientRef: string; encounterId: string; display: string }) {
    return { ok: true as const, data: { reference: `local-${input.encounterId}` }, mock: true };
  }

  async pushDocument(input: { patientRef: string; bundle: unknown }) {
    const digest = createHash("sha256").update(JSON.stringify(input.bundle)).digest("hex").slice(0, 16);
    return { ok: true as const, data: { receipt: `ips-${digest}` }, mock: true };
  }

  async fetchRecords() {
    return { ok: true as const, data: { bundles: [] }, mock: true };
  }
}
