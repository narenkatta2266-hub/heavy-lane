import type { RegionPack } from "../types";

/**
 * Documented stub. Architecture is ready; the go-to-market decision for the EU
 * comes after the India pilot (see docs/research-and-business-plan.md).
 */
const pack: RegionPack = {
  code: "eu",
  name: "European Union (stub)",
  locales: ["en", "de", "es"],
  timezone: "Europe/Berlin",
  units: { glucose: "mmol/L", creatinine: "umol/L", temperature: "C" },
  dateFormat: "de-DE",
  idTypes: [
    { code: "NATIONAL_ID", label: "National health insurance number", pattern: "^[A-Z0-9]{6,20}$", example: "A123456789" },
  ],
  consentPurposes: [
    { code: "treatment", label: "Treatment in this hospital", requiresExplicitConsent: false, defaultDays: null },
    { code: "care_updates", label: "Care updates to family", requiresExplicitConsent: true, defaultDays: 30 },
    { code: "research", label: "Secondary use (EHDS)", requiresExplicitConsent: true, defaultDays: 365 },
  ],
  retentionYears: 10,
  privacyLaw: {
    name: "GDPR + European Health Data Space Regulation (EU) 2025/327",
    url: "https://health.ec.europa.eu/ehealth-digital-health-and-care/european-health-data-space-regulation-ehds_en",
    summary:
      "Health data is a special category under GDPR art. 9. EHDS gives patients free access to their records and requires cross-border Patient Summary exchange via MyHealth@EU from March 2029.",
  },
  emergencyAccess: "GDPR art. 9(2)(c) vital interests. Every emergency access is flagged and shown to the patient.",
  exchange: { name: "MyHealth@EU (Patient Summary)", adapter: "ips", status: "stub" },
};

export default pack;
