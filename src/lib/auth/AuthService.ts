import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * Minimal server-verified user identity returned by {@link AuthService}.
 */
export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

/**
 * Optional configuration overrides for {@link AuthService}.
 */
export interface AuthServiceOptions {
  supabaseUrl?: string;
  supabasePublishableKey?: string;
}

/**
 * Thrown when an operation requires an authenticated user but no verified
 * session is present.
 */
export class UnauthorizedError extends Error {
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Manages server-side Supabase Auth clients and verified user lookups using
 * Next.js request cookies.
 *
 * Environment variables are resolved lazily inside {@link createServerClient}
 * so instantiating this service never fails during `next build`.
 */
export class AuthService {
  private _supabaseUrl: string;
  private _supabasePublishableKey: string;

  /**
   * Initializes the auth service with optional explicit Supabase settings.
   * Falls back to `NEXT_PUBLIC_SUPABASE_URL` and
   * `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` at call time if omitted.
   */
  constructor(options: AuthServiceOptions = {}) {
    this._supabaseUrl =
      options.supabaseUrl !== undefined
        ? AuthService.validateSetting("supabaseUrl", options.supabaseUrl)
        : (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");

    this._supabasePublishableKey =
      options.supabasePublishableKey !== undefined
        ? AuthService.validateSetting(
            "supabasePublishableKey",
            options.supabasePublishableKey
          )
        : (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "");
  }

  public get supabaseUrl(): string {
    return this._supabaseUrl;
  }

  public set supabaseUrl(value: string) {
    this._supabaseUrl = AuthService.validateSetting("supabaseUrl", value);
  }

  public get supabasePublishableKey(): string {
    return this._supabasePublishableKey;
  }

  public set supabasePublishableKey(value: string) {
    this._supabasePublishableKey = AuthService.validateSetting(
      "supabasePublishableKey",
      value
    );
  }

  /**
   * Creates a per-request Supabase server client bound to Next.js cookies.
   * Cookie write errors thrown inside Server Components are intentionally
   * swallowed because session refreshes are handled in `proxy.ts`.
   */
  public async createServerClient(): Promise<SupabaseClient> {
    const url =
      this._supabaseUrl || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
    const publishableKey =
      this._supabasePublishableKey ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      "";

    if (!url || !publishableKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variable."
      );
    }

    const cookieStore = await cookies();

    return createServerClient(url, publishableKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Ignored when called from a Server Component where headers are read-only.
          }
        },
      },
    });
  }

  /**
   * Returns the server-verified authenticated user via `auth.getUser()`, or
   * `null` if unauthenticated or verification fails.
   */
  public async getCurrentUser(): Promise<AuthenticatedUser | null> {
    const supabase = await this.createServerClient();
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  }

  /**
   * Returns the server-verified authenticated user or throws
   * {@link UnauthorizedError} when no valid session exists.
   */
  public async requireUser(): Promise<AuthenticatedUser> {
    const user = await this.getCurrentUser();
    if (!user) {
      throw new UnauthorizedError("Authentication required.");
    }
    return user;
  }

  private static validateSetting(name: string, value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error(`${name} must be a non-empty string.`);
    }
    return trimmed;
  }
}
