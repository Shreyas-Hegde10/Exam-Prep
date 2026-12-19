import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import type {
  ChaptersResponse,
  ChapterSummary,
  CoursesResponse,
  CourseSummary,
} from "@/lib/types";
import { type CourseModel, ExamScoreBreakdownModel } from "@/models";
import type {
  ChapterRepository,
  CourseRepository,
  ExamRepository,
  MicroconceptRepository,
} from "@/repositories";

/**
 * Orchestrates syllabus dashboard retrieval by combining course metadata,
 * chapter metadata, flashcard mastery statistics, exam question counts, and
 * completed exam score percentages inside a user-scoped RLS transaction
 * against PostgreSQL.
 */
export class ChapterService {
  private _dbManager: DatabaseManager;
  private _courseRepo: CourseRepository;
  private _chapterRepo: ChapterRepository;
  private _microconceptRepo: MicroconceptRepository;
  private _examRepo: ExamRepository;

  /**
   * Initializes the service with its database manager and required repositories.
   */
  constructor(
    dbManager: DatabaseManager,
    courseRepo: CourseRepository,
    chapterRepo: ChapterRepository,
    microconceptRepo: MicroconceptRepository,
    examRepo: ExamRepository
  ) {
    this._dbManager = dbManager;
    this._courseRepo = courseRepo;
    this._chapterRepo = chapterRepo;
    this._microconceptRepo = microconceptRepo;
    this._examRepo = examRepo;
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

  public get microconceptRepo(): MicroconceptRepository {
    return this._microconceptRepo;
  }

  public set microconceptRepo(value: MicroconceptRepository) {
    this._microconceptRepo = value;
  }

  public get examRepo(): ExamRepository {
    return this._examRepo;
  }

  public set examRepo(value: ExamRepository) {
    this._examRepo = value;
  }

  /**
   * Loads all courses ordered by `display_order` along with each course's
   * chapter summaries for the given user.
   */
  public async getAllCoursesSummary(userId: string): Promise<CoursesResponse> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const courses = await this._courseRepo.findAllOrdered(tx);
      const flashcardStats =
        await this._microconceptRepo.getChapterFlashcardStats(userId, tx);
      const examQuestionCounts =
        await this._examRepo.countQuestionsByChapter(tx);

      const courseSummaries: CourseSummary[] = [];
      for (const course of courses) {
        const chapters = await this.buildCourseChapterSummaries(
          course,
          userId,
          flashcardStats,
          examQuestionCounts,
          tx
        );
        courseSummaries.push(course.toSummaryDTO(chapters));
      }

      return { courses: courseSummaries };
    });
  }

  /**
   * Loads a single course by slug and its chapter summaries inside
   * `runAsUser(userId, ...)`. Returns `null` if the course does not exist.
   */
  public async getChaptersSummary(
    userId: string,
    courseSlug = "2ga3"
  ): Promise<ChaptersResponse | null> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const course = await this._courseRepo.findBySlug(courseSlug, tx);
      if (!course) {
        return null;
      }

      const flashcardStats =
        await this._microconceptRepo.getChapterFlashcardStats(userId, tx);
      const examQuestionCounts =
        await this._examRepo.countQuestionsByChapter(tx);

      const summaries = await this.buildCourseChapterSummaries(
        course,
        userId,
        flashcardStats,
        examQuestionCounts,
        tx
      );

      return {
        course: course.toMetaDTO(),
        chapters: summaries,
      };
    });
  }

  private async buildCourseChapterSummaries(
    course: CourseModel,
    userId: string,
    flashcardStats: Map<number, { total: number; mastered: number }>,
    examQuestionCounts: Map<number, number>,
    tx: DbExecutor
  ): Promise<ChapterSummary[]> {
    const chapters = await this._chapterRepo.findAllOrderedByCourse(
      course,
      userId,
      tx
    );

    const summaries: ChapterSummary[] = [];
    for (const chapter of chapters) {
      const fc = flashcardStats.get(chapter.id) ?? { total: 0, mastered: 0 };
      chapter.totalFlashcards = fc.total;
      chapter.masteredFlashcards = fc.mastered;
      chapter.totalExamQuestions = examQuestionCounts.get(chapter.id) ?? 0;

      if (chapter.examCompleted) {
        const latestAttempts =
          await this._examRepo.findLatestAttemptsForChapter(
            chapter.chapterNumber,
            userId,
            course.id,
            tx
          );
        if (latestAttempts.length > 0) {
          chapter.examScorePercent =
            ExamScoreBreakdownModel.fromAttempts(latestAttempts).scorePercent;
        } else {
          chapter.examScorePercent = null;
        }
      } else {
        chapter.examScorePercent = null;
      }

      summaries.push(chapter.toSummaryDTO());
    }

    return summaries;
  }
}
