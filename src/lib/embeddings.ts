import { GoogleGenAI } from "@google/genai";

export type EmbeddingErrorCode =
  | "MISSING_API_KEY"
  | "TIMEOUT"
  | "API_ERROR"
  | "INVALID_RESPONSE";

/**
 * Typed error raised when the Gemini embedding service cannot produce a vector.
 */
export class EmbeddingServiceError extends Error {
  public readonly code: EmbeddingErrorCode;
  public readonly cause?: unknown;

  constructor(message: string, code: EmbeddingErrorCode, cause?: unknown) {
    super(message);
    this.name = "EmbeddingServiceError";
    this.code = code;
    this.cause = cause;
  }
}

const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
const DEFAULT_EMBEDDING_TIMEOUT_MS = 15_000;

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new EmbeddingServiceError(
      "GEMINI_API_KEY environment variable is not configured.",
      "MISSING_API_KEY"
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

function getEmbeddingTimeoutMs(): number {
  const raw = process.env.GEMINI_EMBEDDING_TIMEOUT_MS;
  if (!raw) return DEFAULT_EMBEDDING_TIMEOUT_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_EMBEDDING_TIMEOUT_MS;
}

/**
 * Computes a Gemini text embedding vector for the supplied input string.
 */
export async function getEmbedding(text: string): Promise<Float32Array> {
  const client = getGenAIClient();
  const model =
    process.env.GEMINI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const timeoutMs = getEmbeddingTimeoutMs();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await client.models.embedContent({
      model,
      contents: text,
      config: {
        abortSignal: controller.signal,
        httpOptions: {
          timeout: timeoutMs,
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

    return new Float32Array(values);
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
        `Gemini embedding request timed out after ${timeoutMs}ms.`,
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
 * Serializes a Float32Array into a Node.js Buffer for SQLite BLOB storage.
 */
export function float32ToBuffer(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

/**
 * Deserializes a SQLite BLOB (Buffer or Uint8Array) back into a Float32Array.
 * Copies into a 4-byte aligned buffer when byteOffset is unaligned.
 */
export function bufferToFloat32(buf: Buffer | Uint8Array): Float32Array {
  if (buf.byteLength % Float32Array.BYTES_PER_ELEMENT !== 0) {
    throw new Error(
      `Invalid Float32Array byte length: ${buf.byteLength} is not a multiple of ${Float32Array.BYTES_PER_ELEMENT}.`
    );
  }

  const length = buf.byteLength / Float32Array.BYTES_PER_ELEMENT;
  if (buf.byteOffset % Float32Array.BYTES_PER_ELEMENT === 0) {
    return new Float32Array(buf.buffer, buf.byteOffset, length);
  }

  const aligned = new Uint8Array(buf.byteLength);
  aligned.set(buf);
  return new Float32Array(aligned.buffer);
}

/**
 * Computes cosine similarity between two embedding vectors in [-1, 1].
 * Accepts both Float32Array and number[] (e.g., from pgvector).
 * Returns 0 if either vector has zero norm.
 */
export function cosineSimilarity(
  a: ArrayLike<number>,
  b: ArrayLike<number>
): number {
  if (a.length !== b.length) {
    throw new Error(
      `Embedding dimension mismatch: expected ${b.length}, received ${a.length}.`
    );
  }

  if (a.length === 0) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(-1, Math.min(1, similarity));
}

/**
 * Returns true when an answer is empty or contains only whitespace.
 */
export function isBlankAnswer(answer: string): boolean {
  return answer.trim().length === 0;
}
