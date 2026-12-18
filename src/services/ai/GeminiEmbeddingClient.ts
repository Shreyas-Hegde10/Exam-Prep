import { GoogleGenAI } from "@google/genai";
import { EmbeddingServiceError } from "./EmbeddingServiceError";
import { EmbeddingVector } from "./EmbeddingVector";

const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
const DEFAULT_EMBEDDING_TIMEOUT_MS = 15_000;
const BASE_RETRY_DELAY_MS = 500;

export interface GeminiEmbeddingClientOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

/**
 * Encapsulates communication with the Google Gemini Embedding API (`@google/genai`),
 * including client caching, configurable model/timeout settings, `AbortController`
 * timeout enforcement, and optional retry with exponential backoff for batch seeding.
 */
export class GeminiEmbeddingClient {
  private _apiKey: string | null;
  private _model: string;
  private _timeoutMs: number;
  private _client: GoogleGenAI | null = null;

  /**
   * Configures API key, model, and timeout (falling back to environment variables and defaults).
   */
  constructor(options?: GeminiEmbeddingClientOptions) {
    const rawKey = options?.apiKey ?? process.env.GEMINI_API_KEY;
    this._apiKey = rawKey?.trim() || null;

    const rawModel =
      options?.model ?? process.env.GEMINI_EMBEDDING_MODEL ?? DEFAULT_EMBEDDING_MODEL;
    this._model = rawModel.trim() || DEFAULT_EMBEDDING_MODEL;

    const resolvedTimeout =
      options?.timeoutMs ?? GeminiEmbeddingClient.parseEnvTimeoutMs();
    this._timeoutMs = GeminiEmbeddingClient.validateTimeoutMs(resolvedTimeout);
  }

  public get apiKey(): string | null {
    return this._apiKey;
  }

  public set apiKey(value: string | null) {
    const normalized = value?.trim() || null;
    if (this._apiKey !== normalized) {
      this._apiKey = normalized;
      this._client = null;
    }
  }

  public get model(): string {
    return this._model;
  }

  public set model(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("Gemini embedding model name must be a non-empty string.");
    }
    this._model = trimmed;
  }

  public get timeoutMs(): number {
    return this._timeoutMs;
  }

  public set timeoutMs(value: number) {
    this._timeoutMs = GeminiEmbeddingClient.validateTimeoutMs(value);
  }

  /**
   * Sends a single `embedContent` request with abort timeout and returns an EmbeddingVector.
   * Throws EmbeddingServiceError on missing key, timeout, invalid response, or API failure.
   */
  public async embed(text: string): Promise<EmbeddingVector> {
    const client = this.getOrCreateClient();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this._timeoutMs);

    try {
      const response = await client.models.embedContent({
        model: this._model,
        contents: text,
        config: {
          abortSignal: controller.signal,
          httpOptions: {
            timeout: this._timeoutMs,
          },
        },
      });

      const values = response.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length === 0) {
        throw new EmbeddingServiceError(
          "Gemini embedding response did not contain vector values.",
          "INVALID_RESPONSE"
        );
      }

      return EmbeddingVector.fromArray(values);
    } catch (error) {
      if (error instanceof EmbeddingServiceError) {
        throw error;
      }

      if (
        controller.signal.aborted ||
        (error instanceof Error &&
          (error.name === "AbortError" || error.name === "TimeoutError"))
      ) {
        throw new EmbeddingServiceError(
          `Gemini embedding request timed out after ${this._timeoutMs}ms.`,
          "TIMEOUT",
          error
        );
      }

      const message =
        error instanceof Error && error.message
          ? `Gemini embedding request failed: ${error.message}`
          : "Gemini embedding request failed.";
      throw new EmbeddingServiceError(message, "API_ERROR", error);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Retries transient embedding errors (429, 5xx, timeouts) with exponential backoff.
   */
  public async embedWithRetry(
    text: string,
    maxRetries = 3
  ): Promise<EmbeddingVector> {
    const attempts = Math.max(0, Math.floor(maxRetries));
    let lastError: unknown;

    for (let attempt = 0; attempt <= attempts; attempt += 1) {
      try {
        return await this.embed(text);
      } catch (error) {
        lastError = error;
        if (attempt >= attempts || !GeminiEmbeddingClient.isRetryableError(error)) {
          throw error;
        }
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
        await GeminiEmbeddingClient.sleep(delayMs);
      }
    }

    throw lastError;
  }

  private getOrCreateClient(): GoogleGenAI {
    const envKey = process.env.GEMINI_API_KEY?.trim() || null;
    const effectiveKey = this._apiKey ?? envKey;

    if (!effectiveKey) {
      throw new EmbeddingServiceError(
        "GEMINI_API_KEY environment variable is not configured.",
        "MISSING_API_KEY"
      );
    }

    if (this._apiKey !== effectiveKey) {
      this._apiKey = effectiveKey;
      this._client = null;
    }

    if (!this._client) {
      this._client = new GoogleGenAI({ apiKey: effectiveKey });
    }

    return this._client;
  }

  private static parseEnvTimeoutMs(): number {
    const raw = process.env.GEMINI_EMBEDDING_TIMEOUT_MS;
    if (!raw) {
      return DEFAULT_EMBEDDING_TIMEOUT_MS;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0
      ? Math.floor(parsed)
      : DEFAULT_EMBEDDING_TIMEOUT_MS;
  }

  private static validateTimeoutMs(value: number): number {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("timeoutMs must be a positive finite number.");
    }
    return Math.floor(value);
  }

  private static isRetryableError(error: unknown): boolean {
    if (!(error instanceof EmbeddingServiceError)) {
      return false;
    }
    if (error.code === "TIMEOUT") {
      return true;
    }
    if (error.code !== "API_ERROR") {
      return false;
    }
    const msg = error.message.toLowerCase();
    return (
      msg.includes("429") ||
      msg.includes("rate limit") ||
      msg.includes("quota") ||
      msg.includes("500") ||
      msg.includes("502") ||
      msg.includes("503") ||
      msg.includes("504") ||
      msg.includes("unavailable")
    );
  }

  private static sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
