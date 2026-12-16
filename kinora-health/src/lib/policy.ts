/**
 * One place that decides who may do what. Pure function: every server action and
 * page calls it, and tests cover it (tests/policy.test.ts).
 */
export type PolicyUser = { id: string; role: string; tenantId: string; patientId?: string | null };

export type PolicyConsent = {
  purpose: string;
  granteeKind: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
};

export type PolicyContext = {
  tenantId?: string; // tenant that owns the resource
  patientId?: string;
  guardianLink?: { validUntil: Date | null } | null; // link between this user and the patient
  consents?: PolicyConsent[];
  now?: Date;
};

export type Action =
  | "patient.viewClinical" // full chart: notes, MAR, all labs
  | "patient.viewOwn" // patient portal
  | "family.view" // curated family feed
  | "mar.record"
  | "vitals.record"
  | "io.record"
  | "sample.collect"
  | "sample.result"
  | "result.release"
  | "order.create"
  | "note.create"
  | "familyCall.log"
  | "document.upload"
  | "observation.verify"
  | "discharge.finalise"
  | "admin.manage"
  | "audit.view"
  | "consent.manage";

const STAFF = new Set(["ADMIN", "DOCTOR", "NURSE", "LAB", "FRONT_DESK", "SUPER_ADMIN"]);

const ROLE_ACTIONS: Record<string, Action[]> = {
  DOCTOR: ["patient.viewClinical", "vitals.record", "sample.result", "result.release", "order.create", "note.create", "document.upload", "observation.verify", "discharge.finalise"],
  NURSE: ["patient.viewClinical", "mar.record", "vitals.record", "io.record", "sample.collect", "note.create", "familyCall.log", "document.upload"],
  LAB: ["patient.viewClinical", "sample.collect", "sample.result", "document.upload"],
  FRONT_DESK: ["document.upload"],
  ADMIN: ["patient.viewClinical", "document.upload", "admin.manage", "audit.view"],
  SUPER_ADMIN: ["admin.manage", "audit.view"],
};

export function activeConsent(consents: PolicyConsent[] | undefined, purpose: string, now: Date) {
  return (consents ?? []).some(
    (c) => c.purpose === purpose && !c.revokedAt && (!c.expiresAt || c.expiresAt > now),
  );
}

export type Decision = { allowed: true } | { allowed: false; reason: string };

export function can(user: PolicyUser, action: Action, ctx: PolicyContext = {}): Decision {
  const now = ctx.now ?? new Date();
  const deny = (reason: string): Decision => ({ allowed: false, reason });

  if (STAFF.has(user.role)) {
    if (ctx.tenantId && ctx.tenantId !== user.tenantId) return deny("Record belongs to another hospital");
    if (!(ROLE_ACTIONS[user.role] ?? []).includes(action)) return deny(`Role ${user.role} cannot ${action}`);
    return { allowed: true };
  }

  if (user.role === "PATIENT") {
    if (action === "patient.viewOwn" || action === "consent.manage" || action === "family.view") {
      return ctx.patientId && ctx.patientId === user.patientId ? { allowed: true } : deny("Not your record");
    }
    return deny("Patients cannot perform staff actions");
  }

  if (user.role === "GUARDIAN") {
    if (action !== "family.view") return deny("Family members can only read care updates");
    if (!ctx.guardianLink) return deny("You are not linked to this patient");
    if (ctx.guardianLink.validUntil && ctx.guardianLink.validUntil < now) return deny("Your family access has expired");
    if (!activeConsent(ctx.consents, "care_updates", now)) return deny("The patient has not given consent for family updates");
    return { allowed: true };
  }

  return deny("Unknown role");
}
