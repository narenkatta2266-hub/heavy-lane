import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { can } from "./policy";
import type { SessionUser } from "./session";
import { translate } from "@/i18n";

/** Loads an admission for a family member or the patient, enforcing link + consent. */
export async function encounterForFamily(user: SessionUser, encounterId: string) {
  const enc = await db.encounter.findUnique({
    where: { id: encounterId },
    include: { patient: { include: { consents: true, guardians: true } }, bed: { include: { ward: true } }, tenant: true },
  });
  if (!enc) notFound();
  const link = enc.patient.guardians.find((g) => g.userId === user.id) ?? null;
  const decision = can(user, "family.view", { tenantId: enc.tenantId, patientId: enc.patientId, guardianLink: link, consents: enc.patient.consents });
  return { enc, decision };
}

export function feedText(locale: string, msgKey: string, params: Record<string, string>) {
  const p = { ...params };
  if (p.sample) p.sample = translate(locale, `sample.${p.sample}`);
  return translate(locale, msgKey, p);
}

export const FEED_ICON: Record<string, string> = {
  admitted: "🏥",
  dose: "💊",
  vitals: "❤️",
  sample_collected: "🧪",
  result_released: "📄",
  round: "🩺",
  note: "💬",
  discharged: "🏠",
};

export const INTL_LOCALE: Record<string, string> = { en: "en-IN", gu: "gu-IN", hi: "hi-IN", ar: "ar", fr: "fr-FR", de: "de-DE", es: "es-ES" };
