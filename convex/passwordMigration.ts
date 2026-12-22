import { modifyAccountCredentials } from "@convex-dev/auth/server";
import type { GenericActionCtx } from "convex/server";
import { v } from "convex/values";

import { internal } from "./_generated/api.js";
import type { DataModel } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { isLegacyScryptHash } from "./model/passwordHash";

// Matches @convex-dev/auth's default rate limit so a locked account does not
// trigger a legacy hash verification or migration before the store rejects it.
const DEFAULT_MAX_SIGN_IN_ATTEMPTS_PER_HOUR = 10;
const MS_PER_HOUR = 60 * 60 * 1000;

export const legacyHashForAccount = internalQuery({
  args: {
    provider: v.string(),
    providerAccountId: v.string(),
    now: v.number(),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (query) =>
        query.eq("provider", args.provider).eq("providerAccountId", args.providerAccountId)
      )
      .unique();

    if (account?.secret === undefined || !isLegacyScryptHash(account.secret)) {
      return null;
    }

    const rateLimit = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (query) => query.eq("identifier", account._id))
      .unique();

    if (rateLimit !== null) {
      const elapsed = args.now - rateLimit.lastAttemptTime;
      const attemptsLeft = Math.min(
        DEFAULT_MAX_SIGN_IN_ATTEMPTS_PER_HOUR,
        rateLimit.attemptsLeft + elapsed * (DEFAULT_MAX_SIGN_IN_ATTEMPTS_PER_HOUR / MS_PER_HOUR)
      );
      if (attemptsLeft < 1) {
        return null;
      }
    }

    return account.secret;
  },
});

// Upgrades a legacy Lucia Scrypt hash to PBKDF2-SHA256 before `@convex-dev/auth`
// runs its mutation-side password check. Wrong passwords leave the stored hash
// untouched so the caller's normal rate-limiting and error paths still run.
export async function migrateLegacyPasswordIfNeeded(
  ctx: Pick<GenericActionCtx<DataModel>, "runQuery" | "runAction" | "runMutation">,
  username: string,
  secret: string
): Promise<void> {
  const legacyHash: string | null = await ctx.runQuery(
    internal.passwordMigration.legacyHashForAccount,
    {
      provider: "password",
      providerAccountId: username,
      now: Date.now(),
    }
  );
  if (legacyHash === null) return;

  const matches: boolean = await ctx.runAction(internal.passwordMigrationNode.verifyLegacyScrypt, {
    password: secret,
    storedHash: legacyHash,
  });
  if (!matches) return;

  await modifyAccountCredentials(ctx as GenericActionCtx<DataModel>, {
    provider: "password",
    account: { id: username, secret },
  });
}
