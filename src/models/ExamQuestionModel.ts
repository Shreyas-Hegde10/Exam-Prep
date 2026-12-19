import type {
  CumulativeExamQuestionItem,
  ExamQuestionItem,
} from "@/lib/types";
import type { MediaItemModel } from "./MediaItemModel";

/**
 * Initialization parameters for constructing an `ExamQuestionModel`.
 */
export interface ExamQuestionModelInit {
  id: number;
  chapterId: number;
  courseId?: number;
  orderIndex: number;
  slug: string;
  promptMarkdown: string;
  media?: MediaItemModel[];
  acceptedAnswer: string;
  acceptedEmbedding?: number[] | null;
  workedSolutionMarkdown: string;
  originChapterNumber: number;
  isCarryover?: boolean;
  chapterTitle?: string;
  topicSection?: string;
}

/**
 * Represents a sample exam question, supporting both chapter-level exam
 * delivery (with carry-over badge metadata) and cumulative final exam delivery
 * (with chapter title and 90-minute topic section classification), backed by a
 * 3072-dimensional `pgvector` embedding.
 */
export class ExamQuestionModel {
  private _id: number = 1;
  private _chapterId: number = 1;
  private _courseId: number = 1;
  private _orderIndex: number = 0;
  private _slug: string = "";
  private _promptMarkdown: string = "";
  private _media: MediaItemModel[] = [];
  private _acceptedAnswer: string = "";
  private _acceptedEmbedding: number[] | null = null;
  private _workedSolutionMarkdown: string = "";
  private _originChapterNumber: number = 1;
  private _isCarryover: boolean = false;
  private _chapterTitle: string = "";
  private _topicSection: string = "";

  /**
   * Initializes an `ExamQuestionModel`.
   */
  constructor(params: ExamQuestionModelInit) {
    this.id = params.id;
    this.chapterId = params.chapterId;
    this.courseId = params.courseId ?? 1;
    this.orderIndex = params.orderIndex;
    this.slug = params.slug;
    this.promptMarkdown = params.promptMarkdown;
    this.media = params.media ?? [];
    this.acceptedAnswer = params.acceptedAnswer;
    this.acceptedEmbedding = params.acceptedEmbedding ?? null;
    this.workedSolutionMarkdown = params.workedSolutionMarkdown;
    this.originChapterNumber = params.originChapterNumber;
    this.isCarryover = params.isCarryover ?? false;
    this.chapterTitle = params.chapterTitle ?? "";
    this.topicSection = params.topicSection ?? "";
  }

  get id(): number {
    return this._id;
  }

  set id(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ExamQuestionModel id must be a positive integer.");
    }
    this._id = value;
  }

  get chapterId(): number {
    return this._chapterId;
  }

  set chapterId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ExamQuestionModel chapterId must be a positive integer.");
    }
    this._chapterId = value;
  }

  get courseId(): number {
    return this._courseId;
  }

  set courseId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("ExamQuestionModel courseId must be a positive integer.");
    }
    this._courseId = value;
  }

  get orderIndex(): number {
    return this._orderIndex;
  }

  set orderIndex(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "ExamQuestionModel orderIndex must be a non-negative integer."
      );
    }
    this._orderIndex = value;
  }

  get slug(): string {
    return this._slug;
  }

  set slug(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("ExamQuestionModel slug must be a non-empty string.");
    }
    this._slug = trimmed;
  }

  get promptMarkdown(): string {
    return this._promptMarkdown;
  }

  set promptMarkdown(value: string) {
    this._promptMarkdown = value;
  }

  get media(): MediaItemModel[] {
    return this._media;
  }

  set media(value: MediaItemModel[]) {
    this._media = value;
  }

  get acceptedAnswer(): string {
    return this._acceptedAnswer;
  }

  set acceptedAnswer(value: string) {
    this._acceptedAnswer = value;
  }

  get acceptedEmbedding(): number[] | null {
    return this._acceptedEmbedding;
  }

  set acceptedEmbedding(value: number[] | null) {
    this._acceptedEmbedding = value;
  }

  get workedSolutionMarkdown(): string {
    return this._workedSolutionMarkdown;
  }

  set workedSolutionMarkdown(value: string) {
    this._workedSolutionMarkdown = value;
  }

  get originChapterNumber(): number {
    return this._originChapterNumber;
  }

  set originChapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(
        "ExamQuestionModel originChapterNumber must be an integer >= 1."
      );
    }
    this._originChapterNumber = value;
  }

  get isCarryover(): boolean {
    return this._isCarryover;
  }

  set isCarryover(value: boolean) {
    this._isCarryover = Boolean(value);
  }

  get chapterTitle(): string {
    return this._chapterTitle;
  }

  set chapterTitle(value: string) {
    this._chapterTitle = value;
  }

  get topicSection(): string {
    return this._topicSection;
  }

  set topicSection(value: string) {
    this._topicSection = value;
  }

  /**
   * Returns `"Previous question from Chapter#<originChapterNumber>"` when
   * `isCarryover` is `true`, otherwise `null`.
   */
  getCarryoverBadgeText(): string | null {
    if (!this._isCarryover) {
      return null;
    }
    return `Previous question from Chapter#${this._originChapterNumber}`;
  }

  /**
   * Extracts a clean single-line heading from the first line of
   * `promptMarkdown` (stripping bold `**` markers), falling back to `slug`.
   */
  extractHeading(): string {
    const firstLine = this._promptMarkdown
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0);

    if (!firstLine) {
      return this._slug;
    }

    const cleaned = firstLine.replace(/\*\*/g, "").trim();
    return cleaned || this._slug;
  }

  /**
   * Serializes into a chapter exam DTO (excluding reference answer/embedding).
   */
  toExamQuestionDTO(): ExamQuestionItem {
    return {
      id: this._id,
      chapterId: this._chapterId,
      orderIndex: this._orderIndex,
      slug: this._slug,
      promptMarkdown: this._promptMarkdown,
      media: this._media.map((item) => item.toDTO()),
      workedSolutionMarkdown: this._workedSolutionMarkdown,
      isCarryover: this._isCarryover,
      originChapterNumber: this._originChapterNumber,
      carryoverBadgeText: this.getCarryoverBadgeText(),
    };
  }

  /**
   * Serializes into a cumulative final exam DTO.
   */
  toCumulativeExamQuestionDTO(): CumulativeExamQuestionItem {
    return {
      id: this._id,
      chapterId: this._chapterId,
      orderIndex: this._orderIndex,
      slug: this._slug,
      promptMarkdown: this._promptMarkdown,
      media: this._media.map((item) => item.toDTO()),
      workedSolutionMarkdown: this._workedSolutionMarkdown,
      originChapterNumber: this._originChapterNumber,
      chapterTitle: this._chapterTitle,
      topicSection: this._topicSection,
    };
  }
}
