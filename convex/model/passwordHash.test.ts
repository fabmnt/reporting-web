import { describe, expect, it } from "vitest";

import { hashPassword, isLegacyScryptHash, verifyPasswordHash } from "./passwordHash";

describe("passwordHash", () => {
  it("hashes and verifies a password with PBKDF2-SHA256", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");

    expect(hash.startsWith("pbkdf2_sha256$100000$")).toBe(true);
    expect(await verifyPasswordHash("correct-horse-battery-staple", hash)).toBe(true);
    expect(await verifyPasswordHash("wrong-password", hash)).toBe(false);
  });

  it("uses a unique random salt for each hash", async () => {
    const first = await hashPassword("same-password-123");
    const second = await hashPassword("same-password-123");

    expect(first).not.toBe(second);
    expect(await verifyPasswordHash("same-password-123", first)).toBe(true);
    expect(await verifyPasswordHash("same-password-123", second)).toBe(true);
  });

  it("normalizes Unicode passwords with NFKC", async () => {
    const composed = "caf\u00e9-12345";
    const decomposed = "cafe\u0301-12345";

    const hash = await hashPassword(composed);
    expect(await verifyPasswordHash(decomposed, hash)).toBe(true);
  });

  it("rejects legacy Scrypt and malformed hashes immediately", async () => {
    const legacyHash = `${"a".repeat(32)}:${"b".repeat(128)}`;

    expect(isLegacyScryptHash(legacyHash)).toBe(true);
    expect(await verifyPasswordHash("anything-123", legacyHash)).toBe(false);
    expect(await verifyPasswordHash("anything-123", "not-a-hash")).toBe(false);
    expect(await verifyPasswordHash("anything-123", "pbkdf2_sha256$0$aa$bb")).toBe(false);
  });

  it("distinguishes legacy Scrypt hashes from PBKDF2 hashes", async () => {
    const pbkdf2Hash = await hashPassword("modern-password-123");

    expect(isLegacyScryptHash(pbkdf2Hash)).toBe(false);
    expect(isLegacyScryptHash("invalid")).toBe(false);
    expect(isLegacyScryptHash(`${"a".repeat(32)}:${"z".repeat(128)}`)).toBe(false);
  });
});
