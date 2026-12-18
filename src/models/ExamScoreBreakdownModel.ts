import type { ExamScoreBreakdown } from "@/lib/types";
import type { ExamAttemptModel } from "./ExamAttemptModel";

/**
 * Value object that calculates and stores exam accuracy statistics (`total`,
 * `correct`, `incorrect`, `scorePercent`) from a collection of
 * `ExamAttemptModel` records.
 */
export class ExamScoreBreakdownModel {
  private _total: number = 0;
  private _correct: number = 0;
  private _incorrect: number = 0;
  private _scorePercent: number = 0;

  /**
   * Initializes breakdown counters.
   */
  constructor(
    total: number,
    correct: number,
    incorrect: number,
    scorePercent: number
  ) {
    this.total = total;
    this.correct = correct;
    this.incorrect = incorrect;
    this.scorePercent = scorePercent;
  }

  get total(): number {
    return this._total;
  }

  set total(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ExamScoreBreakdownModel total must be a non-negative integer."
      );
    }
    this._total = value;
  }

  get correct(): number {
    return this._correct;
  }

  set correct(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ExamScoreBreakdownModel correct must be a non-negative integer."
      );
    }
    this._correct = value;
  }

  get incorrect(): number {
    return this._incorrect;
  }

  set incorrect(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ExamScoreBreakdownModel incorrect must be a non-negative integer."
      );
    }
    this._incorrect = value;
  }

  get scorePercent(): number {
    return this._scorePercent;
  }

  set scorePercent(value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      throw new Error(
        "ExamScoreBreakdownModel scorePercent must be an integer between 0 and 100."
      );
    }
    this._scorePercent = value;
  }

  /**
   * Computes `total`, `correct`, `incorrect`, and rounded `scorePercent` from
   * deduplicated exam attempts (keeping the latest attempt per `questionId`).
   */
  static fromAttempts(attempts: ExamAttemptModel[]): ExamScoreBreakdownModel {
    const latestByQuestion = new Map<number, ExamAttemptModel>();

    for (const attempt of attempts) {
      const existing = latestByQuestion.get(attempt.questionId);
      if (!existing) {
        latestByQuestion.set(attempt.questionId, attempt);
        continue;
      }

      if (
        existing.createdAt &&
        attempt.createdAt &&
        attempt.createdAt.getTime() < existing.createdAt.getTime()
      ) {
        continue;
      }

      latestByQuestion.set(attempt.questionId, attempt);
    }

    const total = latestByQuestion.size;
    let correct = 0;
    for (const attempt of latestByQuestion.values()) {
      if (attempt.isCorrect) {
        correct += 1;
      }
    }

    const incorrect = total - correct;
    const scorePercent = total > 0 ? Math.round((correct / total) * 100) : 0;

    return new ExamScoreBreakdownModel(total, correct, incorrect, scorePercent);
  }

  /**
   * Serializes to `ExamScoreBreakdown`.
   */
  toDTO(): ExamScoreBreakdown {
    return {
      total: this._total,
      correct: this._correct,
      incorrect: this._incorrect,
      scorePercent: this._scorePercent,
    };
  }
}
