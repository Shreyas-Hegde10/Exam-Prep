import {
  EmbeddingServiceError,
  EmbeddingVector,
  GeminiEmbeddingClient,
  type EmbeddingErrorCode,
} from "@/services/ai";

export { EmbeddingServiceError, type EmbeddingErrorCode };

const defaultClient = new GeminiEmbeddingClient();

/**
 * Computes a Gemini text embedding vector for the supplied input string.
 * Delegates to `GeminiEmbeddingClient`.
 */
export async function getEmbedding(text: string): Promise<Float32Array> {
  const vector = await defaultClient.embed(text);
  return vector.values;
}

/**
 * Serializes a Float32Array into a Node.js Buffer for binary BLOB storage.
 */
export function float32ToBuffer(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

/**
 * Deserializes a binary BLOB (Buffer or Uint8Array) back into a Float32Array.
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
 * Delegates to `EmbeddingVector.cosineSimilarity`.
 */
export function cosineSimilarity(
  a: ArrayLike<number>,
  b: ArrayLike<number>
): number {
  if (a.length === 0 && b.length === 0) {
    return 0;
  }
  if (a.length !== b.length) {
    throw new Error(
      `Embedding dimension mismatch: expected ${b.length}, received ${a.length}.`
    );
  }
  return EmbeddingVector.fromArray(a).cosineSimilarity(
    EmbeddingVector.fromArray(b)
  );
}

/**
 * Returns true when an answer is empty or contains only whitespace.
 */
export function isBlankAnswer(answer: string): boolean {
  return answer.trim().length === 0;
}
