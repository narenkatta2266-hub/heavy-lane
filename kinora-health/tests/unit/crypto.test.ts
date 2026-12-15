import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789";
  process.env.DATA_KEY = "test-data-key-0123456789abcdef01234567";
});

describe("crypto", async () => {
  const c = await import("@/lib/crypto");
  it("encrypts identifiers and decrypts them back", () => {
    const enc = c.encryptField("91-4567-8912-3456");
    expect(enc).not.toContain("4567");
    expect(c.decryptField(enc)).toBe("91-4567-8912-3456");
  });
  it("rejects tampered ciphertext", () => {
    const enc = c.encryptField("secret");
    const parts = enc.split(".");
    parts[2] = Buffer.from("other!").toString("base64url");
    expect(() => c.decryptField(parts.join("."))).toThrow();
  });
  it("lookup hash ignores spaces and dashes", () => {
    expect(c.lookupHash("91-4567-8912-3456")).toBe(c.lookupHash("91 4567 8912 3456"));
  });
  it("passwords verify only with the right password", () => {
    const h = c.hashPassword("kinora-demo");
    expect(c.verifyPassword("kinora-demo", h)).toBe(true);
    expect(c.verifyPassword("wrong", h)).toBe(false);
  });
  it("session tokens cannot be forged", () => {
    const t = c.signToken({ uid: "u1", exp: 1 });
    expect(c.verifyToken<{ uid: string }>(t)?.uid).toBe("u1");
    const forged = `${Buffer.from(JSON.stringify({ uid: "admin", exp: 1 })).toString("base64url")}.${t.split(".")[1]}`;
    expect(c.verifyToken(forged)).toBeNull();
  });
  it("masks IDs", () => expect(c.maskId("91-4567-8912-3456")).toBe("••••••••••3456"));
});
