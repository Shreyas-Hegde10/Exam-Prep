import type {
  ChapterMeta,
  FlashcardItem,
  FlashcardWorkspaceMode,
  FlashcardWorkspaceResponse,
  GradeFlashcardResponse,
} from "@/lib/types";

/**
 * Active view step inside the flashcard study workspace.
 */
export type StudyViewStep = "study" | "recall";

interface BuiltStudyQueue {
  effectiveMode: FlashcardWorkspaceMode;
  queue: FlashcardItem[];
  initialIndex: number;
}

/**
 * Encapsulates client-side state and queue transitions for `StudyWorkspace`
 * (main pass, remediation pass, completed state, active card index,
 * `study`/`recall` step, and grade updates).
 */
export class StudySessionController {
  private _chapter: ChapterMeta | null;
  private _mode: FlashcardWorkspaceMode;
  private _queue: FlashcardItem[];
  private _currentIndex: number;
  private _step: StudyViewStep;
  private _answerText: string;
  private _selectedOptionIndices: number[];
  private _gradeResult: GradeFlashcardResponse | null;

  /**
   * Initializes an empty `StudySessionController`.
   */
  constructor() {
    this._chapter = null;
    this._mode = "main";
    this._queue = [];
    this._currentIndex = 0;
    this._step = "study";
    this._answerText = "";
    this._selectedOptionIndices = [];
    this._gradeResult = null;
  }

  public get chapter(): ChapterMeta | null {
    return this._chapter;
  }

  public set chapter(value: ChapterMeta | null) {
    this._chapter = value;
  }

  public get mode(): FlashcardWorkspaceMode {
    return this._mode;
  }

  public set mode(value: FlashcardWorkspaceMode) {
    this._mode = value;
  }

  public get queue(): FlashcardItem[] {
    return this._queue;
  }

  public set queue(value: FlashcardItem[]) {
    this._queue = value;
  }

  public get currentIndex(): number {
    return this._currentIndex;
  }

  public set currentIndex(value: number) {
    this._currentIndex = value >= 0 ? value : 0;
  }

  public get step(): StudyViewStep {
    return this._step;
  }

  public set step(value: StudyViewStep) {
    this._step = value;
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

  public get gradeResult(): GradeFlashcardResponse | null {
    return this._gradeResult;
  }

  public set gradeResult(value: GradeFlashcardResponse | null) {
    this._gradeResult = value;
  }

  /**
   * Builds the ordered queue (`main`, `remediation`, or `completed`) from an
   * API workspace response and positions the active index at the first unseen
   * or wrong card.
   */
  public loadFromWorkspace(data: FlashcardWorkspaceResponse): void {
    const built = StudySessionController.buildQueue(data);
    this._chapter = data.chapter;
    this._mode = built.effectiveMode;
    this._queue = built.queue;
    this._currentIndex = built.initialIndex;
    this.syncStateForCurrentCard();
  }

  /**
   * Returns the currently active flashcard, or `null` when the queue is empty
   * or the index is out of bounds.
   */
  public getCurrentCard(): FlashcardItem | null {
    return this._queue[this._currentIndex] ?? null;
  }

  /**
   * Updates the active card's status, attempt count, similarity score, and
   * worked solution in `_queue`, and records `_gradeResult`.
   */
  public applyGradeResult(result: GradeFlashcardResponse): void {
    this._gradeResult = result;
    const currentCard = this.getCurrentCard();
    if (!currentCard) {
      return;
    }

    const updatedCard: FlashcardItem = {
      ...currentCard,
      status: result.status,
      attemptsCount: currentCard.attemptsCount + 1,
      lastUserAnswer: this._answerText,
      lastSimilarityScore: result.score,
      workedSolutionMarkdown:
        result.workedSolutionMarkdown || currentCard.workedSolutionMarkdown,
    };

    this._queue = this._queue.map((item, idx) =>
      idx === this._currentIndex ? updatedCard : item
    );
  }

  /**
   * Advances to the next card in the active queue or transitions from
   * `main` → `remediation` → `completed`.
   * @returns `true` if a next card is active, `false` when completed.
   */
  public advance(): boolean {
    if (this._currentIndex + 1 < this._queue.length) {
      this._currentIndex += 1;
      this.syncStateForCurrentCard();
      return true;
    }

    const wrongCards = this._queue.filter((card) => card.status === "wrong");
    if (wrongCards.length > 0) {
      this._mode = "remediation";
      this._queue = wrongCards;
      this._currentIndex = 0;
      this.syncStateForCurrentCard();
      return true;
    }

    this._mode = "completed";
    this._queue = [];
    this._currentIndex = 0;
    this._step = "study";
    this._answerText = "";
    this._selectedOptionIndices = [];
    this._gradeResult = null;
    return false;
  }

  /**
   * Returns a shallow clone for immutable React state updates.
   */
  public clone(): StudySessionController {
    const next = new StudySessionController();
    next._chapter = this._chapter;
    next._mode = this._mode;
    next._queue = [...this._queue];
    next._currentIndex = this._currentIndex;
    next._step = this._step;
    next._answerText = this._answerText;
    next._selectedOptionIndices = [...this._selectedOptionIndices];
    next._gradeResult = this._gradeResult;
    return next;
  }

  private syncStateForCurrentCard(): void {
    const card = this.getCurrentCard();
    this._step = this._mode === "remediation" ? "recall" : "study";
    this._gradeResult = null;
    this._selectedOptionIndices = [];

    if (!card || card.status === "unseen") {
      this._answerText = "";
      return;
    }

    this._answerText =
      this._mode === "main" ? (card.lastUserAnswer ?? "") : "";
  }

  private static buildQueue(data: FlashcardWorkspaceResponse): BuiltStudyQueue {
    if (data.mode === "completed") {
      return { effectiveMode: "completed", queue: [], initialIndex: 0 };
    }

    if (data.mode === "remediation") {
      const wrongCards = data.microconcepts.filter(
        (card) => card.status === "wrong"
      );
      if (wrongCards.length > 0) {
        return {
          effectiveMode: "remediation",
          queue: wrongCards,
          initialIndex: 0,
        };
      }
      if (data.microconcepts.length > 0) {
        return {
          effectiveMode: "remediation",
          queue: data.microconcepts,
          initialIndex: 0,
        };
      }
      return { effectiveMode: "completed", queue: [], initialIndex: 0 };
    }

    const firstUnseenIndex = data.microconcepts.findIndex(
      (card) => card.status === "unseen"
    );
    if (firstUnseenIndex !== -1) {
      return {
        effectiveMode: "main",
        queue: data.microconcepts,
        initialIndex: firstUnseenIndex,
      };
    }

    const wrongCards = data.microconcepts.filter(
      (card) => card.status === "wrong"
    );
    if (wrongCards.length > 0) {
      return {
        effectiveMode: "remediation",
        queue: wrongCards,
        initialIndex: 0,
      };
    }

    return { effectiveMode: "completed", queue: [], initialIndex: 0 };
  }
}
