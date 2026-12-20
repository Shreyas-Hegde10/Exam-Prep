import type { FlashcardItem, FlashcardStatus, QuestionType } from "@/lib/types";
import { McqQuestionHelper, type McqGradeOutcome } from "./McqQuestionHelper";
import type { MediaItemModel } from "./MediaItemModel";

/**
 * Initialization parameters for constructing a `MicroconceptModel`.
 */
export interface MicroconceptModelInit {
  id: number;
  chapterId: number;
  conceptTitle: string;
  slideRange?: string | null;
  orderIndex: number;
  slug: string;
  title: string;
  explanationMarkdown: string;
  examplesMarkdown: string;
  media?: MediaItemModel[];
  prompt: string;
  questionType?: QuestionType;
  mcqOptions?: string[];
  mcqCorrectIndices?: number[];
  mcqMultiSelect?: boolean;
  acceptedAnswer: string;
  acceptedEmbedding?: number[] | null;
  workedSolutionMarkdown: string;
  status?: FlashcardStatus;
  attemptsCount?: number;
  lastUserAnswer?: string | null;
  lastSimilarityScore?: number | null;
}

/**
 * Represents an individual flashcard/microconcept belonging to a chapter,
 * combining instructional content (explanation, examples, media), recall
 * prompt, 3072-dimensional `pgvector` reference embedding, worked solution,
 * and learner progress state.
 */
export class MicroconceptModel {
  private _id: number = 1;
  private _chapterId: number = 1;
  private _conceptTitle: string = "";
  private _slideRange: string | null = null;
  private _orderIndex: number = 0;
  private _slug: string = "";
  private _title: string = "";
  private _explanationMarkdown: string = "";
  private _examplesMarkdown: string = "";
  private _media: MediaItemModel[] = [];
  private _prompt: string = "";
  private _questionType: QuestionType = "short_answer";
  private _mcqOptions: string[] = [];
  private _mcqCorrectIndices: number[] = [];
  private _mcqMultiSelect: boolean = false;
  private _acceptedAnswer: string = "";
  private _acceptedEmbedding: number[] | null = null;
  private _workedSolutionMarkdown: string = "";
  private _status: FlashcardStatus = "unseen";
  private _attemptsCount: number = 0;
  private _lastUserAnswer: string | null = null;
  private _lastSimilarityScore: number | null = null;

  /**
   * Initializes all microconcept content and progress fields.
   */
  constructor(params: MicroconceptModelInit) {
    this.id = params.id;
    this.chapterId = params.chapterId;
    this.conceptTitle = params.conceptTitle;
    this.slideRange = params.slideRange ?? null;
    this.orderIndex = params.orderIndex;
    this.slug = params.slug;
    this.title = params.title;
    this.explanationMarkdown = params.explanationMarkdown;
    this.examplesMarkdown = params.examplesMarkdown;
    this.media = params.media ?? [];
    this.prompt = params.prompt;
    this.questionType = params.questionType ?? "short_answer";
    this.mcqOptions = params.mcqOptions ?? [];
    this.mcqCorrectIndices = params.mcqCorrectIndices ?? [];
    this.mcqMultiSelect = params.mcqMultiSelect ?? false;
    this.acceptedAnswer = params.acceptedAnswer;
    this.acceptedEmbedding = params.acceptedEmbedding ?? null;
    this.workedSolutionMarkdown = params.workedSolutionMarkdown;
    this.status = params.status ?? "unseen";
    this.attemptsCount = params.attemptsCount ?? 0;
    this.lastUserAnswer = params.lastUserAnswer ?? null;
    this.lastSimilarityScore = params.lastSimilarityScore ?? null;
  }

  get id(): number {
    return this._id;
  }

  set id(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("MicroconceptModel id must be a positive integer.");
    }
    this._id = value;
  }

  get chapterId(): number {
    return this._chapterId;
  }

  set chapterId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error("MicroconceptModel chapterId must be a positive integer.");
    }
    this._chapterId = value;
  }

  get conceptTitle(): string {
    return this._conceptTitle;
  }

  set conceptTitle(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error(
        "MicroconceptModel conceptTitle must be a non-empty string."
      );
    }
    this._conceptTitle = trimmed;
  }

  get slideRange(): string | null {
    return this._slideRange;
  }

  set slideRange(value: string | null) {
    this._slideRange = value;
  }

  get orderIndex(): number {
    return this._orderIndex;
  }

  set orderIndex(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "MicroconceptModel orderIndex must be a non-negative integer."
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
      throw new Error("MicroconceptModel slug must be a non-empty string.");
    }
    this._slug = trimmed;
  }

  get title(): string {
    return this._title;
  }

  set title(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("MicroconceptModel title must be a non-empty string.");
    }
    this._title = trimmed;
  }

  get explanationMarkdown(): string {
    return this._explanationMarkdown;
  }

  set explanationMarkdown(value: string) {
    this._explanationMarkdown = value;
  }

  get examplesMarkdown(): string {
    return this._examplesMarkdown;
  }

  set examplesMarkdown(value: string) {
    this._examplesMarkdown = value;
  }

  get media(): MediaItemModel[] {
    return this._media;
  }

  set media(value: MediaItemModel[]) {
    this._media = value;
  }

  get prompt(): string {
    return this._prompt;
  }

  set prompt(value: string) {
    this._prompt = value;
  }

  get questionType(): QuestionType {
    return this._questionType;
  }

  set questionType(value: QuestionType) {
    if (value !== "short_answer" && value !== "mcq") {
      throw new Error(`Invalid QuestionType: ${String(value)}`);
    }
    this._questionType = value;
  }

  get mcqOptions(): string[] {
    return this._mcqOptions;
  }

  set mcqOptions(value: string[]) {
    this._mcqOptions = Array.isArray(value) ? [...value] : [];
  }

  get mcqCorrectIndices(): number[] {
    return this._mcqCorrectIndices;
  }

  set mcqCorrectIndices(value: number[]) {
    this._mcqCorrectIndices = McqQuestionHelper.normalizeIndices(
      Array.isArray(value) ? value : []
    );
  }

  get mcqMultiSelect(): boolean {
    return this._mcqMultiSelect;
  }

  set mcqMultiSelect(value: boolean) {
    this._mcqMultiSelect = Boolean(value);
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

  get status(): FlashcardStatus {
    return this._status;
  }

  set status(value: FlashcardStatus) {
    if (value !== "unseen" && value !== "wrong" && value !== "mastered") {
      throw new Error(`Invalid FlashcardStatus: ${String(value)}`);
    }
    this._status = value;
  }

  get attemptsCount(): number {
    return this._attemptsCount;
  }

  set attemptsCount(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(
        "MicroconceptModel attemptsCount must be a non-negative integer."
      );
    }
    this._attemptsCount = value;
  }

  get lastUserAnswer(): string | null {
    return this._lastUserAnswer;
  }

  set lastUserAnswer(value: string | null) {
    this._lastUserAnswer = value;
  }

  get lastSimilarityScore(): number | null {
    return this._lastSimilarityScore;
  }

  set lastSimilarityScore(value: number | null) {
    if (value !== null && !Number.isFinite(value)) {
      throw new Error(
        "MicroconceptModel lastSimilarityScore must be null or a finite number."
      );
    }
    this._lastSimilarityScore = value;
  }

  /**
   * Increments `attemptsCount`, stores `lastUserAnswer` and
   * `lastSimilarityScore`, updates `status` to `"mastered"` or `"wrong"`, and
   * returns the new status.
   */
  recordAttempt(
    userAnswer: string,
    score: number,
    isCorrect: boolean
  ): FlashcardStatus {
    this._attemptsCount += 1;
    this._lastUserAnswer = userAnswer;
    this.lastSimilarityScore = score;
    this._status = isCorrect ? "mastered" : "wrong";
    return this._status;
  }

  /**
   * Deterministically grades an MCQ selection against `mcqCorrectIndices`.
   */
  gradeMcqSelection(selectedIndices: number[]): McqGradeOutcome {
    return McqQuestionHelper.gradeSelection(
      selectedIndices,
      this._mcqCorrectIndices
    );
  }

  /**
   * Returns `true` if the microconcept's status is `"mastered"`.
   */
  isMastered(): boolean {
    return this._status === "mastered";
  }

  /**
   * Serializes public-safe fields (omitting `acceptedAnswer`,
   * `acceptedEmbedding`, and `mcqCorrectIndices`) into a `FlashcardItem` DTO.
   */
  toFlashcardItemDTO(): FlashcardItem {
    return {
      id: this._id,
      chapterId: this._chapterId,
      conceptTitle: this._conceptTitle,
      slideRange: this._slideRange,
      orderIndex: this._orderIndex,
      slug: this._slug,
      title: this._title,
      explanationMarkdown: this._explanationMarkdown,
      examplesMarkdown: this._examplesMarkdown,
      media: this._media.map((item) => item.toDTO()),
      prompt: this._prompt,
      questionType: this._questionType,
      mcqOptions: [...this._mcqOptions],
      mcqMultiSelect: this._mcqMultiSelect,
      workedSolutionMarkdown: this._workedSolutionMarkdown,
      status: this._status,
      attemptsCount: this._attemptsCount,
      lastUserAnswer: this._lastUserAnswer,
      lastSimilarityScore: this._lastSimilarityScore,
    };
  }
}
