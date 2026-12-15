/** Analytes Kinora recognises, keyed by LOINC. Synonyms cover common Indian and international report wording. */
export type Analyte = {
  code: string;
  display: string;
  unit: string;
  refLow?: number;
  refHigh?: number;
  synonyms: string[];
  plain: string; // plain-language name for families
};

export const ANALYTES: Analyte[] = [
  { code: "718-7", display: "Haemoglobin", unit: "g/dL", refLow: 13, refHigh: 17, synonyms: ["hemoglobin", "haemoglobin", "hb", "hgb"], plain: "Blood haemoglobin" },
  { code: "6690-2", display: "White blood cells", unit: "10^3/uL", refLow: 4, refHigh: 11, synonyms: ["wbc", "total leucocyte count", "tlc", "total wbc count", "white blood cells", "leukocytes"], plain: "Infection-fighting cells" },
  { code: "777-3", display: "Platelets", unit: "10^3/uL", refLow: 150, refHigh: 410, synonyms: ["platelet count", "platelets", "plt"], plain: "Platelets (clotting cells)" },
  { code: "2345-7", display: "Glucose", unit: "mg/dL", refLow: 70, refHigh: 140, synonyms: ["glucose", "blood sugar", "random blood sugar", "rbs", "fbs", "fasting blood sugar", "glucose random"], plain: "Blood sugar" },
  { code: "4548-4", display: "HbA1c", unit: "%", refLow: 4, refHigh: 5.6, synonyms: ["hba1c", "glycated haemoglobin", "glycated hemoglobin", "a1c"], plain: "3-month sugar average" },
  { code: "2160-0", display: "Creatinine", unit: "mg/dL", refLow: 0.7, refHigh: 1.3, synonyms: ["creatinine", "serum creatinine", "s. creatinine", "creat"], plain: "Kidney function (creatinine)" },
  { code: "3094-0", display: "Urea nitrogen (BUN)", unit: "mg/dL", refLow: 7, refHigh: 20, synonyms: ["bun", "blood urea nitrogen", "urea nitrogen"], plain: "Kidney function (urea)" },
  { code: "2951-2", display: "Sodium", unit: "mmol/L", refLow: 135, refHigh: 145, synonyms: ["sodium", "na", "na+", "serum sodium"], plain: "Salt level (sodium)" },
  { code: "2823-3", display: "Potassium", unit: "mmol/L", refLow: 3.5, refHigh: 5.1, synonyms: ["potassium", "k", "k+", "serum potassium"], plain: "Potassium" },
  { code: "1988-5", display: "C-reactive protein", unit: "mg/L", refLow: 0, refHigh: 5, synonyms: ["crp", "c-reactive protein", "c reactive protein"], plain: "Inflammation marker (CRP)" },
  { code: "33959-8", display: "Procalcitonin", unit: "ng/mL", refLow: 0, refHigh: 0.5, synonyms: ["procalcitonin", "pct"], plain: "Infection marker (procalcitonin)" },
  { code: "1975-2", display: "Bilirubin, total", unit: "mg/dL", refLow: 0.1, refHigh: 1.2, synonyms: ["total bilirubin", "bilirubin total", "s. bilirubin", "bilirubin"], plain: "Liver (bilirubin)" },
  { code: "1742-6", display: "ALT (SGPT)", unit: "U/L", refLow: 7, refHigh: 56, synonyms: ["sgpt", "alt", "alanine aminotransferase", "alt (sgpt)"], plain: "Liver enzyme (ALT)" },
];

export const VITALS = {
  heartRate: { code: "8867-4", display: "Heart rate", unit: "/min", refLow: 60, refHigh: 100 },
  spo2: { code: "59408-5", display: "Oxygen saturation (SpO2)", unit: "%", refLow: 94, refHigh: 100 },
  temperature: { code: "8310-5", display: "Body temperature", unit: "F", refLow: 97, refHigh: 99.5 },
  respRate: { code: "9279-1", display: "Respiratory rate", unit: "/min", refLow: 12, refHigh: 20 },
  systolic: { code: "8480-6", display: "Systolic BP", unit: "mmHg", refLow: 90, refHigh: 140 },
  diastolic: { code: "8462-4", display: "Diastolic BP", unit: "mmHg", refLow: 60, refHigh: 90 },
  glucose: { code: "2345-7", display: "Bedside glucose", unit: "mg/dL", refLow: 70, refHigh: 180 },
} as const;

export const INTAKE_OUTPUT = {
  oralIntake: { code: "9000-2", display: "Oral fluid intake", unit: "mL" },
  ivIntake: { code: "8975-4", display: "IV fluid intake", unit: "mL" },
  urineOutput: { code: "9187-6", display: "Urine output", unit: "mL" },
  stool: { code: "11029-6", display: "Stool passed", unit: "times" },
} as const;

export function findAnalyte(name: string): Analyte | undefined {
  const n = name.toLowerCase().replace(/[^a-z0-9+ .()-]/g, " ").replace(/\s+/g, " ").trim();
  // Prefer the longest matching synonym, so "total bilirubin" beats "bilirubin".
  let best: { a: Analyte; len: number } | undefined;
  for (const a of ANALYTES) {
    for (const s of a.synonyms) {
      if (n === s || n.startsWith(`${s} `) || n.endsWith(` ${s}`) || n.includes(` ${s} `)) {
        if (!best || s.length > best.len) best = { a, len: s.length };
      }
    }
  }
  return best?.a;
}

export function analyteByCode(code: string) {
  return ANALYTES.find((a) => a.code === code);
}
