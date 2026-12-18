"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/auth/supabaseBrowser";

type AuthMode = "signin" | "signup";

const CALLBACK_ERROR_MESSAGE =
  "Authentication failed. Please try signing in again.";

const CONFIRM_EMAIL_MESSAGE =
  "Account created. Check your email to confirm your address before signing in, or disable \"Confirm email\" in Supabase Auth settings for instant access.";

/**
 * Extracts a safe, user-facing error message from an unknown thrown value.
 */
function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

/**
 * Inner login form that reads query parameters via {@link useSearchParams}.
 * Wrapped in a `<Suspense>` boundary by {@link LoginPage} to avoid Next.js
 * CSR bailout errors during static builds.
 */
function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackFailed = searchParams.get("error") === "auth_callback_failed";

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    callbackFailed ? CALLBACK_ERROR_MESSAGE : null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  function handleModeChange(nextMode: AuthMode): void {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const trimmedEmail = email.trim();

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        router.push("/");
        router.refresh();
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (data.session) {
        router.push("/");
        router.refresh();
        return;
      }

      setInfoMessage(CONFIRM_EMAIL_MESSAGE);
    } catch (error) {
      console.error({ error, mode }, "Authentication request failed");
      setErrorMessage(
        toErrorMessage(error, "Unable to complete authentication right now.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isSignIn = mode === "signin";

  return (
    <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="space-y-1.5">
        <p className="font-mono text-xs font-medium uppercase tracking-widest text-slate-500">
          COMPSCI 2GA3
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
          {isSignIn ? "Sign in" : "Create account"}
        </h1>
        <p className="text-sm text-slate-600">
          {isSignIn
            ? "Sign in to access your Computer Architecture study workspace."
            : "Create an account to track your chapter mastery and exam progress."}
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Authentication mode"
        className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={isSignIn}
          onClick={() => handleModeChange("signin")}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
            isSignIn
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isSignIn}
          onClick={() => handleModeChange("signup")}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
            !isSignIn
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Create account
        </button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-rose-200 bg-rose-50/60 px-3.5 py-2.5 text-sm text-rose-900"
        >
          {errorMessage}
        </div>
      ) : null}

      {infoMessage ? (
        <div
          role="status"
          className="mt-5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900"
        >
          {infoMessage}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="auth-email"
            className="block text-sm font-medium text-slate-700"
          >
            Email
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@mcmaster.ca"
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password"
            className="block text-sm font-medium text-slate-700"
          >
            Password
          </label>
          <input
            id="auth-password"
            name="password"
            type="password"
            required
            minLength={6}
            autoComplete={isSignIn ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{isSignIn ? "Signing in..." : "Creating account..."}</span>
            </>
          ) : (
            <span>{isSignIn ? "Sign in" : "Create account"}</span>
          )}
        </button>
      </form>
    </div>
  );
}

/**
 * Fallback skeleton displayed while {@link LoginForm} resolves URL search parameters.
 */
function LoginCardFallback() {
  return (
    <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="h-3 w-28 animate-pulse rounded bg-slate-200" />
      <div className="mt-3 h-7 w-40 animate-pulse rounded bg-slate-200" />
      <div className="mt-2 h-4 w-full animate-pulse rounded bg-slate-100" />
      <div className="mt-6 h-10 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="mt-6 space-y-4">
        <div className="h-10 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-10 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="h-10 w-full animate-pulse rounded-lg bg-slate-200" />
      </div>
    </div>
  );
}

/**
 * Dedicated email + password authentication page for the COMPSCI 2GA3 Study App.
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">
      <Suspense fallback={<LoginCardFallback />}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
