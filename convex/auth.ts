import { Password } from "@convex-dev/auth/providers/Password";
import { type ConvexCredentialsUserConfig } from "@convex-dev/auth/providers/ConvexCredentials";
import { convexAuth, type ConvexCredentialsConfig } from "@convex-dev/auth/server";
import type { Value } from "convex/values";

import { internal } from "./_generated/api.js";
import { appError } from "./model/appErrors";
import { localizedCredentialError } from "./model/authErrors";
import { hashPassword, verifyPasswordHash } from "./model/passwordHash";
import { usernameFromInput } from "./model/usernames";
import { migrateLegacyPasswordIfNeeded } from "./passwordMigration";

// The Password provider identifies an account by the string its `profile`
// callback puts in `email`, and stores that string on the library-owned
// `users.email` field. It never checks that the value looks like an address,
// so this app keeps the username there.
function usernameFrom(params: Record<string, Value | undefined>): string {
  const value = params.username;
  return usernameFromInput(typeof value === "string" ? value : "");
}

// The library keeps a credentials provider's real configuration in an
// internal `options` field and, when it materializes the config, merges
// `options` over the top level, so a top-level `authorize` override is
// silently ignored. The wrapper has to live inside `options`.
type PasswordProvider = ConvexCredentialsConfig & {
  options: ConvexCredentialsUserConfig;
};

const password = Password({
  profile: (params) => ({ email: usernameFrom(params) }),
  // Web Crypto PBKDF2 runs natively inside Convex mutations instead of timing
  // out like Lucia's pure-JS Scrypt.
  crypto: {
    hashSecret: hashPassword,
    verifySecret: verifyPasswordHash,
  },
}) as PasswordProvider;
const passwordWithLocalizedErrors: PasswordProvider = {
  ...password,
  options: {
    ...password.options,
    authorize: async (credentials, ctx) => {
      try {
        const flow = credentials.flow;
        const secret = credentials.password;
        if (
          typeof secret === "string" &&
          (flow === "signIn" || (flow === "signUp" && secret.length >= 8))
        ) {
          await migrateLegacyPasswordIfNeeded(ctx, usernameFrom(credentials), secret);
        }
        return await password.options.authorize(credentials, ctx);
      } catch (cause) {
        throw localizedCredentialError(cause);
      }
    },
  },
};

// The authenticator-app second factor gates every flow that returns a user. The check runs after the password verified
// and before `authorize` resolves, which is the only moment the auth library
// has not created the session yet; a throw here leaves the client signed out.
// A code arrives as its own parameter, not as `code`, because the library uses
// `code` for the email-verification flows.
const passwordWithTwoFactor: PasswordProvider = {
  ...passwordWithLocalizedErrors,
  options: {
    ...passwordWithLocalizedErrors.options,
    authorize: async (credentials, ctx) => {
      const result = await passwordWithLocalizedErrors.options
        .authorize(credentials, ctx)
        .catch((cause: unknown) => {
          throw localizedCredentialError(cause);
        });

      // Sign-up can return an existing account when its password matches.
      // A genuinely new account has no enabled credential, so it passes.
      if (result === null) return result;

      const verdict: "ok" | "required" | "invalid" | "rateLimited" = await ctx.runMutation(
        internal.twoFactor.consumeSignInCode,
        {
          userId: result.userId,
          code: typeof credentials.totpCode === "string" ? credentials.totpCode : null,
          now: Date.now(),
        }
      );

      if (verdict === "required") throw appError({ code: "TOTP_REQUIRED" });
      if (verdict === "invalid") throw appError({ code: "TOTP_INVALID" });
      if (verdict === "rateLimited") throw appError({ code: "TOO_MANY_FAILED_ATTEMPTS" });

      return result;
    },
  },
};

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [passwordWithTwoFactor],
});
