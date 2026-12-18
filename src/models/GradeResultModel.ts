import type { GradeCumulativeResponse } from "@/lib/types";

/**
 * Value object encapsulating the semantic grading verdict for a single user
 * submission.
 */
export class GradeResultModel {
  private _isCorrect: boolean = false;
  private _score: number = 0;
  private _threshold: number = 0;
  private _workedSolutionMarkdown: string = "";

  /**
   * Initializes a `GradeResultModel`.
   */
  constructor(
    isCorrect: boolean,
    score: number,
    threshold: number,
    workedSolutionMarkdown: string
  ) {
    this.isCorrect = isCorrect;
    this.score = score;
    this.threshold = threshold;
    this.workedSolutionMarkdown = workedSolutionMarkdown;
  }

  get isCorrect(): boolean {
    return this._isCorrect;
  }

  set isCorrect(value: boolean) {
    this._isCorrect = Boolean(value);
  }

  get score(): number {
    return this._score;
  }

  set score(value: number) {
    if (!Number.isFinite(value) || value < -1 || value > 1) {
      throw new Error(
        "GradeResultModel score must be a finite number in [-1, 1]."
      );
    }
    this._score = value;
  }

  get threshold(): number {
    return this._threshold;
  }

  set threshold(value: number) {
    if (!Number.isFinite(value) || value < -1 || value > 1) {
      throw new Error(
        "GradeResultModel threshold must be a finite number in [-1, 1]."
      );
    }
    this._threshold = value;
  }

  get workedSolutionMarkdown(): string {
    return this._workedSolutionMarkdown;
  }

  set workedSolutionMarkdown(value: string) {
    this._workedSolutionMarkdown = value;
  }

  /**
   * Serializes directly to `GradeCumulativeResponse`.
   */
  toCumulativeResponseDTO(): GradeCumulativeResponse {
    return {
      isCorrect: this._isCorrect,
      score: this._score,
      threshold: this._threshold,
      workedSolutionMarkdown: this._workedSolutionMarkdown,
    };
  }
}
