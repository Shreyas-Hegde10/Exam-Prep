import { NextResponse, type NextRequest } from "next/server";
import { AuthService } from "@/lib/auth";

/**
 * Validates the `next` redirect target so only same-origin relative paths are
 * permitted, preventing open-redirect vulnerabilities.
 */
function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/";
  }
  return rawNext;
}

/**
 * Handles the OAuth/PKCE code exchange callback from Supabase Auth and
 * redirects the user to the validated destination path or back to `/login`.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeNextPath(searchParams.get("next"));

  if (!code) {
    console.error({ reason: "missing_code" }, "Auth callback failed");
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  try {
    const authService = new AuthService();
    const supabase = await authService.createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error(
        { reason: "exchange_failed", code: error.code ?? "unknown" },
        "Auth callback failed"
      );
      return NextResponse.redirect(
        `${origin}/login?error=auth_callback_failed`
      );
    }

    return NextResponse.redirect(`${origin}${safeNext}`);
  } catch (error) {
    console.error({ reason: "unexpected_error", error }, "Auth callback failed");
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }
}
