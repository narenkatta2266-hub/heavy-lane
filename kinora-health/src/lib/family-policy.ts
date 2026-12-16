/**
 * What families are allowed to see is set by the hospital, not by us.
 * Late and missed doses are NEVER sent to families: they go to the internal
 * ward dashboard only (see docs: red-team #3).
 */
export type FamilyPolicy = {
  showDoseGiven: boolean;
  showMedicineNames: boolean;
  showVitalsChecked: boolean;
  showSampleCollected: boolean;
  showDoctorRounds: boolean;
  resultsNeedDoctorRelease: boolean;
  sendMessages: boolean; // push to WhatsApp / SMS / voice outbox
};

export const DEFAULT_FAMILY_POLICY: FamilyPolicy = {
  showDoseGiven: true,
  showMedicineNames: true,
  showVitalsChecked: true,
  showSampleCollected: true,
  showDoctorRounds: true,
  resultsNeedDoctorRelease: true,
  sendMessages: true,
};

export function readPolicy(raw: unknown): FamilyPolicy {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<FamilyPolicy>;
  const p = { ...DEFAULT_FAMILY_POLICY };
  for (const k of Object.keys(p) as (keyof FamilyPolicy)[]) {
    if (typeof r[k] === "boolean") p[k] = r[k] as boolean;
  }
  return p;
}

export type CareEvent =
  | { kind: "admitted"; ward: string; bed: string }
  | { kind: "dose"; status: "GIVEN" | "HELD" | "REFUSED"; drug: string; nurse: string }
  | { kind: "vitals"; nurse: string }
  | { kind: "sample_collected"; sample: string; test: string }
  | { kind: "result_released"; test: string; doctor: string; message?: string }
  | { kind: "round"; doctor: string; familyText?: string | null }
  | { kind: "note"; author: string; familyText?: string | null }
  | { kind: "discharged" };

export type FamilyMessage = { kind: string; msgKey: string; params: Record<string, string> };

/** Turn a care event into a family-safe message, or null if the policy hides it. */
export function toFamilyMessage(e: CareEvent, p: FamilyPolicy): FamilyMessage | null {
  switch (e.kind) {
    case "admitted":
      return { kind: e.kind, msgKey: "feed.admitted", params: { ward: e.ward, bed: e.bed } };
    case "dose":
      if (!p.showDoseGiven || e.status !== "GIVEN") return null; // held/refused are explained by the doctor, not a feed
      return p.showMedicineNames
        ? { kind: e.kind, msgKey: "feed.doseGivenNamed", params: { drug: e.drug, nurse: e.nurse } }
        : { kind: e.kind, msgKey: "feed.doseGiven", params: { nurse: e.nurse } };
    case "vitals":
      return p.showVitalsChecked ? { kind: e.kind, msgKey: "feed.vitals", params: { nurse: e.nurse } } : null;
    case "sample_collected":
      return p.showSampleCollected
        ? { kind: e.kind, msgKey: "feed.sampleCollected", params: { sample: e.sample, test: e.test } }
        : null;
    case "result_released":
      return {
        kind: e.kind,
        msgKey: e.message ? "feed.resultReleasedMsg" : "feed.resultReleased",
        params: { test: e.test, doctor: e.doctor, message: e.message ?? "" },
      };
    case "round":
      if (!p.showDoctorRounds) return null;
      return e.familyText
        ? { kind: e.kind, msgKey: "feed.roundMsg", params: { doctor: e.doctor, message: e.familyText } }
        : { kind: e.kind, msgKey: "feed.round", params: { doctor: e.doctor } };
    case "note":
      return e.familyText ? { kind: e.kind, msgKey: "feed.note", params: { author: e.author, message: e.familyText } } : null;
    case "discharged":
      return { kind: e.kind, msgKey: "feed.discharged", params: {} };
  }
}
