"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/auth/supabaseBrowser";

/**
 * Minimal top bar rendered on all authenticated pages providing a top-right
 * sign-out button. Hidden on `/login`.
 */
export function AuthTopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (pathname === "/login") {
    return null;
  }

  async function handleSignOut(): Promise<void> {
    setErrorMessage(null);
    setSigningOut(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error({ error }, "Failed to sign out");
        setErrorMessage("Could not sign out. Please try again.");
        return;
      }

      router.push("/login");
      router.refresh();
    } catch (error) {
      console.error({ error }, "Failed to sign out");
      setErrorMessage("Could not sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="w-full border-b border-slate-200/80 bg-white">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-end px-4 py-2.5 sm:px-6">
        {errorMessage ? (
          <span role="alert" className="mr-3 text-xs text-rose-700">
            {errorMessage}
          </span>
        ) : null}
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>
    </div>
  );
}
