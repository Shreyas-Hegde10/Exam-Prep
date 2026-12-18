import { GradeResultModel } from "@/models/GradeResultModel";
import { EmbeddingVector } from "./EmbeddingVector";
import { GeminiEmbeddingClient } from "./GeminiEmbeddingClient";
import { MissingReferenceEmbeddingError } from "./MissingReferenceEmbeddingError";

export const DEFAULT_FLASHCARD_THRESHOLD = 0.78;
export const DEFAULT_EXAM_THRESHOLD = 0.75;

/**
 * Grades free-response student answers against precomputed `pgvector` reference
 * embeddings using cosine similarity and configurable pass thresholds for
 * flashcards and exams.
 */
export class SemanticGrader {
  private _embeddingClient: GeminiEmbeddingClient;
  private _flashcardThreshold: number;
  private _examThreshold: number;

  /**
   * Initializes the grader with its embedding client and env-backed similarity thresholds.
   */
  constructor(
    embeddingClient: GeminiEmbeddingClient,
    flashcardThreshold?: number,
    examThreshold?: number
  ) {
    this._embeddingClient = embeddingClient;
    this._flashcardThreshold = SemanticGrader.validateThreshold(
      flashcardThreshold ??
        SemanticGrader.readEnvThreshold(
          "FLASHCARD_SIMILARITY_THRESHOLD",
          DEFAULT_FLASHCARD_THRESHOLD
        ),
      "flashcardThreshold"
    );
    this._examThreshold = SemanticGrader.validateThreshold(
      examThreshold ??
        SemanticGrader.readEnvThreshold(
          "EXAM_SIMILARITY_THRESHOLD",
          DEFAULT_EXAM_THRESHOLD
        ),
      "examThreshold"
    );
  }

  public get embeddingClient(): GeminiEmbeddingClient {
    return this._embeddingClient;
  }

  public set embeddingClient(client: GeminiEmbeddingClient) {
    this._embeddingClient = client;
  }

  public get flashcardThreshold(): number {
    return this._flashcardThreshold;
  }

  public set flashcardThreshold(value: number) {
    this._flashcardThreshold = SemanticGrader.validateThreshold(
      value,
      "flashcardThreshold"
    );
  }

  public get examThreshold(): number {
    return this._examThreshold;
  }

  public set examThreshold(value: number) {
    this._examThreshold = SemanticGrader.validateThreshold(
      value,
      "examThreshold"
    );
  }

  /**
   * Returns true if the supplied answer is empty or contains only whitespace.
   */
  public isBlankAnswer(answer: string): boolean {
    return answer.trim().length === 0;
  }

  /**
   * Short-circuits blank answers without calling Gemini; throws
   * MissingReferenceEmbeddingError if the pgvector array is missing/empty;
   * otherwise embeds the answer, computes cosine similarity via EmbeddingVector,
   * and returns a GradeResultModel.
   */
  public async gradeAgainstEmbedding(
    userAnswer: string,
    acceptedEmbedding: number[] | Float32Array | null,
    threshold: number,
    workedSolutionMarkdown: string
  ): Promise<GradeResultModel> {
    if (this.isBlankAnswer(userAnswer)) {
      return new GradeResultModel(false, 0, threshold, workedSolutionMarkdown);
    }

    if (!acceptedEmbedding || acceptedEmbedding.length === 0) {
      throw new MissingReferenceEmbeddingError(
        "Missing precomputed accepted_embedding in database. Run db:seed first."
      );
    }

    const userVector = await this._embeddingClient.embed(userAnswer);
    const referenceVector = EmbeddingVector.fromArray(acceptedEmbedding);
    const score = userVector.cosineSimilarity(referenceVector);

    return new GradeResultModel(
      score >= threshold,
      score,
      threshold,
      workedSolutionMarkdown
    );
  }

  /**
   * Convenience wrapper grading a flashcard submission with the configured flashcard threshold.
   */
  public async gradeFlashcard(
    userAnswer: string,
    acceptedEmbedding: number[] | Float32Array | null,
    workedSolutionMarkdown: string
  ): Promise<GradeResultModel> {
    return this.gradeAgainstEmbedding(
      userAnswer,
      acceptedEmbedding,
      this._flashcardThreshold,
      workedSolutionMarkdown
    );
  }

  /**
   * Convenience wrapper grading an exam submission with the configured exam threshold.
   */
  public async gradeExam(
    userAnswer: string,
    acceptedEmbedding: number[] | Float32Array | null,
    workedSolutionMarkdown: string
  ): Promise<GradeResultModel> {
    return this.gradeAgainstEmbedding(
      userAnswer,
      acceptedEmbedding,
      this._examThreshold,
      workedSolutionMarkdown
    );
  }

  private static validateThreshold(value: number, name: string): number {
    if (!Number.isFinite(value) || value < -1 || value > 1) {
      throw new Error(`${name} must be a finite number in [-1, 1].`);
    }
    return value;
  }

  private static readEnvThreshold(
    envKey: "FLASHCARD_SIMILARITY_THRESHOLD" | "EXAM_SIMILARITY_THRESHOLD",
    fallback: number
  ): number {
    const raw = process.env[envKey];
    if (!raw) {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < -1 || parsed > 1) {
      return fallback;
    }
    return parsed;
  }
}
