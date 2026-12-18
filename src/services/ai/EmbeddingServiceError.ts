export type EmbeddingErrorCode =
  | "MISSING_API_KEY"
  | "TIMEOUT"
  | "API_ERROR"
  | "INVALID_RESPONSE";

/**
 * Typed domain error raised when the Gemini embedding service cannot produce a vector.
 */
export class EmbeddingServiceError extends Error {
  private _code: EmbeddingErrorCode;
  private _cause?: unknown;

  constructor(message: string, code: EmbeddingErrorCode, cause?: unknown) {
    super(message);
    this.name = "EmbeddingServiceError";
    this._code = code;
    this._cause = cause;
  }

  public get code(): EmbeddingErrorCode {
    return this._code;
  }

  public get cause(): unknown {
    return this._cause;
  }
}
