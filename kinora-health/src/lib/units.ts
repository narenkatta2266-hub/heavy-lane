/** Lab and vital unit conversion so each region sees its own units. */

type Conv = { from: string; to: string; f: (v: number) => number };

const GLUCOSE = 18.016; // mg/dL per mmol/L
const CREATININE = 88.42; // µmol/L per mg/dL

const conversions: Conv[] = [
  { from: "mg/dL", to: "mmol/L", f: (v) => v / GLUCOSE },
  { from: "mmol/L", to: "mg/dL", f: (v) => v * GLUCOSE },
  { from: "mg/dL", to: "umol/L", f: (v) => v * CREATININE },
  { from: "umol/L", to: "mg/dL", f: (v) => v / CREATININE },
  { from: "C", to: "F", f: (v) => (v * 9) / 5 + 32 },
  { from: "F", to: "C", f: (v) => ((v - 32) * 5) / 9 },
];

/** Which analytes each convertible unit pair applies to (by LOINC code). */
const APPLIES: Record<string, string[]> = {
  "mg/dL>mmol/L": ["2345-7", "2339-0", "1558-6"],
  "mmol/L>mg/dL": ["2345-7", "2339-0", "1558-6"],
  "mg/dL>umol/L": ["2160-0"],
  "umol/L>mg/dL": ["2160-0"],
  "C>F": ["8310-5"],
  "F>C": ["8310-5"],
};

export function normaliseUnit(u: string | null | undefined): string {
  if (!u) return "";
  return u.replace("µ", "u").replace("°", "").replace(/\s+/g, "").replace(/^deg/i, "").trim();
}

export function convert(code: string, value: number, fromUnit: string, toUnit: string): { value: number; unit: string } {
  const from = normaliseUnit(fromUnit);
  const to = normaliseUnit(toUnit);
  if (!from || !to || from === to) return { value, unit: fromUnit };
  const key = `${from}>${to}`;
  if (!APPLIES[key]?.includes(code)) return { value, unit: fromUnit };
  const c = conversions.find((x) => x.from === from && x.to === to)!;
  return { value: c.f(value), unit: toUnit };
}

/** Target unit for an analyte in a region, or null when no conversion applies. */
export function regionUnitFor(
  code: string,
  units: { glucose: string; creatinine: string; temperature: string },
): string | null {
  if (["2345-7", "2339-0", "1558-6"].includes(code)) return units.glucose;
  if (code === "2160-0") return units.creatinine;
  if (code === "8310-5") return units.temperature;
  return null;
}

export function displayValue(
  obs: { code: string; valueNum: number | null; valueText?: string | null; unit: string | null; refLow?: number | null; refHigh?: number | null },
  units: { glucose: string; creatinine: string; temperature: string },
) {
  if (obs.valueNum == null) return { value: obs.valueText ?? "", unit: obs.unit ?? "", refLow: null, refHigh: null };
  const target = regionUnitFor(obs.code, units);
  if (!target || !obs.unit) {
    return { value: round(obs.valueNum), unit: prettyUnit(obs.unit ?? ""), refLow: obs.refLow ?? null, refHigh: obs.refHigh ?? null };
  }
  const v = convert(obs.code, obs.valueNum, obs.unit, target);
  const lo = obs.refLow != null ? convert(obs.code, obs.refLow, obs.unit, target).value : null;
  const hi = obs.refHigh != null ? convert(obs.code, obs.refHigh, obs.unit, target).value : null;
  return { value: round(v.value), unit: prettyUnit(v.unit), refLow: lo != null ? round(lo) : null, refHigh: hi != null ? round(hi) : null };
}

/** "F" → "°F", "C" → "°C"; everything else unchanged. */
export function prettyUnit(u: string): string {
  return u === "F" || u === "C" ? `°${u}` : u;
}

export function round(v: number): number {
  if (Math.abs(v) >= 100) return Math.round(v);
  if (Math.abs(v) >= 10) return Math.round(v * 10) / 10;
  return Math.round(v * 100) / 100;
}

export function isAbnormal(v: number | null | undefined, lo?: number | null, hi?: number | null): boolean {
  if (v == null) return false;
  return (lo != null && v < lo) || (hi != null && v > hi);
}
