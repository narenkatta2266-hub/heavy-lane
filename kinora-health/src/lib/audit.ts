import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { auditHash, GENESIS_HASH, verifyChain } from "./audit-chain";
import type { SessionUser } from "./session";

type Tx = Prisma.TransactionClient;

export type AuditInput = {
  action: string;
  entityType: string;
  entityId?: string | null;
  patientId?: string | null;
  detail?: Record<string, unknown>;
};

/**
 * Append one row to the tenant's hash chain. Runs inside the caller's transaction
 * when given one, and takes a per-tenant advisory lock so concurrent writers
 * cannot fork the chain.
 */
export async function writeAudit(
  actor: Pick<SessionUser, "id" | "name" | "role" | "tenantId"> | { id: null; name: string; role: string; tenantId: string },
  input: AuditInput,
  tx?: Tx,
) {
  const run = async (t: Tx) => {
    await t.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"audit:" + actor.tenantId}))`;
    const last = await t.auditEvent.findFirst({
      where: { tenantId: actor.tenantId },
      orderBy: { seq: "desc" },
      select: { seq: true, hash: true },
    });
    const fields = {
      tenantId: actor.tenantId,
      seq: (last?.seq ?? 0) + 1,
      at: new Date(),
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      patientId: input.patientId ?? null,
      detail: (input.detail ?? {}) as Prisma.InputJsonValue,
      prevHash: last?.hash ?? GENESIS_HASH,
    };
    const hash = auditHash(fields);
    await t.auditEvent.create({ data: { ...fields, hash } });
  };
  if (tx) return run(tx);
  return db.$transaction(run);
}

export async function verifyTenantChain(tenantId: string) {
  const rows = await db.auditEvent.findMany({ where: { tenantId }, orderBy: { seq: "asc" } });
  return { count: rows.length, ...verifyChain(rows) };
}

/** Record that someone opened a patient's record. Repeated opens within 10 minutes count once. */
export async function auditView(
  actor: Pick<SessionUser, "id" | "name" | "role" | "tenantId">,
  patientId: string,
  entityType: string,
  entityId: string | null,
  screen: string,
) {
  const recent = await db.auditEvent.findFirst({
    where: { tenantId: actor.tenantId, actorId: actor.id, patientId, action: "view", entityType, at: { gt: new Date(Date.now() - 10 * 60000) } },
    select: { id: true },
  });
  if (recent) return;
  await writeAudit(actor, { action: "view", entityType, entityId, patientId, detail: { screen } });
}
