import { findAnalyte } from "./lab-catalog";

/**
 * Pulls lab values out of report text (from a text-layer PDF, an OCR pass, or text
 * a front-desk user pasted). Everything it returns is UNVERIFIED until a clinician
 * confirms it: report layouts vary too much to trust automatically.
 */
export type ParsedLab = {
  code: string;
  display: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
  line: string;
};

const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const UNIT = String.raw`([a-zA-Zµμ%/^0-9.\-]*(?:\/[a-zA-Zµμ0-9.^]+)?)`;
const RANGE = new RegExp(String.raw`${NUM}\s*(?:-|–|to)\s*${NUM}`);

export function parseLabText(text: string): ParsedLab[] {
  const out: ParsedLab[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, " ").replace(/\s{2,}/g, "  ").trim();
    if (!line) continue;
    // Name is everything before the first number; value is the first number.
    const m = line.match(new RegExp(String.raw`^([A-Za-z][A-Za-z0-9 .()+\-]*?)\s*[:\-]?\s+${NUM}\s*${UNIT}`));
    if (!m) continue;
    const analyte = findAnalyte(m[1]);
    if (!analyte) continue;
    const value = Number(m[2]);
    if (!Number.isFinite(value)) continue;
    let unit = (m[3] || "").replace("μ", "u").replace("µ", "u");
    if (!unit || /^\d/.test(unit)) unit = analyte.unit;
    const rest = line.slice((m.index ?? 0) + m[0].length);
    const r = rest.match(RANGE);
    const item: ParsedLab = {
      code: analyte.code,
      display: analyte.display,
      value,
      unit,
      refLow: r ? Number(r[1]) : analyte.refLow,
      refHigh: r ? Number(r[2]) : analyte.refHigh,
      line,
    };
    if (seen.has(item.code)) continue;
    seen.add(item.code);
    out.push(item);
  }
  return out;
}
