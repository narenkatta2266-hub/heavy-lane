import { describe, expect, it } from "vitest";
import { DEFAULT_FAMILY_POLICY, readPolicy, toFamilyMessage } from "@/lib/family-policy";
import { buildIps } from "@/lib/ips";
import { REGION_PACKS, validateNationalId } from "@/regions";
import { MESSAGES, translate } from "@/i18n";

describe("family policy", () => {
  it("never tells families about held or refused doses", () => {
    expect(toFamilyMessage({ kind: "dose", status: "HELD", drug: "X", nurse: "P" }, DEFAULT_FAMILY_POLICY)).toBeNull();
    expect(toFamilyMessage({ kind: "dose", status: "REFUSED", drug: "X", nurse: "P" }, DEFAULT_FAMILY_POLICY)).toBeNull();
  });
  it("hides medicine names when the hospital says so", () => {
    const m = toFamilyMessage({ kind: "dose", status: "GIVEN", drug: "Meropenem", nurse: "Priya" }, { ...DEFAULT_FAMILY_POLICY, showMedicineNames: false });
    expect(m?.msgKey).toBe("feed.doseGiven");
    expect(JSON.stringify(m)).not.toContain("Meropenem");
  });
  it("staff-only notes never reach families", () => {
    expect(toFamilyMessage({ kind: "note", author: "Priya", familyText: null }, DEFAULT_FAMILY_POLICY)).toBeNull();
  });
  it("ignores junk in stored settings", () => {
    expect(readPolicy({ showDoseGiven: "yes", sendMessages: false })).toEqual({ ...DEFAULT_FAMILY_POLICY, sendMessages: false });
  });
});

describe("translations", () => {
  it("every language has every key", () => {
    const keys = Object.keys(MESSAGES.en).sort();
    for (const [loc, m] of Object.entries(MESSAGES)) expect(Object.keys(m).sort(), loc).toEqual(keys);
  });
  it("every language keeps the placeholders", () => {
    for (const [loc, m] of Object.entries(MESSAGES)) {
      for (const [k, v] of Object.entries(MESSAGES.en)) {
        const want = (v.match(/\{\w+\}/g) ?? []).sort();
        expect((m[k].match(/\{\w+\}/g) ?? []).sort(), `${loc}:${k}`).toEqual(want);
      }
    }
  });
  it("fills parameters", () => {
    expect(translate("gu", "feed.doseGivenNamed", { drug: "Inj. X", nurse: "Priya" })).toBe("દવા આપી: Inj. X. (નર્સ Priya)");
  });
});

describe("region packs", () => {
  it("each pack is complete", () => {
    for (const p of Object.values(REGION_PACKS)) {
      expect(p.locales.length).toBeGreaterThan(0);
      expect(p.idTypes.length).toBeGreaterThan(0);
      expect(p.consentPurposes.some((c) => c.code === "care_updates")).toBe(true);
      expect(() => new Intl.DateTimeFormat("en", { timeZone: p.timezone })).not.toThrow();
      for (const t of p.idTypes) expect(new RegExp(t.pattern).test(t.example.replace(/[\s-]/g, "")), `${p.code}:${t.code}`).toBe(true);
    }
  });
  it("validates an ABHA number", () => {
    expect(validateNationalId(REGION_PACKS.in, "ABHA", "91-4567-8912-3456")).toBeNull();
    expect(validateNationalId(REGION_PACKS.in, "ABHA", "1234")).toMatch(/looks wrong/);
  });
});

describe("International Patient Summary", () => {
  const ips = buildIps({
    patient: { id: "p1", name: "Ramanlal Patel", sex: "male", birthDate: new Date("1948-03-14"), cardNumber: "KN-7Q4M-2HXA", idType: "ABHA", idValue: "91-4567-8912-3456" },
    author: { name: "Dr. Mehta", organisation: "Demo" },
    allergies: [{ id: "a1", substance: "Penicillin", reaction: "Rash", severity: "moderate" }],
    conditions: [{ id: "c1", name: "Type 2 diabetes", code: "E11.9", status: "active" }],
    medications: [{ id: "m1", drug: "Meropenem", dose: "1 g", route: "IV", times: ["06:00"], status: "ACTIVE" }],
    results: [{ id: "o1", code: "2160-0", display: "Creatinine", valueNum: 1.4, unit: "mg/dL", effectiveAt: new Date("2026-12-15"), verified: false, category: "LAB" }],
    now: new Date("2026-12-15T10:00:00Z"),
  });
  it("is a FHIR document bundle starting with a Composition", () => {
    expect(ips.resourceType).toBe("Bundle");
    expect(ips.type).toBe("document");
    expect(ips.entry[0].resource.resourceType).toBe("Composition");
  });
  it("has the required IPS sections and every reference resolves", () => {
    const comp = ips.entry[0].resource as { section: { code: { coding: { code: string }[] }; entry?: { reference: string }[] }[] };
    const codes = comp.section.map((s) => s.code.coding[0].code);
    expect(codes).toEqual(expect.arrayContaining(["48765-2", "11450-4", "10160-0"]));
    const urls = new Set(ips.entry.map((e) => e.fullUrl));
    for (const s of comp.section) for (const e of s.entry ?? []) expect(urls.has(e.reference)).toBe(true);
  });
  it("marks unverified uploaded values as preliminary", () => {
    const obs = ips.entry.find((e) => e.resource.resourceType === "Observation")!.resource as { status: string };
    expect(obs.status).toBe("preliminary");
  });
});
