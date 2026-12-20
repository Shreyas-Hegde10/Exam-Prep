import type { DatabaseManager } from "@/db/DatabaseManager";
import type {
  CumulativeExamMode,
  CumulativeExamQuestionItem,
  CumulativeExamResponse,
  GradeCumulativeRequest,
  GradeCumulativeResponse,
} from "@/lib/types";
import {
  ExamAttemptModel,
  GradeResultModel,
  McqQuestionHelper,
} from "@/models";
import type { CourseRepository, ExamRepository } from "@/repositories";
import type { SemanticGrader } from "@/services/ai";

/**
 * Curated 10-question final exam blueprint reflecting the 90-minute topic weights:
 * - CPU (20 min): Ch 1 Performance + Ch 4 Single-Cycle Datapath
 * - RISC-V Instructions (20 min): Ch 2 Decode/RTL/Encode + C-to-RISC-V Arrays/Stack
 * - Arithmetic for Computers (15 min): Ch 3 IEEE 754 Single + Half-Precision GRS
 * - Instruction Pipeline (15 min): Ch 4 NOPs/Reordering + Forwarding/Unified Mem
 * - Memory Hierarchy (20 min): Ch 5 Cache Bit Mapping + Virtual Memory/Page Tables
 */
export const WEIGHTED_FINAL_SLUGS: readonly string[] = [
  "ch1-q2-ips-and-clock-scaling",
  "ch4-q1-single-cycle-datapath-trace",
  "ch2-q1-encode-decode-s-type",
  "ch2-q2-c-to-riscv-arrays",
  "ch3-q3-ieee754-encode-decode",
  "ch3-q4-half-precision-grs",
  "ch4-q3-pipeline-nops-and-reordering",
  "ch4-q4-pipeline-loop-forwarding-structural",
  "ch5-q1-direct-mapped-and-set-assoc-fields",
  "ch5-q5-virtual-memory-and-two-level-pt",
];

/**
 * Discriminated union result returned by `CumulativeExamService.gradeCumulativeQuestion()`.
 */
export type GradeCumulativeServiceResult =
  | { status: "ok"; data: GradeCumulativeResponse }
  | { status: "not_found"; message: string }
  | { status: "invalid_question"; message: string };

/**
 * Manages the Chapters 1–5 cumulative final exam in `"weighted"` (curated
 * 90-minute blueprint) or `"full"` mode, including topic-section classification
 * and sentinel-chapter grading (`examChapterNumber = 0`).
 */
export class CumulativeExamService {
  private _dbManager: DatabaseManager;
  private _courseRepo: CourseRepository;
  private _examRepo: ExamRepository;
  private _grader: SemanticGrader;
  private _weightedSlugs: readonly string[];
  private _minChapter: number;
  private _maxChapter: number;
  private _sentinelChapterNumber: number;

  /**
   * Initializes the service with its database manager, dependencies, and default blueprint slugs.
   */
  constructor(
    dbManager: DatabaseManager,
    courseRepo: CourseRepository,
    examRepo: ExamRepository,
    grader: SemanticGrader
  ) {
    this._dbManager = dbManager;
    this._courseRepo = courseRepo;
    this._examRepo = examRepo;
    this._grader = grader;
    this._weightedSlugs = WEIGHTED_FINAL_SLUGS;
    this._minChapter = 1;
    this._maxChapter = 5;
    this._sentinelChapterNumber = 0;
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
  }

  public get courseRepo(): CourseRepository {
    return this._courseRepo;
  }

  public set courseRepo(value: CourseRepository) {
    this._courseRepo = value;
  }

  public get examRepo(): ExamRepository {
    return this._examRepo;
  }

  public set examRepo(value: ExamRepository) {
    this._examRepo = value;
  }

  public get grader(): SemanticGrader {
    return this._grader;
  }

  public set grader(value: SemanticGrader) {
    this._grader = value;
  }

  public get weightedSlugs(): readonly string[] {
    return this._weightedSlugs;
  }

  public set weightedSlugs(value: readonly string[]) {
    this._weightedSlugs = value;
  }

  public get minChapter(): number {
    return this._minChapter;
  }

  public set minChapter(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error("minChapter must be an integer >= 1.");
    }
    this._minChapter = value;
  }

  public get maxChapter(): number {
    return this._maxChapter;
  }

  public set maxChapter(value: number) {
    if (!Number.isInteger(value) || value < this._minChapter) {
      throw new Error("maxChapter must be an integer >= minChapter.");
    }
    this._maxChapter = value;
  }

  public get sentinelChapterNumber(): number {
    return this._sentinelChapterNumber;
  }

  public set sentinelChapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error("sentinelChapterNumber must be a non-negative integer.");
    }
    this._sentinelChapterNumber = value;
  }

  /**
   * Maps a question's chapter and slug to one of the 5 exam blueprint sections
   * (`"CPU (20 min)"`, `"RISC-V Instructions (20 min)"`, `"Arithmetic for Computers (15 min)"`,
   * `"Instruction Pipeline (15 min)"`, `"Memory Hierarchy (20 min)"`).
   */
  public resolveTopicSection(chapterNumber: number, slug: string): string {
    if (chapterNumber === 1) {
      return "CPU (20 min)";
    }
    if (chapterNumber === 2) {
      return "RISC-V Instructions (20 min)";
    }
    if (chapterNumber === 3) {
      return "Arithmetic for Computers (15 min)";
    }
    if (chapterNumber === 4) {
      if (slug.includes("single-cycle") || slug.includes("critical-path")) {
        return "CPU (20 min)";
      }
      return "Instruction Pipeline (15 min)";
    }
    return "Memory Hierarchy (20 min)";
  }

  /**
   * Fetches questions for any course with `hasCumulativeExam: true`.
   * Preserves the exact Chapters 1–5 90-minute blueprint for `"2ga3"`, and for
   * other courses fetches all chapters (`1..99`), returning all questions in
   * `"full"` mode or a balanced cross-chapter mix of MCQ and short-answer
   * questions in `"weighted"` mode.
   */
  public async getCumulativeExam(
    mode: CumulativeExamMode,
    userId: string,
    courseSlug = "2ga3"
  ): Promise<CumulativeExamResponse | null> {
    const isDefault2ga3 = courseSlug === "2ga3";
    const models = await this._dbManager.runAsUser(userId, async (tx) => {
      const course = await this._courseRepo.findBySlug(courseSlug, tx);
      if (!course || !course.hasCumulativeExam) {
        return null;
      }

      return this._examRepo.findQuestionsInChapterRange(
        course.id,
        this._minChapter,
        isDefault2ga3 ? this._maxChapter : 99,
        tx
      );
    });

    if (models === null) {
      return null;
    }

    const allQuestions: CumulativeExamQuestionItem[] = models.map((model) => {
      model.topicSection = isDefault2ga3
        ? this.resolveTopicSection(model.originChapterNumber, model.slug)
        : model.chapterTitle || `Chapter ${model.originChapterNumber}`;
      return model.toCumulativeExamQuestionDTO();
    });

    let selectedQuestions: CumulativeExamQuestionItem[];

    if (mode === "weighted") {
      if (isDefault2ga3) {
        const bySlug = new Map(allQuestions.map((q) => [q.slug, q]));
        selectedQuestions = this._weightedSlugs
          .map((slug) => bySlug.get(slug))
          .filter((q): q is CumulativeExamQuestionItem => q !== undefined);

        // Fallback if custom seed slugs differ from defaults
        if (selectedQuestions.length === 0) {
          selectedQuestions = allQuestions;
        }
      } else {
        selectedQuestions = this.selectBalancedWeightedQuestions(allQuestions);
      }
    } else {
      selectedQuestions = allQuestions;
    }

    return {
      mode,
      totalCount: selectedQuestions.length,
      questions: selectedQuestions,
    };
  }

  /**
   * Builds a balanced cross-chapter weighted exam for non-2GA3 courses,
   * selecting up to 2–3 questions per chapter while mixing MCQ and short-answer
   * formats and targeting ~12–15 total questions.
   */
  private selectBalancedWeightedQuestions(
    allQuestions: CumulativeExamQuestionItem[]
  ): CumulativeExamQuestionItem[] {
    if (allQuestions.length <= 15) {
      return allQuestions;
    }

    const byChapter = new Map<number, CumulativeExamQuestionItem[]>();
    for (const question of allQuestions) {
      const bucket = byChapter.get(question.originChapterNumber) ?? [];
      bucket.push(question);
      byChapter.set(question.originChapterNumber, bucket);
    }

    const sortedChapters = Array.from(byChapter.keys()).sort((a, b) => a - b);
    const perChapterLimit =
      sortedChapters.length <= 5 ? 3 : Math.max(1, Math.min(2, Math.floor(15 / sortedChapters.length)));

    const selected: CumulativeExamQuestionItem[] = [];
    for (const chapterNum of sortedChapters) {
      const chapterQuestions = byChapter.get(chapterNum) ?? [];
      const mcqs = chapterQuestions.filter((q) => q.questionType === "mcq");
      const shortAnswers = chapterQuestions.filter(
        (q) => q.questionType !== "mcq"
      );

      const picks: CumulativeExamQuestionItem[] = [];
      let mcqIdx = 0;
      let saIdx = 0;
      while (
        picks.length < perChapterLimit &&
        (mcqIdx < mcqs.length || saIdx < shortAnswers.length)
      ) {
        if (mcqIdx < mcqs.length) {
          picks.push(mcqs[mcqIdx]);
          mcqIdx += 1;
        }
        if (picks.length < perChapterLimit && saIdx < shortAnswers.length) {
          picks.push(shortAnswers[saIdx]);
          saIdx += 1;
        }
      }
      selected.push(...picks);
    }

    return selected;
  }

  /**
   * Validates the question exists inside `runAsUser(userId, ...)`, grades
   * deterministically for MCQs or via `grader.gradeExam()` for short-answer
   * outside any DB transaction, inserts an `ExamAttemptModel` with
   * `sentinelChapterNumber` (`0`), and returns `GradeCumulativeServiceResult`.
   */
  public async gradeCumulativeQuestion(
    request: GradeCumulativeRequest,
    userId: string
  ): Promise<GradeCumulativeServiceResult> {
    const { questionId, userAnswer } = request;

    const question = await this._dbManager.runAsUser(userId, (tx) =>
      this._examRepo.findQuestionById(questionId, tx)
    );
    if (!question) {
      return {
        status: "not_found",
        message: `Exam question ${questionId} not found.`,
      };
    }

    if (question.originChapterNumber < this._minChapter || question.originChapterNumber > 99) {
      return {
        status: "invalid_question",
        message: `Question ${questionId} is outside valid cumulative chapter range.`,
      };
    }

    const isMcq = question.questionType === "mcq";
    let gradeResult: GradeResultModel;
    let recordedAnswer: string;
    let correctOptionIndices: number[] | undefined;

    if (isMcq) {
      const selectedIndices = request.selectedOptionIndices ?? [];
      const outcome = question.gradeMcqSelection(selectedIndices);
      gradeResult = new GradeResultModel(
        outcome.isCorrect,
        outcome.score,
        outcome.threshold,
        question.workedSolutionMarkdown
      );
      recordedAnswer = McqQuestionHelper.formatSelectedAnswerSummary(
        selectedIndices,
        question.mcqOptions,
        userAnswer
      );
      correctOptionIndices = [...question.mcqCorrectIndices];
    } else {
      gradeResult = await this._grader.gradeExam(
        userAnswer,
        question.acceptedEmbedding,
        question.workedSolutionMarkdown
      );
      recordedAnswer = userAnswer;
    }

    const attempt = new ExamAttemptModel({
      examChapterNumber: this._sentinelChapterNumber,
      questionId: question.id,
      userAnswer: recordedAnswer,
      similarityScore: gradeResult.score,
      isCorrect: gradeResult.isCorrect,
      originChapterNumber: question.originChapterNumber,
    });
    await this._dbManager.runAsUser(userId, (tx) =>
      this._examRepo.insertAttempt(attempt, userId, tx)
    );

    const dto = gradeResult.toCumulativeResponseDTO();
    return {
      status: "ok",
      data: {
        ...dto,
        ...(correctOptionIndices !== undefined ? { correctOptionIndices } : {}),
      },
    };
  }
}
