import { inflateSync } from "node:zlib";

/**
 * Best-effort text from a PDF's text layer (no OCR). Handles plain and
 * Flate-compressed content streams and the common Tj / TJ operators. Scanned
 * images return "" — the front desk then types or pastes values, which stay
 * unverified until a doctor confirms them.
 */
export function extractPdfText(buf: Buffer): string {
  const src = buf.toString("latin1");
  const lines: string[] = [];
  const streamRe = /<<([^]*?)>>\s*stream\r?\n([^]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(src))) {
    const dict = m[1];
    let body = Buffer.from(m[2], "latin1");
    if (/\/FlateDecode/.test(dict)) {
      try {
        body = inflateSync(body);
      } catch {
        continue;
      }
    } else if (/\/Filter/.test(dict)) continue;
    const text = body.toString("latin1");
    for (const block of text.split(/\bET\b/)) {
      const parts: string[] = [];
      const opRe = /\((?:\\.|[^\\)])*\)\s*Tj|\[(?:[^\]]*)\]\s*TJ/g;
      let o: RegExpExecArray | null;
      while ((o = opRe.exec(block))) {
        const strs = o[0].match(/\((?:\\.|[^\\)])*\)/g) ?? [];
        parts.push(strs.map((s) => s.slice(1, -1).replace(/\\([()\\])/g, "$1")).join(""));
      }
      if (parts.length) lines.push(parts.join(" ").trim());
    }
  }
  return lines.filter(Boolean).join("\n");
}
