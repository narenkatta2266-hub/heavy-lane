import { sha256Hex } from "./crypto";

/** Fields that are covered by an audit row's hash. Pure, so it can be unit-tested. */
export type AuditFields = {
  tenantId: string;
  seq: number;
  at: Date;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  patientId: string | null;
  detail: unknown;
  prevHash: string;
};

export const GENESIS_HASH = "0".repeat(64);

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

export function auditHash(f: AuditFields): string {
  return sha256Hex(
    canonical({
      tenantId: f.tenantId,
      seq: f.seq,
      at: f.at.toISOString(),
      actorId: f.actorId,
      actorName: f.actorName,
      actorRole: f.actorRole,
      action: f.action,
      entityType: f.entityType,
      entityId: f.entityId,
      patientId: f.patientId,
      detail: f.detail ?? {},
      prevHash: f.prevHash,
    }),
  );
}

export type ChainRow = AuditFields & { hash: string };

/** Returns the first broken sequence number, or null if the chain is intact. */
export function verifyChain(rows: ChainRow[]): { ok: true } | { ok: false; seq: number; reason: string } {
  let prev = GENESIS_HASH;
  let expectedSeq = 1;
  for (const r of rows) {
    if (r.seq !== expectedSeq) return { ok: false, seq: r.seq, reason: `missing row before #${r.seq}` };
    if (r.prevHash !== prev) return { ok: false, seq: r.seq, reason: "link to previous row broken" };
    if (auditHash(r) !== r.hash) return { ok: false, seq: r.seq, reason: "row contents changed after writing" };
    prev = r.hash;
    expectedSeq++;
  }
  return { ok: true };
}
