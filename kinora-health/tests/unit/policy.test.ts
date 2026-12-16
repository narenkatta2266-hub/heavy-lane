import { describe, expect, it } from "vitest";
import { can } from "@/lib/policy";

const now = new Date("2026-12-15T10:00:00Z");
const nurse = { id: "n", role: "NURSE", tenantId: "t1" };
const guardian = { id: "g", role: "GUARDIAN", tenantId: "t1" };
const patient = { id: "p", role: "PATIENT", tenantId: "t1", patientId: "pat1" };
const consent = (o: Partial<{ purpose: string; expiresAt: Date | null; revokedAt: Date | null }> = {}) => ({
  purpose: "care_updates", granteeKind: "guardian", expiresAt: new Date("2027-01-01"), revokedAt: null, ...o,
});

describe("policy", () => {
  it("lets staff act only inside their own hospital", () => {
    expect(can(nurse, "mar.record", { tenantId: "t1" }).allowed).toBe(true);
    expect(can(nurse, "mar.record", { tenantId: "t2" }).allowed).toBe(false);
  });

  it("keeps roles to their own actions", () => {
    expect(can(nurse, "result.release", { tenantId: "t1" }).allowed).toBe(false);
    expect(can(nurse, "order.create", { tenantId: "t1" }).allowed).toBe(false);
    expect(can({ ...nurse, role: "DOCTOR" }, "result.release", { tenantId: "t1" }).allowed).toBe(true);
    expect(can({ ...nurse, role: "FRONT_DESK" }, "patient.viewClinical", { tenantId: "t1" }).allowed).toBe(false);
  });

  it("family can only read the curated feed, never the clinical chart", () => {
    const ctx = { guardianLink: { validUntil: null }, consents: [consent()], now };
    expect(can(guardian, "family.view", ctx).allowed).toBe(true);
    expect(can(guardian, "patient.viewClinical", ctx).allowed).toBe(false);
    expect(can(guardian, "mar.record", ctx).allowed).toBe(false);
  });

  it("family access needs a link and live care-updates consent", () => {
    expect(can(guardian, "family.view", { guardianLink: null, consents: [consent()], now }).allowed).toBe(false);
    expect(can(guardian, "family.view", { guardianLink: { validUntil: null }, consents: [], now }).allowed).toBe(false);
    expect(can(guardian, "family.view", { guardianLink: { validUntil: null }, consents: [consent({ expiresAt: new Date("2026-12-01") })], now }).allowed).toBe(false);
    expect(can(guardian, "family.view", { guardianLink: { validUntil: null }, consents: [consent({ revokedAt: new Date("2026-12-10") })], now }).allowed).toBe(false);
    expect(can(guardian, "family.view", { guardianLink: { validUntil: null }, consents: [consent({ purpose: "insurance_claim" })], now }).allowed).toBe(false);
    expect(can(guardian, "family.view", { guardianLink: { validUntil: new Date("2026-12-14") }, consents: [consent()], now }).allowed).toBe(false);
  });

  it("patients see only their own record", () => {
    expect(can(patient, "patient.viewOwn", { patientId: "pat1" }).allowed).toBe(true);
    expect(can(patient, "patient.viewOwn", { patientId: "pat2" }).allowed).toBe(false);
    expect(can(patient, "mar.record", { patientId: "pat1" }).allowed).toBe(false);
  });
});
