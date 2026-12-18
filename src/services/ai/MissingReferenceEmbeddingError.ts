/**
 * Typed domain error thrown when a reference row in PostgreSQL is missing its
 * precomputed pgvector embedding array.
 */
export class MissingReferenceEmbeddingError extends Error {
  private _referenceLabel?: string;

  constructor(message: string, referenceLabel?: string) {
    super(message);
    this.name = "MissingReferenceEmbeddingError";
    this._referenceLabel = referenceLabel;
  }

  public get referenceLabel(): string | undefined {
    return this._referenceLabel;
  }
}
