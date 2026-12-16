import type { RegionPack } from "../types";

const pack: RegionPack = {
  code: "in",
  name: "India",
  locales: ["en", "gu", "hi"],
  timezone: "Asia/Kolkata",
  units: { glucose: "mg/dL", creatinine: "mg/dL", temperature: "F" },
  dateFormat: "en-IN",
  idTypes: [
    { code: "ABHA", label: "ABHA number (14 digits)", pattern: "^[0-9]{14}$", example: "91-1234-5678-9012" },
    { code: "ABHA_ADDRESS", label: "ABHA address", pattern: "^[A-Za-z0-9._]{3,32}@(abdm|sbx)$", example: "ramesh.patel@abdm" },
    { code: "PHONE", label: "Mobile number", pattern: "^(\\+91)?[6-9][0-9]{9}$", example: "9876543210" },
  ],
  consentPurposes: [
    { code: "treatment", label: "Treatment in this hospital", requiresExplicitConsent: false, defaultDays: null },
    { code: "care_updates", label: "Care updates to family (WhatsApp/SMS)", requiresExplicitConsent: true, defaultDays: 30 },
    { code: "insurance_claim", label: "Insurance / PM-JAY claim", requiresExplicitConsent: true, defaultDays: 90 },
    { code: "research", label: "Anonymised research", requiresExplicitConsent: true, defaultDays: 365 },
  ],
  retentionYears: 10,
  privacyLaw: {
    name: "Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025",
    url: "https://www.meity.gov.in/data-protection-framework",
    summary:
      "Purpose-specific consent (no blanket consent), notice in plain language, rights to access, correct and erase, breach reporting. Main duties apply from 13 May 2027.",
  },
  emergencyAccess:
    "DPDP Act s.7 allows processing without consent for medical emergencies. Every emergency access is flagged and shown to the patient.",
  exchange: { name: "Ayushman Bharat Digital Mission (ABDM)", adapter: "abdm", status: "sandbox-ready" },
  helpline: "1800-11-4477",
};

export default pack;
