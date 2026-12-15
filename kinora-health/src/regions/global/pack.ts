import type { RegionPack } from "../types";

const pack: RegionPack = {
  code: "global",
  name: "Global default",
  locales: ["en", "ar", "fr"],
  timezone: "UTC",
  units: { glucose: "mg/dL", creatinine: "mg/dL", temperature: "C" },
  dateFormat: "en-GB",
  idTypes: [
    { code: "PHONE", label: "Mobile number", pattern: "^\\+?[0-9]{8,15}$", example: "+971501234567" },
    { code: "PASSPORT", label: "Passport number", pattern: "^[A-Z0-9]{6,12}$", example: "N1234567" },
  ],
  consentPurposes: [
    { code: "treatment", label: "Treatment in this hospital", requiresExplicitConsent: false, defaultDays: null },
    { code: "care_updates", label: "Care updates to family", requiresExplicitConsent: true, defaultDays: 30 },
    { code: "insurance_claim", label: "Insurance claim", requiresExplicitConsent: true, defaultDays: 90 },
    { code: "research", label: "Anonymised research", requiresExplicitConsent: true, defaultDays: 365 },
  ],
  retentionYears: 10,
  privacyLaw: {
    name: "Strictest-default profile (GDPR-level)",
    url: "https://gdpr-info.eu/",
    summary:
      "Consent per purpose, right to access, correct and erase, breach notice, data kept in the chosen region.",
  },
  emergencyAccess:
    "Clinicians may open a record without consent in an emergency. Every such access is flagged and shown to the patient.",
  exchange: { name: "International Patient Summary (IPS) export", adapter: "ips", status: "mock" },
};

export default pack;
