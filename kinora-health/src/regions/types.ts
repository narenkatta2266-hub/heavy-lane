/**
 * A Region Pack adapts Kinora to one country or region without changing the core.
 * See docs/region-pack-guide.md for how to add one.
 */
export type IdTypeSpec = {
  code: string; // e.g. "ABHA"
  label: string; // shown on forms
  pattern: string; // regex source the value must match (after removing spaces and dashes)
  example: string;
};

export type ConsentPurpose = {
  code: string; // treatment | care_updates | insurance_claim | research
  label: string;
  requiresExplicitConsent: boolean;
  defaultDays: number | null; // null = until revoked
};

export type RegionPack = {
  code: string;
  name: string;
  locales: string[]; // first one is the default
  timezone: string;
  units: { glucose: "mg/dL" | "mmol/L"; creatinine: "mg/dL" | "umol/L"; temperature: "C" | "F" };
  dateFormat: string; // Intl locale used for dates
  idTypes: IdTypeSpec[];
  consentPurposes: ConsentPurpose[];
  retentionYears: number;
  privacyLaw: { name: string; url: string; summary: string };
  emergencyAccess: string; // plain-language rule for break-glass access
  exchange: { name: string; adapter: string; status: "mock" | "sandbox-ready" | "stub" };
  helpline?: string;
};

export type ExchangeResult<T> = { ok: true; data: T; mock: boolean } | { ok: false; error: string; mock: boolean };

/** Every national health exchange adapter implements this. */
export interface NationalExchange {
  readonly name: string;
  verifyId(idType: string, value: string): Promise<ExchangeResult<{ name?: string; verified: boolean }>>;
  linkCareContext(input: {
    patientRef: string;
    encounterId: string;
    display: string;
  }): Promise<ExchangeResult<{ reference: string }>>;
  pushDocument(input: { patientRef: string; bundle: unknown }): Promise<ExchangeResult<{ receipt: string }>>;
  fetchRecords(input: { patientRef: string; consentId: string }): Promise<ExchangeResult<{ bundles: unknown[] }>>;
}
