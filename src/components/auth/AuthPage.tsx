import { useAuthActions, useConvexAuth } from "@convex-dev/auth/react";
import { useEffect, useState, type SyntheticEvent } from "react";

import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { ChristmasGarland } from "@/components/theme/ChristmasGarland";
import { ChristmasSnowfall } from "@/components/theme/ChristmasSnowfall";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { I18nProvider, useDocumentTitle, useI18n } from "@/lib/i18n/context";
import {
  appErrorCode,
  localizedError,
  localizedMessage,
  type LocalizedMessage,
} from "@/lib/i18n/errors";

import { ConvexAuthRoot } from "./ConvexAuthRoot";

type AuthMode = "signIn" | "signUp";

const REQUEST_ID_PATTERN = /\[Request ID:\s*([a-z0-9-]+)\]/i;

function requestIdOf(cause: unknown): string | null {
  if (!(cause instanceof Error)) return null;
  return REQUEST_ID_PATTERN.exec(cause.message)?.[1] ?? null;
}

function authErrorMessage(cause: unknown, mode: AuthMode): LocalizedMessage {
  const fallback = (t: Parameters<LocalizedMessage["resolve"]>[0]) =>
    mode === "signIn" ? t.app.auth.signInFailed : t.app.auth.signUpFailed;

  if (appErrorCode(cause) !== null) {
    return localizedError(cause, fallback);
  }

  const requestId = requestIdOf(cause);
  return localizedMessage((t) => {
    const base = fallback(t);
    return requestId === null ? base : `${base} ${t.app.auth.errorReference(requestId)}`;
  });
}

function AuthForm({ mode }: { mode: AuthMode }) {
  const { signIn } = useAuthActions();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { t } = useI18n();
  const [error, setError] = useState<LocalizedMessage | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The account has a second factor, so the form asks for its code. The
  // username and password fields stay filled, and a second submit carries all
  // three values.
  const [needsVerificationCode, setNeedsVerificationCode] = useState(false);
  const isSignIn = mode === "signIn";

  useDocumentTitle(isSignIn ? t.app.titles.signIn : t.app.titles.signUp);

  useEffect(() => {
    if (isAuthenticated) window.location.replace("/");
  }, [isAuthenticated]);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    formData.set("flow", mode);

    try {
      await signIn("password", formData);
    } catch (cause) {
      const code = appErrorCode(cause);
      // The backend answered that this account needs an authenticator code.
      // That is not a failure to show, it is the next step of the form. An
      // existing account answers the same while signing up.
      if (code === "TOTP_REQUIRED") {
        setNeedsVerificationCode(true);
        setIsSubmitting(false);
        return;
      }
      // The password was turned down after the code step, so the code is not
      // what is wrong: drop the step and show the error under the fields it
      // belongs to.
      if (code === "INVALID_CREDENTIALS") setNeedsVerificationCode(false);
      setError(authErrorMessage(cause, mode));
      setIsSubmitting(false);
    }
  }

  // Editing the credentials starts the form over: the code step belongs to the
  // attempt whose password just checked out.
  function handleCredentialChange() {
    if (!needsVerificationCode) return;
    setNeedsVerificationCode(false);
    setError(null);
  }

  return (
    <Card className="relative z-10 w-full max-w-md [[data-season='christmas']_&]:pt-6">
      <ChristmasGarland variant="card" />
      <CardHeader>
        <span className="mb-2 block text-sm font-semibold tracking-tight">{t.app.brand}</span>
        <CardTitle className="text-lg">
          {isSignIn ? t.app.auth.signInTitle : t.app.auth.signUpTitle}
        </CardTitle>
        <CardDescription>
          {isSignIn ? t.app.auth.signInDescription : t.app.auth.signUpDescription}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form id="auth-form" className="flex flex-col gap-5" onSubmit={handleSubmit}>
          <FieldGroup>
            <Field data-invalid={error !== null}>
              <FieldLabel htmlFor="username">{t.app.auth.username}</FieldLabel>
              <Input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={error !== null}
                onChange={handleCredentialChange}
                required
              />
            </Field>
            <Field data-invalid={error !== null}>
              <FieldLabel htmlFor="password">{t.app.auth.password}</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                autoComplete={isSignIn ? "current-password" : "new-password"}
                aria-invalid={error !== null}
                minLength={8}
                onChange={handleCredentialChange}
                required
              />
              {needsVerificationCode ? null : <FieldError>{error?.resolve(t)}</FieldError>}
            </Field>
            {needsVerificationCode ? (
              <Field data-invalid={error !== null}>
                <FieldLabel htmlFor="totpCode">{t.app.auth.verificationCode}</FieldLabel>
                <Input
                  id="totpCode"
                  name="totpCode"
                  type="text"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={error !== null}
                  autoFocus
                  required
                />
                <FieldDescription>{t.app.auth.verificationCodeHint}</FieldDescription>
                <FieldError>{error?.resolve(t)}</FieldError>
              </Field>
            ) : null}
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-3">
        <Button form="auth-form" type="submit" size="lg" disabled={isSubmitting || isLoading}>
          {isSubmitting || isLoading ? <Spinner data-icon="inline-start" /> : null}
          {isSignIn ? t.app.auth.signIn : t.app.auth.createAccount}
        </Button>
        <a
          className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          href={isSignIn ? "/sign-up" : "/sign-in"}
        >
          {isSignIn ? t.app.auth.createAccount : t.app.auth.useExistingAccount}
        </a>
      </CardFooter>
    </Card>
  );
}

export function AuthPage({ convexUrl, mode }: { convexUrl?: string; mode: AuthMode }) {
  return (
    <I18nProvider>
      <ConvexAuthRoot convexUrl={convexUrl}>
        {/* The theme and language controls share the island so a change applies
            to the form without a page reload. */}
        <ChristmasSnowfall />
        <div className="fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-50 flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>
        <main className="relative z-10 flex min-h-dvh items-center justify-center p-6">
          <AuthForm mode={mode} />
        </main>
      </ConvexAuthRoot>
    </I18nProvider>
  );
}
