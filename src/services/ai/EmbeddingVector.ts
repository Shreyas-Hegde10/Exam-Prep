/**
 * Value object wrapping a 3072-dimensional embedding vector (`Float32Array`).
 * Encapsulates conversion to/from `pgvector`-compatible `number[]` arrays and
 * cosine similarity computation.
 */
export class EmbeddingVector {
  private _values: Float32Array;

  /**
   * Constructs an EmbeddingVector from a Float32Array or number array (e.g., from pgvector).
   */
  constructor(values: ArrayLike<number>) {
    const floatArray =
      values instanceof Float32Array ? values : Float32Array.from(values);
    this._values = EmbeddingVector.validateValues(floatArray);
  }

  public get values(): Float32Array {
    return this._values;
  }

  public set values(value: Float32Array) {
    this._values = EmbeddingVector.validateValues(value);
  }

  /**
   * Returns the dimensionality of the embedding vector (3072 for gemini-embedding-001).
   */
  public get dimensions(): number {
    return this._values.length;
  }

  /**
   * Converts the underlying Float32Array into a standard number[] for Drizzle pgvector persistence.
   */
  public toNumberArray(): number[] {
    return Array.from(this._values);
  }

  /**
   * Computes cosine similarity between this vector and another, clamped to [-1, 1].
   * Throws an Error on dimension mismatch; returns 0 if either vector has zero norm.
   */
  public cosineSimilarity(other: EmbeddingVector): number {
    const a = this._values;
    const b = other.values;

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
   * Factory helper constructing an EmbeddingVector from a pgvector number[] or Float32Array.
   */
  public static fromArray(values: ArrayLike<number>): EmbeddingVector {
    return new EmbeddingVector(values);
  }

  private static validateValues(value: Float32Array): Float32Array {
    if (!(value instanceof Float32Array) || value.length === 0) {
      throw new Error("EmbeddingVector requires a non-empty Float32Array.");
    }
    return value;
  }
}
