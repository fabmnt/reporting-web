import { appError, appErrorPayloadOf } from "./appErrors";

// Translates credential failures thrown by @convex-dev/auth into coded app
// errors the client can localize. Matches substrings because Convex wraps
// errors thrown from nested mutations with runtime metadata.
// "InvalidAccountId", "InvalidSecret", and "Invalid credentials" collapse into
// one code so signing in with a wrong username and a wrong password look the
// same to an attacker.
export function localizedCredentialError(cause: unknown): unknown {
  if (appErrorPayloadOf(cause) !== null) return cause;
  if (!(cause instanceof Error)) return cause;

  const message = cause.message;
  if (
    message.includes("InvalidAccountId") ||
    message.includes("InvalidSecret") ||
    message.includes("Invalid credentials")
  ) {
    return appError({ code: "INVALID_CREDENTIALS" });
  }
  if (message.includes("TooManyFailedAttempts")) {
    return appError({ code: "TOO_MANY_FAILED_ATTEMPTS" });
  }
  if (message.includes("Invalid password")) {
    return appError({ code: "PASSWORD_TOO_SHORT" });
  }
  if (message.includes("already exists")) {
    return appError({ code: "ACCOUNT_ALREADY_EXISTS" });
  }
  return cause;
}
