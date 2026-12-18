import { NextResponse, connection } from "next/server";
import { type z } from "zod";
import { UnauthorizedError } from "@/lib/auth";
import {
  EmbeddingServiceError,
  MissingReferenceEmbeddingError,
} from "@/services/ai";

/**
 * Encapsulates Next.js Route Handler HTTP utilities: dynamic rendering opt-in,
 * route parameter parsing, Zod JSON payload validation, `no-store` JSON
 * responses, and structured error-to-HTTP mapping.
 */
export class HttpContextHelper {
  private _defaultCacheControl: string;

  /**
   * Initializes the helper with a default `Cache-Control` response header value.
   */
  constructor(defaultCacheControl = "no-store") {
    this._defaultCacheControl = HttpContextHelper.validateCacheControl(
      defaultCacheControl
    );
  }

  public get defaultCacheControl(): string {
    return this._defaultCacheControl;
  }

  public set defaultCacheControl(value: string) {
    this._defaultCacheControl = HttpContextHelper.validateCacheControl(value);
  }

  /**
   * Calls Next.js `connection()` so database-backed routes are never statically
   * prerendered at build time, safely ignoring out-of-request-scope errors in unit tests.
   */
  public async ensureDynamicRequest(): Promise<void> {
    try {
      await connection();
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("was called outside a request scope")
      ) {
        return;
      }
      throw error;
    }
  }

  /**
   * Validates and parses a positive safe integer chapter number from a dynamic route segment.
   */
  public parseChapterNumber(raw: string): number | null {
    if (!/^\d+$/.test(raw)) {
      return null;
    }
    const num = Number(raw);
    if (!Number.isSafeInteger(num) || num < 1) {
      return null;
    }
    return num;
  }

  /**
   * Reads request JSON and validates it against a Zod schema, returning a
   * formatted `400` `NextResponse` on failure.
   */
  public async parseJsonBody<T>(
    request: Request,
    schema: z.ZodType<T>
  ): Promise<
    { success: true; data: T } | { success: false; response: NextResponse }
  > {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return {
        success: false,
        response: this.jsonError("Request body must be valid JSON.", 400),
      };
    }

    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      return {
        success: false,
        response: this.jsonError(
          "Invalid request payload.",
          400,
          parsed.error.issues
        ),
      };
    }

    return { success: true, data: parsed.data };
  }

  /**
   * Returns a JSON `NextResponse` with the configured `Cache-Control` header.
   */
  public jsonOk<T>(data: T, status = 200): NextResponse<T> {
    return NextResponse.json(data, {
      status,
      headers: { "Cache-Control": this._defaultCacheControl },
    });
  }

  /**
   * Returns a structured `{ error, details? }` JSON `NextResponse` with the
   * configured `Cache-Control` header.
   */
  public jsonError(
    message: string,
    status: number,
    details?: unknown
  ): NextResponse {
    return NextResponse.json(
      details === undefined
        ? { error: message }
        : { error: message, details },
      {
        status,
        headers: { "Cache-Control": this._defaultCacheControl },
      }
    );
  }

  /**
   * Maps {@link UnauthorizedError} instances to a `401` JSON response,
   * returning `null` for all other error types.
   */
  public handleAuthError(error: unknown): NextResponse | null {
    if (error instanceof UnauthorizedError) {
      return this.jsonError(
        error.message || "Authentication required.",
        401
      );
    }
    return null;
  }

  /**
   * Logs grading errors with low-cardinality context and maps domain errors to
   * appropriate HTTP status codes (`503` for Gemini outages, `500` otherwise).
   */
  public handleGradingError(error: unknown, context: string): NextResponse {
    if (error instanceof EmbeddingServiceError) {
      console.error({ context, code: error.code }, "Embedding service error");
      return this.jsonError(error.message, 503);
    }
    if (error instanceof MissingReferenceEmbeddingError) {
      console.error({ context }, "Reference embedding missing");
      return this.jsonError(error.message, 500);
    }
    console.error({ context, error }, "Unexpected grading error");
    return this.jsonError("Internal server error.", 500);
  }

  private static validateCacheControl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("defaultCacheControl must be a non-empty string.");
    }
    return trimmed;
  }
}
