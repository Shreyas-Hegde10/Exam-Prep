import type { DatabaseManager } from "@/db/DatabaseManager";
import type { ChapterSummary, ChaptersResponse } from "@/lib/types";
import { ExamScoreBreakdownModel } from "@/models";
import type {
  ChapterRepository,
  ExamRepository,
  MicroconceptRepository,
} from "@/repositories";

/**
 * Orchestrates syllabus dashboard retrieval by combining chapter metadata,
 * flashcard mastery statistics, exam question counts, and completed exam score
 * percentages inside a user-scoped RLS transaction against PostgreSQL.
 */
export class ChapterService {
  private _dbManager: DatabaseManager;
  private _chapterRepo: ChapterRepository;
  private _microconceptRepo: MicroconceptRepository;
  private _examRepo: ExamRepository;

  /**
   * Initializes the service with its database manager and required repositories.
   */
  constructor(
    dbManager: DatabaseManager,
    chapterRepo: ChapterRepository,
    microconceptRepo: MicroconceptRepository,
    examRepo: ExamRepository
  ) {
    this._dbManager = dbManager;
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
   * Runs `findAllOrdered()`, `getChapterFlashcardStats()`, and
   * `countQuestionsByChapter()` sequentially inside `runAsUser(userId, ...)`,
   * attaches completed exam score percentages, and returns `ChaptersResponse`.
   */
  public async getChaptersSummary(userId: string): Promise<ChaptersResponse> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const chapters = await this._chapterRepo.findAllOrdered(userId, tx);
      const flashcardStats = await this._microconceptRepo.getChapterFlashcardStats(
        userId,
        tx
      );
      const examQuestionCounts = await this._examRepo.countQuestionsByChapter(tx);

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

      return { chapters: summaries };
    });
  }
}
