/**
 * Initialization parameters for constructing an `ExamAttemptModel`.
 */
export interface ExamAttemptModelInit {
  id?: number | null;
  examChapterNumber: number;
  questionId: number;
  userAnswer: string;
  similarityScore: number;
  isCorrect: boolean;
  originChapterNumber: number;
  createdAt?: Date | null;
}

/**
 * Represents a single graded submission for an exam question (chapter exam or
 * cumulative exam sentinel `0`).
 */
export class ExamAttemptModel {
  private _id: number | null = null;
  private _examChapterNumber: number = 0;
  private _questionId: number = 1;
  private _userAnswer: string = "";
  private _similarityScore: number = 0;
  private _isCorrect: boolean = false;
  private _originChapterNumber: number = 1;
  private _createdAt: Date | null = null;

  /**
   * Initializes an `ExamAttemptModel`.
   */
  constructor(params: ExamAttemptModelInit) {
    this.id = params.id ?? null;
    this.examChapterNumber = params.examChapterNumber;
    this.questionId = params.questionId;
    this.userAnswer = params.userAnswer;
    this.similarityScore = params.similarityScore;
    this.isCorrect = params.isCorrect;
    this.originChapterNumber = params.originChapterNumber;
    this.createdAt = params.createdAt ?? null;
  }

  get id(): number | null {
    return this._id;
  }

  set id(value: number | null) {
    if (value !== null && (!Number.isInteger(value) || value <= 0)) {
      throw new Error("ExamAttemptModel id must be null or a positive integer.");
    }
    this._id = value;
  }

  get examChapterNumber(): number {
    return this._examChapterNumber;
  }

  set examChapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ExamAttemptModel examChapterNumber must be a non-negative integer."
      );
    }
    this._examChapterNumber = value;
  }

  get questionId(): number {
    return this._questionId;
  }

  set questionId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ExamAttemptModel questionId must be a positive integer.");
    }
    this._questionId = value;
  }

  get userAnswer(): string {
    return this._userAnswer;
  }

  set userAnswer(value: string) {
    this._userAnswer = value;
  }

  get similarityScore(): number {
    return this._similarityScore;
  }

  set similarityScore(value: number) {
    if (!Number.isFinite(value) || value < -1 || value > 1) {
      throw new Error(
        "ExamAttemptModel similarityScore must be a finite number in [-1, 1]."
      );
    }
    this._similarityScore = value;
  }

  get isCorrect(): boolean {
    return this._isCorrect;
  }

  set isCorrect(value: boolean) {
    this._isCorrect = Boolean(value);
  }

  get originChapterNumber(): number {
    return this._originChapterNumber;
  }

  set originChapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(
        "ExamAttemptModel originChapterNumber must be an integer >= 1."
      );
    }
    this._originChapterNumber = value;
  }

  get createdAt(): Date | null {
    return this._createdAt;
  }

  set createdAt(value: Date | null) {
    this._createdAt = value;
  }

  /**
   * Returns `true` when `originChapterNumber < examChapterNumber`.
   */
  isCarryoverAttempt(): boolean {
    return this._originChapterNumber < this._examChapterNumber;
  }
}
