import { toHex } from "./tokens";

// Web Crypto PBKDF2-SHA256 runs in native runtime code inside Convex mutations,
// finishing in a few milliseconds instead of hitting the 1-second mutation
// timeout that pure-JS Scrypt triggers.
const HASH_PREFIX = "pbkdf2_sha256";
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;
const LEGACY_SCRYPT_PART_PATTERN = /^[0-9a-f]+$/i;
const LEGACY_SCRYPT_KEY_HEX_LENGTH = 128;

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    const value = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    if (Number.isNaN(value)) return null;
    bytes[index] = value;
  }
  return bytes;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index++) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );
  return new Uint8Array(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePbkdf2Bits(password, salt, PBKDF2_ITERATIONS);
  return `${HASH_PREFIX}$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(derived)}`;
}

// Verifies only PBKDF2 hashes. Legacy Scrypt hashes return false immediately so
// auth mutations never run pure-JS Scrypt; those accounts are verified in a
// Node action and upgraded before the mutation runs.
export async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== HASH_PREFIX) return false;

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;

  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  if (salt === null || expected === null) return false;

  const saltCopy = new Uint8Array(salt.length);
  saltCopy.set(salt);
  const derived = await derivePbkdf2Bits(password, saltCopy, iterations);
  return constantTimeEqual(derived, expected);
}

// Lucia's default Scrypt format is `<saltHex>:<keyHex>` with a 64-byte key.
export function isLegacyScryptHash(storedHash: string): boolean {
  if (storedHash.startsWith(`${HASH_PREFIX}$`)) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [saltHex, keyHex] = parts;
  return (
    saltHex.length > 0 &&
    saltHex.length % 2 === 0 &&
    keyHex.length === LEGACY_SCRYPT_KEY_HEX_LENGTH &&
    LEGACY_SCRYPT_PART_PATTERN.test(saltHex) &&
    LEGACY_SCRYPT_PART_PATTERN.test(keyHex)
  );
}
