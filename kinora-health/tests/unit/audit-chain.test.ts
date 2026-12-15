import { describe, expect, it } from "vitest";
import { auditHash, GENESIS_HASH, verifyChain, type ChainRow } from "@/lib/audit-chain";

function chain(n: number): ChainRow[] {
  const rows: ChainRow[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const f = { tenantId: "t", seq: i, at: new Date(1_700_000_000_000 + i * 1000), actorId: "u", actorName: "Priya", actorRole: "NURSE", action: "view", entityType: "Patient", entityId: "p", patientId: "p", detail: { i, nested: { b: 2, a: 1 } }, prevHash: prev };
    const hash = auditHash(f);
    rows.push({ ...f, hash });
    prev = hash;
  }
  return rows;
}

describe("audit hash chain", () => {
  it("verifies an intact chain", () => {
    expect(verifyChain(chain(20))).toEqual({ ok: true });
  });
  it("detects an edited row", () => {
    const rows = chain(10);
    rows[4] = { ...rows[4], actorName: "Someone else" };
    expect(verifyChain(rows)).toMatchObject({ ok: false, seq: 5 });
  });
  it("detects a deleted row", () => {
    const rows = chain(10);
    rows.splice(3, 1);
    expect(verifyChain(rows)).toMatchObject({ ok: false, seq: 5 });
  });
  it("detects a recomputed hash that breaks the next link", () => {
    const rows = chain(6);
    const edited = { ...rows[2], action: "delete" };
    rows[2] = { ...edited, hash: auditHash(edited) };
    expect(verifyChain(rows)).toMatchObject({ ok: false, seq: 4 });
  });
  it("hash does not depend on JSON key order", () => {
    const base = chain(1)[0];
    expect(auditHash({ ...base, detail: { nested: { a: 1, b: 2 }, i: 1 } })).toBe(base.hash);
  });
});
