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
 * percentages in parallel against PostgreSQL.
 */
export class ChapterService {
  private _chapterRepo: ChapterRepository;
  private _microconceptRepo: MicroconceptRepository;
  private _examRepo: ExamRepository;

  /**
   * Initializes the service with its required repositories.
   */
  constructor(
    chapterRepo: ChapterRepository,
    microconceptRepo: MicroconceptRepository,
    examRepo: ExamRepository
  ) {
    this._chapterRepo = chapterRepo;
    this._microconceptRepo = microconceptRepo;
    this._examRepo = examRepo;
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
   * `countQuestionsByChapter()` concurrently via `Promise.all(...)`, attaches
   * completed exam score percentages, and returns `ChaptersResponse`.
   */
  public async getChaptersSummary(): Promise<ChaptersResponse> {
    const [chapters, flashcardStats, examQuestionCounts] = await Promise.all([
      this._chapterRepo.findAllOrdered(),
      this._microconceptRepo.getChapterFlashcardStats(),
      this._examRepo.countQuestionsByChapter(),
    ]);

    const summaries: ChapterSummary[] = await Promise.all(
      chapters.map(async (chapter) => {
        const fc = flashcardStats.get(chapter.id) ?? { total: 0, mastered: 0 };
        chapter.totalFlashcards = fc.total;
        chapter.masteredFlashcards = fc.mastered;
        chapter.totalExamQuestions = examQuestionCounts.get(chapter.id) ?? 0;

        if (chapter.examCompleted) {
          const latestAttempts =
            await this._examRepo.findLatestAttemptsForChapter(
              chapter.chapterNumber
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

        return chapter.toSummaryDTO();
      })
    );

    return { chapters: summaries };
  }
}
