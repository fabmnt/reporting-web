"use node";

import { scrypt, timingSafeEqual } from "node:crypto";
import { v } from "convex/values";

import { internalAction } from "./_generated/server";
import { isLegacyScryptHash } from "./model/passwordHash";

// Matches Lucia's Scrypt parameters (N=16384, r=16, p=1, dkLen=64). OpenSSL's
// native scrypt needs 128 * N * r = 32 MiB, so maxmem is set to 64 MiB to stay
// safely above the exact boundary.
const SCRYPT_OPTIONS = {
  N: 16384,
  r: 16,
  p: 1,
  maxmem: 64 * 1024 * 1024,
} as const;
const SCRYPT_KEY_LENGTH = 64;

function deriveLegacyScrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, SCRYPT_KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error !== null) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

// Verifies hashes created by @convex-dev/auth's default Lucia Scrypt provider
// inside the Node runtime, where native OpenSSL scrypt finishes quickly and is
// not constrained by the 1-second mutation timeout.
export const verifyLegacyScrypt = internalAction({
  args: {
    password: v.string(),
    storedHash: v.string(),
  },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    if (!isLegacyScryptHash(args.storedHash)) return false;

    const [salt, keyHex] = args.storedHash.split(":");
    const expected = Buffer.from(keyHex, "hex");
    if (expected.length !== SCRYPT_KEY_LENGTH) return false;

    const derived = await deriveLegacyScrypt(args.password, salt);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  },
});
