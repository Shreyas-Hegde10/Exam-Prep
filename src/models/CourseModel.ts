import type { Course } from "@/db/schema";
import type { ChapterSummary, CourseMeta, CourseSummary } from "@/lib/types";

/**
 * Initialization parameters for constructing a `CourseModel`.
 */
export interface CourseModelInit {
  id: number;
  slug: string;
  code: string;
  title: string;
  description: string;
  hasCumulativeExam: boolean;
  unlockAllChapters: boolean;
  unlockAllExams: boolean;
  displayOrder: number;
}

/**
 * Represents a course in the multi-course study portal along with its
 * progression/unlock policy flags and ordering metadata.
 */
export class CourseModel {
  private _id: number = 1;
  private _slug: string = "";
  private _code: string = "";
  private _title: string = "";
  private _description: string = "";
  private _hasCumulativeExam: boolean = false;
  private _unlockAllChapters: boolean = false;
  private _unlockAllExams: boolean = false;
  private _displayOrder: number = 0;

  /**
   * Constructs a `CourseModel` from structured course metadata.
   */
  constructor(params: CourseModelInit) {
    this.id = params.id;
    this.slug = params.slug;
    this.code = params.code;
    this.title = params.title;
    this.description = params.description;
    this.hasCumulativeExam = params.hasCumulativeExam;
    this.unlockAllChapters = params.unlockAllChapters;
    this.unlockAllExams = params.unlockAllExams;
    this.displayOrder = params.displayOrder;
  }

  get id(): number {
    return this._id;
  }

  set id(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("CourseModel id must be a positive integer.");
    }
    this._id = value;
  }

  get slug(): string {
    return this._slug;
  }

  set slug(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("CourseModel slug must be a non-empty string.");
    }
    this._slug = trimmed;
  }

  get code(): string {
    return this._code;
  }

  set code(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("CourseModel code must be a non-empty string.");
    }
    this._code = trimmed;
  }

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("CourseModel title must be a non-empty string.");
    }
    this._title = trimmed;
  }

  get description(): string {
    return this._description;
  }

  set description(value: string) {
    this._description = value.trim();
  }

  get hasCumulativeExam(): boolean {
    return this._hasCumulativeExam;
  }

  set hasCumulativeExam(value: boolean) {
    this._hasCumulativeExam = Boolean(value);
  }

  get unlockAllChapters(): boolean {
    return this._unlockAllChapters;
  }

  set unlockAllChapters(value: boolean) {
    this._unlockAllChapters = Boolean(value);
  }

  get unlockAllExams(): boolean {
    return this._unlockAllExams;
  }

  set unlockAllExams(value: boolean) {
    this._unlockAllExams = Boolean(value);
  }

  get displayOrder(): number {
    return this._displayOrder;
  }

  set displayOrder(value: number) {
    if (!Number.isInteger(value)) {
      throw new Error("CourseModel displayOrder must be an integer.");
    }
    this._displayOrder = value;
  }

  /**
   * Serializes core course metadata for API responses.
   */
  toMetaDTO(): CourseMeta {
    return {
      id: this._id,
      slug: this._slug,
      code: this._code,
      title: this._title,
      description: this._description,
      hasCumulativeExam: this._hasCumulativeExam,
      unlockAllChapters: this._unlockAllChapters,
      unlockAllExams: this._unlockAllExams,
      displayOrder: this._displayOrder,
    };
  }

  /**
   * Serializes course metadata paired with its chapter summaries.
   */
  toSummaryDTO(chapters: ChapterSummary[]): CourseSummary {
    return {
      ...this.toMetaDTO(),
      chapters,
    };
  }

  /**
   * Maps a Drizzle PostgreSQL `courses` row into a `CourseModel`.
   */
  static fromRow(row: Course): CourseModel {
    return new CourseModel({
      id: row.id,
      slug: row.slug,
      code: row.code,
      title: row.title,
      description: row.description,
      hasCumulativeExam: row.hasCumulativeExam,
      unlockAllChapters: row.unlockAllChapters,
      unlockAllExams: row.unlockAllExams,
      displayOrder: row.displayOrder,
    });
  }
}
