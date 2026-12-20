import type { DatabaseManager } from "@/db/DatabaseManager";
import type {
  CarryoverQueuedQuestion,
  ExamCompleteResponse,
  ExamWorkspaceResponse,
  GradeExamRequest,
  GradeExamResponse,
} from "@/lib/types";
import {
  CarryoverItemModel,
  ExamAttemptModel,
  ExamScoreBreakdownModel,
  GradeResultModel,
  McqQuestionHelper,
} from "@/models";
import type {
  ChapterRepository,
  CourseRepository,
  ExamRepository,
} from "@/repositories";
import type { SemanticGrader } from "@/services/ai";

/**
 * Discriminated union result returned by `ChapterExamService.gradeExamQuestion()`.
 */
export type GradeExamServiceResult =
  | { status: "ok"; data: GradeExamResponse }
  | { status: "not_found"; message: string }
  | { status: "invalid_question"; message: string };

/**
 * Manages chapter sample exams: assembling native chapter questions plus active
 * carry-over questions in parallel, grading individual answers with async
 * transactional spaced-repetition queue updates, and completing exams to unlock
 * the next chapter.
 */
export class ChapterExamService {
  private _dbManager: DatabaseManager;
  private _courseRepo: CourseRepository;
  private _chapterRepo: ChapterRepository;
  private _examRepo: ExamRepository;
  private _grader: SemanticGrader;

  /**
   * Initializes the service with its database manager, repositories, and semantic grader.
   */
  constructor(
    dbManager: DatabaseManager,
    courseRepo: CourseRepository,
    chapterRepo: ChapterRepository,
    examRepo: ExamRepository,
    grader: SemanticGrader
  ) {
    this._dbManager = dbManager;
    this._courseRepo = courseRepo;
    this._chapterRepo = chapterRepo;
    this._examRepo = examRepo;
    this._grader = grader;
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

  public get chapterRepo(): ChapterRepository {
    return this._chapterRepo;
  }

  public set chapterRepo(value: ChapterRepository) {
    this._chapterRepo = value;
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

  /**
   * Fetches the chapter, native questions, and active carry-over questions
   * sequentially inside `runAsUser(userId, ...)`, returning
   * `ExamWorkspaceResponse` (or `null` if the chapter is not found).
   */
  public async getExamWorkspace(
    chapterNumber: number,
    userId: string,
    courseSlug = "2ga3"
  ): Promise<ExamWorkspaceResponse | null> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const course = await this._courseRepo.findBySlug(courseSlug, tx);
      if (!course) {
        return null;
      }

      const chapter = await this._chapterRepo.findByCourseAndChapterNumber(
        course,
        chapterNumber,
        userId,
        tx
      );
      if (!chapter) {
        return null;
      }

      const chapterQuestions = await this._examRepo.findQuestionsByChapterId(
        chapter.id,
        chapterNumber,
        tx
      );
      const carryoverQuestions =
        await this._examRepo.findActiveCarryoverBeforeChapter(
          chapterNumber,
          userId,
          course.id,
          tx
        );

      const nativeItems = chapterQuestions.map((q) => q.toExamQuestionDTO());
      const carryoverItems = carryoverQuestions.map((q) =>
        q.toExamQuestionDTO()
      );
      const questions = [...nativeItems, ...carryoverItems];

      return {
        chapter: chapter.toMetaDTO(),
        totalCount: questions.length,
        chapterQuestionCount: nativeItems.length,
        carryoverCount: carryoverItems.length,
        questions,
      };
    });
  }

  /**
   * Validates chapter and question ownership (`originChapterNumber <=
   * examChapterNumber`) inside `runAsUser(userId, ...)`, grades via
   * `grader.gradeExam()` outside any DB transaction, and atomically inserts
   * the `ExamAttemptModel` and updates `CarryoverItemModel` (`activate()` on
   * wrong, `retire()` on right) in a second `runAsUser(userId, ...)` call.
   */
  public async gradeExamQuestion(
    request: GradeExamRequest,
    userId: string
  ): Promise<GradeExamServiceResult> {
    const courseSlug = request.courseSlug ?? "2ga3";
    const { examChapterNumber, questionId, userAnswer } = request;

    const { course, examChapter, question } = await this._dbManager.runAsUser(
      userId,
      async (tx) => {
        const foundCourse = await this._courseRepo.findBySlug(courseSlug, tx);
        if (!foundCourse) {
          return { course: null, examChapter: null, question: null };
        }
        const chapter = await this._chapterRepo.findByCourseAndChapterNumber(
          foundCourse,
          examChapterNumber,
          userId,
          tx
        );
        const foundQuestion = await this._examRepo.findQuestionById(
          questionId,
          tx
        );
        return {
          course: foundCourse,
          examChapter: chapter,
          question: foundQuestion,
        };
      }
    );

    if (!course) {
      return {
        status: "not_found",
        message: `Course "${courseSlug}" not found.`,
      };
    }

    if (!examChapter) {
      return {
        status: "not_found",
        message: `Chapter ${examChapterNumber} not found.`,
      };
    }

    if (!question) {
      return {
        status: "not_found",
        message: `Exam question ${questionId} not found.`,
      };
    }

    if (question.courseId !== course.id) {
      return {
        status: "invalid_question",
        message: `Question ${questionId} does not belong to course "${courseSlug}".`,
      };
    }

    if (question.originChapterNumber > examChapterNumber) {
      return {
        status: "invalid_question",
        message: `Question ${questionId} originates from Chapter ${question.originChapterNumber} and cannot be graded in Chapter ${examChapterNumber} exam.`,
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

    const { queuedForNextChapter, retiredFromCarryover } =
      await this._dbManager.runAsUser(userId, async (tx) => {
        const attempt = new ExamAttemptModel({
          examChapterNumber,
          questionId: question.id,
          userAnswer: recordedAnswer,
          similarityScore: gradeResult.score,
          isCorrect: gradeResult.isCorrect,
          originChapterNumber: question.originChapterNumber,
        });
        await this._examRepo.insertAttempt(attempt, userId, tx);

        const existingCarryover = await this._examRepo.findCarryoverByQuestionId(
          question.id,
          userId,
          tx
        );

        if (!gradeResult.isCorrect) {
          const item =
            existingCarryover ??
            new CarryoverItemModel({
              questionId: question.id,
              originChapterNumber: question.originChapterNumber,
              status: "active",
            });
          item.originChapterNumber = question.originChapterNumber;
          item.activate();
          await this._examRepo.saveCarryoverItem(item, userId, tx);

          return {
            queuedForNextChapter: true,
            retiredFromCarryover: false,
          };
        }

        if (existingCarryover) {
          const retired = existingCarryover.retire();
          await this._examRepo.saveCarryoverItem(existingCarryover, userId, tx);
          return {
            queuedForNextChapter: false,
            retiredFromCarryover: retired,
          };
        }

        return {
          queuedForNextChapter: false,
          retiredFromCarryover: false,
        };
      });

    return {
      status: "ok",
      data: {
        isCorrect: gradeResult.isCorrect,
        score: gradeResult.score,
        threshold: gradeResult.threshold,
        workedSolutionMarkdown: gradeResult.workedSolutionMarkdown,
        queuedForNextChapter,
        retiredFromCarryover,
        ...(correctOptionIndices !== undefined ? { correctOptionIndices } : {}),
      },
    };
  }

  /**
   * Transactionally computes overall, chapter, and carryover score
   * breakdowns inside `runAsUser(userId, ...)`, marks the chapter exam
   * completed, unlocks chapter `chapterNumber + 1` (if it exists), and returns
   * active carryover items up to `chapterNumber`.
   */
  public async completeExam(
    chapterNumber: number,
    userId: string,
    courseSlug = "2ga3"
  ): Promise<ExamCompleteResponse | null> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const course = await this._courseRepo.findBySlug(courseSlug, tx);
      if (!course) {
        return null;
      }

      const chapter = await this._chapterRepo.findByCourseAndChapterNumber(
        course,
        chapterNumber,
        userId,
        tx
      );
      if (!chapter) {
        return null;
      }

      const latestAttempts = await this._examRepo.findLatestAttemptsForChapter(
        chapterNumber,
        userId,
        course.id,
        tx
      );

      const overall = ExamScoreBreakdownModel.fromAttempts(latestAttempts);
      const chapterBreakdown = ExamScoreBreakdownModel.fromAttempts(
        latestAttempts.filter(
          (attempt) => attempt.originChapterNumber === chapterNumber
        )
      );
      const carryoverBreakdown = ExamScoreBreakdownModel.fromAttempts(
        latestAttempts.filter((attempt) => attempt.isCarryoverAttempt())
      );

      await this._chapterRepo.markExamCompleted(chapter.id, userId, tx);

      const nextChapter = await this._chapterRepo.findByCourseAndChapterNumber(
        course,
        chapterNumber + 1,
        userId,
        tx
      );

      let unlockedChapterNumber: number | null = null;
      let queuedForNextChapter: CarryoverQueuedQuestion[] = [];

      if (nextChapter) {
        await this._chapterRepo.unlockChapter(nextChapter.id, userId, tx);
        unlockedChapterNumber = nextChapter.chapterNumber;
        queuedForNextChapter =
          await this._examRepo.findActiveCarryoverUpToChapter(
            chapterNumber,
            userId,
            course.id,
            tx
          );
      }

      return {
        chapterNumber,
        unlockedChapterNumber,
        examCompleted: true,
        totalQuestions: overall.total,
        correctCount: overall.correct,
        incorrectCount: overall.incorrect,
        scorePercent: overall.scorePercent,
        chapterBreakdown: chapterBreakdown.toDTO(),
        carryoverBreakdown: carryoverBreakdown.toDTO(),
        queuedForNextChapter,
      };
    });
  }
}
