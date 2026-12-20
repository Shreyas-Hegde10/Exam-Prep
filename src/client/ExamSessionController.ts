import type {
  ChapterMeta,
  ExamCompleteResponse,
  ExamQuestionItem,
  ExamWorkspaceResponse,
  GradeExamResponse,
} from "@/lib/types";

/**
 * Result returned by {@link ExamSessionController.loadFromWorkspace} indicating
 * whether the learner satisfies unlock and flashcard mastery preconditions.
 */
export type ExamAccessCheckResult =
  | { allowed: true }
  | { allowed: false; reason: "locked" | "unmastered" };

/**
 * Encapsulates client-side progression and answer state for `ExamWorkspace`,
 * including chapter/carry-over question tracking, access gating checks, and
 * completion summary state.
 */
export class ExamSessionController {
  private _chapter: ChapterMeta | null;
  private _questions: ExamQuestionItem[];
  private _chapterQuestionCount: number;
  private _carryoverCount: number;
  private _currentIndex: number;
  private _answerText: string;
  private _selectedOptionIndices: number[];
  private _gradeResult: GradeExamResponse | null;
  private _summary: ExamCompleteResponse | null;

  /**
   * Initializes an empty `ExamSessionController`.
   */
  constructor() {
    this._chapter = null;
    this._questions = [];
    this._chapterQuestionCount = 0;
    this._carryoverCount = 0;
    this._currentIndex = 0;
    this._answerText = "";
    this._selectedOptionIndices = [];
    this._gradeResult = null;
    this._summary = null;
  }

  public get chapter(): ChapterMeta | null {
    return this._chapter;
  }

  public set chapter(value: ChapterMeta | null) {
    this._chapter = value;
  }

  public get questions(): ExamQuestionItem[] {
    return this._questions;
  }

  public set questions(value: ExamQuestionItem[]) {
    this._questions = value;
  }

  public get chapterQuestionCount(): number {
    return this._chapterQuestionCount;
  }

  public set chapterQuestionCount(value: number) {
    this._chapterQuestionCount = value >= 0 ? value : 0;
  }

  public get carryoverCount(): number {
    return this._carryoverCount;
  }

  public set carryoverCount(value: number) {
    this._carryoverCount = value >= 0 ? value : 0;
  }

  public get currentIndex(): number {
    return this._currentIndex;
  }

  public set currentIndex(value: number) {
    this._currentIndex = value >= 0 ? value : 0;
  }

  public get answerText(): string {
    return this._answerText;
  }

  public set answerText(value: string) {
    this._answerText = value;
  }

  public get selectedOptionIndices(): number[] {
    return this._selectedOptionIndices;
  }

  public set selectedOptionIndices(value: number[]) {
    this._selectedOptionIndices = [...value];
  }

  public get gradeResult(): GradeExamResponse | null {
    return this._gradeResult;
  }

  public set gradeResult(value: GradeExamResponse | null) {
    this._gradeResult = value;
  }

  public get summary(): ExamCompleteResponse | null {
    return this._summary;
  }

  public set summary(value: ExamCompleteResponse | null) {
    this._summary = value;
  }

  /**
   * Hydrates exam questions from an API workspace response and checks chapter
   * unlock and flashcard mastery preconditions.
   */
  public loadFromWorkspace(data: ExamWorkspaceResponse): ExamAccessCheckResult {
    this._chapter = data.chapter;

    if (!data.chapter.isUnlocked) {
      return { allowed: false, reason: "locked" };
    }

    if (
      !data.chapter.examUnlocked &&
      !data.chapter.flashcardsMastered &&
      !data.chapter.examCompleted
    ) {
      return { allowed: false, reason: "unmastered" };
    }

    this._questions = data.questions;
    this._chapterQuestionCount = data.chapterQuestionCount;
    this._carryoverCount = data.carryoverCount;
    this._currentIndex = 0;
    this._answerText = "";
    this._selectedOptionIndices = [];
    this._gradeResult = null;
    this._summary = null;

    return { allowed: true };
  }

  /**
   * Returns the currently active exam question, or `null` if unavailable.
   */
  public getCurrentQuestion(): ExamQuestionItem | null {
    return this._questions[this._currentIndex] ?? null;
  }

  /**
   * Returns `true` when the active question is the final question in the exam.
   */
  public isLastQuestion(): boolean {
    if (this._questions.length === 0) {
      return true;
    }
    return this._currentIndex >= this._questions.length - 1;
  }

  /**
   * Moves to the next question and clears per-question draft and grade state.
   * @returns `true` if advanced to another question, `false` if already at the end.
   */
  public advance(): boolean {
    if (this._currentIndex + 1 >= this._questions.length) {
      return false;
    }

    this._currentIndex += 1;
    this._answerText = "";
    this._selectedOptionIndices = [];
    this._gradeResult = null;
    return true;
  }

  /**
   * Returns a shallow clone for immutable React state synchronization.
   */
  public clone(): ExamSessionController {
    const next = new ExamSessionController();
    next._chapter = this._chapter;
    next._questions = [...this._questions];
    next._chapterQuestionCount = this._chapterQuestionCount;
    next._carryoverCount = this._carryoverCount;
    next._currentIndex = this._currentIndex;
    next._answerText = this._answerText;
    next._selectedOptionIndices = [...this._selectedOptionIndices];
    next._gradeResult = this._gradeResult;
    next._summary = this._summary;
    return next;
  }
}
