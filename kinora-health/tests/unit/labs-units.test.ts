import { describe, expect, it } from "vitest";
import { parseLabText } from "@/lib/lab-parser";
import { convert, displayValue, isAbnormal } from "@/lib/units";

describe("lab parser", () => {
  it("reads common Indian report wording with ranges", () => {
    const r = parseLabText(`City Pathology Lab
Test                 Result    Unit     Reference
HbA1c                7.2       %        4.0-5.6
Serum Creatinine     1.5       mg/dL    0.7-1.3
Haemoglobin          11.6      g/dL     13.0-17.0
Total Leucocyte Count 12.4 10^3/uL 4-11
S. Bilirubin Total : 0.9 mg/dL 0.1 - 1.2`);
    expect(r.map((x) => [x.code, x.value, x.refLow, x.refHigh])).toEqual([
      ["4548-4", 7.2, 4, 5.6],
      ["2160-0", 1.5, 0.7, 1.3],
      ["718-7", 11.6, 13, 17],
      ["6690-2", 12.4, 4, 11],
      ["1975-2", 0.9, 0.1, 1.2],
    ]);
  });
  it("ignores lines that are not known tests", () => {
    expect(parseLabText("Patient: Ramanlal Patel 78\nDate 20 Nov 2025\nVitamin Q 12 mg")).toEqual([]);
  });
  it("prefers the most specific name", () => {
    expect(parseLabText("Total Bilirubin 1.1 mg/dL")[0].code).toBe("1975-2");
  });
});

describe("units", () => {
  it("converts glucose mg/dL ↔ mmol/L", () => {
    expect(convert("2345-7", 180, "mg/dL", "mmol/L").value).toBeCloseTo(9.99, 1);
    expect(convert("2345-7", 5.5, "mmol/L", "mg/dL").value).toBeCloseTo(99.1, 0);
  });
  it("converts creatinine mg/dL → µmol/L", () => {
    expect(convert("2160-0", 1.4, "mg/dL", "umol/L").value).toBeCloseTo(123.8, 0);
  });
  it("does not convert unrelated analytes", () => {
    expect(convert("2951-2", 136, "mmol/L", "mg/dL")).toEqual({ value: 136, unit: "mmol/L" });
  });
  it("shows each region its own units, ranges included", () => {
    const eu = { glucose: "mmol/L", creatinine: "umol/L", temperature: "C" };
    const d = displayValue({ code: "8310-5", valueNum: 101.3, unit: "F", refLow: 97, refHigh: 99.5 }, eu);
    expect(d).toMatchObject({ value: 38.5, unit: "°C" });
  });
  it("flags abnormal values", () => {
    expect(isAbnormal(1.5, 0.7, 1.3)).toBe(true);
    expect(isAbnormal(1.0, 0.7, 1.3)).toBe(false);
  });
});
