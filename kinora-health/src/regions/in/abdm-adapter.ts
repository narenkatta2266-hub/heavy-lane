import { createHash } from "node:crypto";
import type { ExchangeResult, NationalExchange } from "../types";

/**
 * ABDM adapter.
 *
 * In the pilot this runs in MOCK mode: it validates inputs and returns realistic
 * responses without calling the network. When the hospital receives NHA sandbox
 * credentials, set ABDM_BASE_URL, ABDM_CLIENT_ID and ABDM_CLIENT_SECRET and
 * implement the marked calls against the ABDM HIP/HIU APIs (gateway session token,
 * ABHA verification, care-context linking, consent-based data push as FHIR bundles).
 * See docs/abdm-integration.md.
 */
export class AbdmMockExchange implements NationalExchange {
  readonly name = "ABDM";
  private readonly live = Boolean(process.env.ABDM_BASE_URL && process.env.ABDM_CLIENT_ID);

  private ref(...parts: string[]) {
    return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
  }

  async verifyId(idType: string, value: string): Promise<ExchangeResult<{ name?: string; verified: boolean }>> {
    if (this.live) return { ok: false, error: "Live ABDM calls are not enabled in the pilot build", mock: false };
    const cleaned = value.replace(/[\s-]/g, "");
    if (idType === "ABHA" && !/^[0-9]{14}$/.test(cleaned)) {
      return { ok: false, error: "ABHA number must have 14 digits", mock: true };
    }
    return { ok: true, data: { verified: true }, mock: true };
  }

  async linkCareContext(input: { patientRef: string; encounterId: string; display: string }) {
    if (this.live) return { ok: false as const, error: "Live ABDM calls are not enabled in the pilot build", mock: false };
    return {
      ok: true as const,
      data: { reference: `abdm-cc-${this.ref(input.patientRef, input.encounterId)}` },
      mock: true,
    };
  }

  async pushDocument(input: { patientRef: string; bundle: unknown }) {
    if (this.live) return { ok: false as const, error: "Live ABDM calls are not enabled in the pilot build", mock: false };
    const size = JSON.stringify(input.bundle).length;
    return { ok: true as const, data: { receipt: `abdm-push-${this.ref(input.patientRef, String(size))}` }, mock: true };
  }

  async fetchRecords(_input: { patientRef: string; consentId: string }) {
    if (this.live) return { ok: false as const, error: "Live ABDM calls are not enabled in the pilot build", mock: false };
    return { ok: true as const, data: { bundles: [] }, mock: true };
  }
}
