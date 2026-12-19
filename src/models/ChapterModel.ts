import type { Chapter, UserChapterProgress } from "@/db/schema";
import type { ChapterMeta, ChapterSummary } from "@/lib/types";
import type { CourseModel } from "./CourseModel";

/**
 * Initialization parameters for constructing a `ChapterModel`.
 */
export interface ChapterModelInit {
  id: number;
  courseId?: number;
  courseSlug?: string;
  chapterNumber: number;
  title: string;
  isUnlocked: boolean;
  examUnlocked?: boolean;
  flashcardsMastered: boolean;
  examCompleted: boolean;
  totalFlashcards?: number;
  masteredFlashcards?: number;
  totalExamQuestions?: number;
  examScorePercent?: number | null;
}

/**
 * Represents a course chapter along with its native PostgreSQL boolean
 * progression flags (unlock status, exam unlock status, flashcard mastery,
 * exam completion) and optional aggregate dashboard statistics.
 */
export class ChapterModel {
  private _id: number = 1;
  private _courseId: number = 1;
  private _courseSlug: string = "2ga3";
  private _chapterNumber: number = 1;
  private _title: string = "";
  private _isUnlocked: boolean = false;
  private _examUnlocked: boolean = false;
  private _flashcardsMastered: boolean = false;
  private _examCompleted: boolean = false;
  private _totalFlashcards: number = 0;
  private _masteredFlashcards: number = 0;
  private _totalExamQuestions: number = 0;
  private _examScorePercent: number | null = null;

  /**
   * Constructs a `ChapterModel` from structured chapter data.
   */
  constructor(params: ChapterModelInit) {
    this.id = params.id;
    this.courseId = params.courseId ?? 1;
    this.courseSlug = params.courseSlug ?? "2ga3";
    this.chapterNumber = params.chapterNumber;
    this.title = params.title;
    this.isUnlocked = params.isUnlocked;
    this.examUnlocked = params.examUnlocked ?? false;
    this.flashcardsMastered = params.flashcardsMastered;
    this.examCompleted = params.examCompleted;
    this.totalFlashcards = params.totalFlashcards ?? 0;
    this.masteredFlashcards = params.masteredFlashcards ?? 0;
    this.totalExamQuestions = params.totalExamQuestions ?? 0;
    this.examScorePercent = params.examScorePercent ?? null;
  }

  get id(): number {
    return this._id;
  }

  set id(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ChapterModel id must be a positive integer.");
    }
    this._id = value;
  }

  get courseId(): number {
    return this._courseId;
  }

  set courseId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ChapterModel courseId must be a positive integer.");
    }
    this._courseId = value;
  }

  get courseSlug(): string {
    return this._courseSlug;
  }

  set courseSlug(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("ChapterModel courseSlug must be a non-empty string.");
    }
    this._courseSlug = trimmed;
  }

  get chapterNumber(): number {
    return this._chapterNumber;
  }

  set chapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error("ChapterModel chapterNumber must be an integer >= 1.");
    }
    this._chapterNumber = value;
  }

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("ChapterModel title must be a non-empty string.");
    }
    this._title = trimmed;
  }

  get isUnlocked(): boolean {
    return this._isUnlocked;
  }

  set isUnlocked(value: boolean) {
    this._isUnlocked = Boolean(value);
  }

  get examUnlocked(): boolean {
    return this._examUnlocked;
  }

  set examUnlocked(value: boolean) {
    this._examUnlocked = Boolean(value);
  }

  get flashcardsMastered(): boolean {
    return this._flashcardsMastered;
  }

  set flashcardsMastered(value: boolean) {
    this._flashcardsMastered = Boolean(value);
  }

  get examCompleted(): boolean {
    return this._examCompleted;
  }

  set examCompleted(value: boolean) {
    this._examCompleted = Boolean(value);
  }

  get totalFlashcards(): number {
    return this._totalFlashcards;
  }

  set totalFlashcards(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ChapterModel totalFlashcards must be a non-negative integer."
      );
    }
    this._totalFlashcards = value;
  }

  get masteredFlashcards(): number {
    return this._masteredFlashcards;
  }

  set masteredFlashcards(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ChapterModel masteredFlashcards must be a non-negative integer."
      );
    }
    this._masteredFlashcards = value;
  }

  get totalExamQuestions(): number {
    return this._totalExamQuestions;
  }

  set totalExamQuestions(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ChapterModel totalExamQuestions must be a non-negative integer."
      );
    }
    this._totalExamQuestions = value;
  }

  get examScorePercent(): number | null {
    return this._examScorePercent;
  }

  set examScorePercent(value: number | null) {
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100)) {
      throw new Error(
        "ChapterModel examScorePercent must be null or a number between 0 and 100."
      );
    }
    this._examScorePercent = value;
  }

  /**
   * Returns `true` if the chapter is unlocked and the exam is unlocked (either
   * by course policy, flashcard mastery, or prior exam completion).
   */
  canStartExam(): boolean {
    return (
      this._isUnlocked &&
      (this._examUnlocked || this._flashcardsMastered || this._examCompleted)
    );
  }

  /**
   * Computes the syllabus badge label (`"Completed - XX%"`, `"Ready"`, or
   * `"Locked"`) and Tailwind tone classes.
   */
  getExamStatusDisplay(): { label: string; toneClass: string } {
    if (this._examCompleted) {
      const scoreText =
        this._examScorePercent !== null ? `${this._examScorePercent}%` : "0%";
      return {
        label: `Completed - ${scoreText}`,
        toneClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    }

    if (this._examUnlocked || this._flashcardsMastered) {
      return {
        label: "Ready",
        toneClass: "border-sky-200 bg-sky-50 text-sky-900",
      };
    }

    return {
      label: "Locked",
      toneClass: "border-slate-200 bg-slate-100 text-slate-600",
    };
  }

  /**
   * Serializes core chapter metadata for workspace API responses.
   */
  toMetaDTO(): ChapterMeta {
    return {
      id: this._id,
      courseSlug: this._courseSlug,
      chapterNumber: this._chapterNumber,
      title: this._title,
      isUnlocked: this._isUnlocked,
      examUnlocked: this._examUnlocked,
      flashcardsMastered: this._flashcardsMastered,
      examCompleted: this._examCompleted,
    };
  }

  /**
   * Serializes full chapter metadata plus flashcard and exam statistics for
   * `GET /api/chapters`.
   */
  toSummaryDTO(): ChapterSummary {
    return {
      ...this.toMetaDTO(),
      totalFlashcards: this._totalFlashcards,
      masteredFlashcards: this._masteredFlashcards,
      totalExamQuestions: this._totalExamQuestions,
      examScorePercent: this._examScorePercent,
    };
  }

  /**
   * Maps a Drizzle PostgreSQL `chapters` row, optional per-user
   * `user_chapter_progress` row, and optional `CourseModel` policy into a
   * `ChapterModel`.
   */
  static fromRow(
    row: Chapter,
    progress?: UserChapterProgress | null,
    course?: CourseModel | null
  ): ChapterModel {
    const isUnlocked = course?.unlockAllChapters
      ? true
      : (progress?.isUnlocked ?? row.chapterNumber === 1);
    const examUnlocked = course?.unlockAllExams
      ? true
      : Boolean(progress?.flashcardsMastered || progress?.examCompleted);

    return new ChapterModel({
      id: row.id,
      courseId: row.courseId,
      courseSlug: course?.slug ?? "2ga3",
      chapterNumber: row.chapterNumber,
      title: row.title,
      isUnlocked,
      examUnlocked,
      flashcardsMastered: progress?.flashcardsMastered ?? false,
      examCompleted: progress?.examCompleted ?? false,
    });
  }
}
