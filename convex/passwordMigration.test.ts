/// <reference types="vite/client" />
import { Password } from "@convex-dev/auth/providers/Password";
import type { ConvexCredentialsUserConfig } from "@convex-dev/auth/providers/ConvexCredentials";
import { register } from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { exportPKCS8, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { api } from "./_generated/api";
import { appErrorPayloadOf } from "./model/appErrors";
import { isLegacyScryptHash } from "./model/passwordHash";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const LEGACY_PASSWORD = "legacy-password-123";
let legacyScryptHash: string;

beforeAll(async () => {
  const defaultProvider = Password() as ReturnType<typeof Password> & {
    options: ConvexCredentialsUserConfig;
  };
  legacyScryptHash = await defaultProvider.options.crypto!.hashSecret(LEGACY_PASSWORD);
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  vi.stubEnv("JWT_PRIVATE_KEY", await exportPKCS8(privateKey));
  vi.stubEnv("CONVEX_SITE_URL", "https://test.invalid");
});

afterAll(() => vi.unstubAllEnvs());

async function createLegacyAccountFixture() {
  const t = convexTest(schema, modules);
  register(t);
  const userId = await t.run((ctx) => ctx.db.insert("users", { email: "legacyuser" }));
  const accountId = await t.run((ctx) =>
    ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: "legacyuser",
      secret: legacyScryptHash,
    })
  );
  return { t, userId, accountId };
}

describe("password hash migration", () => {
  it("verifies a legacy Scrypt account on sign-in and upgrades its stored hash to PBKDF2", async () => {
    expect(isLegacyScryptHash(legacyScryptHash)).toBe(true);

    const { t, accountId } = await createLegacyAccountFixture();

    const result = await t.action(api.auth.signIn, {
      provider: "password",
      params: { flow: "signIn", username: "legacyuser", password: LEGACY_PASSWORD },
    });

    expect(result.tokens).toBeTruthy();

    const updatedAccount = await t.run((ctx) => ctx.db.get("authAccounts", accountId));
    expect(updatedAccount?.secret?.startsWith("pbkdf2_sha256$")).toBe(true);
    expect(updatedAccount?.secret).not.toBe(legacyScryptHash);
  });

  it("rejects a wrong password for a legacy Scrypt account without modifying its stored hash", async () => {
    const { t, accountId } = await createLegacyAccountFixture();

    let caught: unknown;
    try {
      await t.action(api.auth.signIn, {
        provider: "password",
        params: { flow: "signIn", username: "legacyuser", password: "wrong-password-123" },
      });
    } catch (error) {
      caught = error;
    }

    expect(appErrorPayloadOf(caught)).toEqual({ code: "INVALID_CREDENTIALS" });

    const account = await t.run((ctx) => ctx.db.get("authAccounts", accountId));
    expect(account?.secret).toBe(legacyScryptHash);
  });

  it("stores PBKDF2 hashes directly for newly signed-up accounts", async () => {
    const t = convexTest(schema, modules);
    register(t);

    const signUpResult = await t.action(api.auth.signIn, {
      provider: "password",
      params: { flow: "signUp", username: "newuser", password: "new-password-123" },
    });
    expect(signUpResult.tokens).toBeTruthy();

    const account = await t.run((ctx) =>
      ctx.db
        .query("authAccounts")
        .withIndex("providerAndAccountId", (query) =>
          query.eq("provider", "password").eq("providerAccountId", "newuser")
        )
        .unique()
    );
    expect(account?.secret?.startsWith("pbkdf2_sha256$")).toBe(true);

    const signInResult = await t.action(api.auth.signIn, {
      provider: "password",
      params: { flow: "signIn", username: "newuser", password: "new-password-123" },
    });
    expect(signInResult.tokens).toBeTruthy();
  });
});
