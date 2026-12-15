import "server-only";
import type { Prisma } from "@prisma/client";
import { readPolicy, toFamilyMessage, type CareEvent } from "./family-policy";
import { translate } from "@/i18n";
import { activeConsent } from "./policy";

type Tx = Prisma.TransactionClient;

/**
 * Publish a care event to the family feed (if the hospital's policy allows it) and
 * queue a WhatsApp/SMS/voice message for each linked guardian who consented.
 */
export async function publishToFamily(tx: Tx, encounterId: string, event: CareEvent) {
  const enc = await tx.encounter.findUnique({
    where: { id: encounterId },
    include: {
      tenant: true,
      patient: { include: { guardians: { include: { user: true } }, consents: true } },
    },
  });
  if (!enc) return null;
  const msg = toFamilyMessage(event, readPolicy(enc.tenant.familyPolicy));
  if (!msg) return null;

  const update = await tx.familyUpdate.create({
    data: { encounterId, kind: msg.kind, msgKey: msg.msgKey, params: msg.params },
  });

  const policy = readPolicy(enc.tenant.familyPolicy);
  const now = new Date();
  if (policy.sendMessages && activeConsent(enc.patient.consents, "care_updates", now)) {
    for (const g of enc.patient.guardians) {
      if (g.channel === "app" || !g.user.phone) continue;
      if (g.validUntil && g.validUntil < now) continue;
      const params = { ...msg.params };
      if (params.sample) params.sample = translate(g.user.locale, `sample.${params.sample}`);
      const body = `${enc.patient.name.split(" ")[0]}: ${translate(g.user.locale, msg.msgKey, params)}`;
      await tx.outboundMessage.create({
        data: { tenantId: enc.tenantId, channel: g.channel, to: g.user.phone, locale: g.user.locale, body },
      });
    }
  }
  return update;
}
