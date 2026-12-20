import type {
  CumulativeExamMode,
  CumulativeExamQuestionItem,
  GradeCumulativeResponse,
} from "@/lib/types";

/**
 * Per-question attempt state tracked inside {@link CumulativeExamController}.
 */
export interface QuestionAttemptState {
  answerText: string;
  selectedOptionIndices: number[];
  gradeResult: GradeCumulativeResponse | null;
  isRetrying: boolean;
}

/**
 * Encapsulates client-side state for `CumulativeExamWorkspace`, including
 * `weighted`/`full` mode, unbiased Fisher-Yates shuffling, per-question
 * attempt tracking, missed-only retry filtering, and summary visibility.
 */
export class CumulativeExamController {
  private _mode: CumulativeExamMode;
  private _questions: CumulativeExamQuestionItem[];
  private _currentIndex: number;
  private _attempts: Map<number, QuestionAttemptState>;
  private _isMissedOnlyPass: boolean;
  private _showSummary: boolean;

  /**
   * Initializes a new `CumulativeExamController`.
   * @param mode Initial cumulative exam mode (defaults to `"weighted"`).
   */
  constructor(mode: CumulativeExamMode = "weighted") {
    this._mode = mode;
    this._questions = [];
    this._currentIndex = 0;
    this._attempts = new Map<number, QuestionAttemptState>();
    this._isMissedOnlyPass = false;
    this._showSummary = false;
  }

  public get mode(): CumulativeExamMode {
    return this._mode;
  }

  public set mode(value: CumulativeExamMode) {
    this._mode = value;
  }

  public get questions(): CumulativeExamQuestionItem[] {
    return this._questions;
  }

  public set questions(value: CumulativeExamQuestionItem[]) {
    this._questions = value;
  }

  public get currentIndex(): number {
    return this._currentIndex;
  }

  public set currentIndex(value: number) {
    this._currentIndex = value >= 0 ? value : 0;
  }

  public get attempts(): Map<number, QuestionAttemptState> {
    return this._attempts;
  }

  public set attempts(value: Map<number, QuestionAttemptState>) {
    this._attempts = value;
  }

  public get isMissedOnlyPass(): boolean {
    return this._isMissedOnlyPass;
  }

  public set isMissedOnlyPass(value: boolean) {
    this._isMissedOnlyPass = value;
  }

  public get showSummary(): boolean {
    return this._showSummary;
  }

  public set showSummary(value: boolean) {
    this._showSummary = value;
  }

  /**
   * Resets session state with a new list of questions and clears prior attempts.
   */
  public resetWithQuestions(
    questions: CumulativeExamQuestionItem[],
    missedOnly = false
  ): void {
    this._questions = [...questions];
    this._currentIndex = 0;
    this._attempts = new Map<number, QuestionAttemptState>();
    this._isMissedOnlyPass = missedOnly;
    this._showSummary = false;
  }

  /**
   * Applies an unbiased Fisher-Yates shuffle to `_questions` and resets the
   * active question index to `0`.
   */
  public shuffleQuestions(): void {
    const copy = [...this._questions];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    this._questions = copy;
    this._currentIndex = 0;
  }

  /**
   * Returns all questions whose latest recorded attempt was graded incorrect.
   */
  public getMissedQuestions(): CumulativeExamQuestionItem[] {
    return this._questions.filter((question) => {
      const attempt = this._attempts.get(question.id);
      return Boolean(attempt?.gradeResult && !attempt.gradeResult.isCorrect);
    });
  }

  /**
   * Records a graded attempt for a question in `_attempts`.
   */
  public recordAttempt(
    questionId: number,
    answerText: string,
    result: GradeCumulativeResponse,
    selectedOptionIndices: number[] = []
  ): void {
    this._attempts.set(questionId, {
      answerText,
      selectedOptionIndices: [...selectedOptionIndices],
      gradeResult: result,
      isRetrying: false,
    });
  }

  /**
   * Returns a shallow clone for immutable React state updates.
   */
  public clone(): CumulativeExamController {
    const next = new CumulativeExamController(this._mode);
    next._questions = [...this._questions];
    next._currentIndex = this._currentIndex;
    next._attempts = new Map(this._attempts);
    next._isMissedOnlyPass = this._isMissedOnlyPass;
    next._showSummary = this._showSummary;
    return next;
  }
}
