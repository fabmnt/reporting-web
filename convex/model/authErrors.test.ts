import { describe, expect, it } from "vitest";

import { appError, appErrorPayloadOf } from "./appErrors";
import { localizedCredentialError } from "./authErrors";

describe("localizedCredentialError", () => {
  it.each([
    ["InvalidAccountId", "INVALID_CREDENTIALS"],
    ["Uncaught Error: InvalidAccountId", "INVALID_CREDENTIALS"],
    ["[CONVEX M(auth:store)] Uncaught Error: InvalidSecret\n at handler", "INVALID_CREDENTIALS"],
    ["Invalid credentials", "INVALID_CREDENTIALS"],
    ["Uncaught Error: TooManyFailedAttempts", "TOO_MANY_FAILED_ATTEMPTS"],
    ["Invalid password", "PASSWORD_TOO_SHORT"],
    ["[CONVEX M(auth:store)] Account ada already exists", "ACCOUNT_ALREADY_EXISTS"],
  ])("maps %j to %s", (message, expectedCode) => {
    const mapped = localizedCredentialError(new Error(message));

    expect(appErrorPayloadOf(mapped)).toEqual({ code: expectedCode });
  });

  it("keeps existing coded app errors untouched", () => {
    const error = appError({ code: "INVALID_USERNAME" });

    expect(localizedCredentialError(error)).toBe(error);
  });

  it("keeps unexpected errors untouched", () => {
    const error = new Error("Database temporarily unavailable");

    expect(localizedCredentialError(error)).toBe(error);
  });

  it("returns non-error values untouched", () => {
    expect(localizedCredentialError("boom")).toBe("boom");
  });
});
