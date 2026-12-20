import { and, asc, eq, sql } from "drizzle-orm";
import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import { flashcardProgress, microconcepts } from "@/db/schema";
import {
  McqQuestionHelper,
  MediaItemModel,
  MicroconceptModel,
} from "@/models";

/**
 * Async PostgreSQL data access repository for `microconcepts` and
 * `flashcard_progress`. Handles chapter card hydration, aggregate mastery
 * counts, and transactional progress upserts.
 */
export class MicroconceptRepository {
  private _dbManager: DatabaseManager;

  /**
   * Initializes the repository with an injected `DatabaseManager`.
   */
  constructor(dbManager: DatabaseManager) {
    this._dbManager = dbManager;
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
  }

  /**
   * Retrieves a single microconcept with the user's current `flashcard_progress`
   * and `pgvector` `accepted_embedding`.
   */
  public async findById(
    microconceptId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<MicroconceptModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select({
        id: microconcepts.id,
        chapterId: microconcepts.chapterId,
        conceptTitle: microconcepts.conceptTitle,
        slideRange: microconcepts.slideRange,
        orderIndex: microconcepts.orderIndex,
        slug: microconcepts.slug,
        title: microconcepts.title,
        explanationMarkdown: microconcepts.explanationMarkdown,
        examplesMarkdown: microconcepts.examplesMarkdown,
        mediaJson: microconcepts.mediaJson,
        prompt: microconcepts.prompt,
        questionType: microconcepts.questionType,
        mcqOptionsJson: microconcepts.mcqOptionsJson,
        mcqCorrectIndicesJson: microconcepts.mcqCorrectIndicesJson,
        mcqMultiSelect: microconcepts.mcqMultiSelect,
        acceptedAnswer: microconcepts.acceptedAnswer,
        acceptedEmbedding: microconcepts.acceptedEmbedding,
        workedSolutionMarkdown: microconcepts.workedSolutionMarkdown,
        status: flashcardProgress.status,
        attemptsCount: flashcardProgress.attemptsCount,
        lastUserAnswer: flashcardProgress.lastUserAnswer,
        lastSimilarityScore: flashcardProgress.lastSimilarityScore,
      })
      .from(microconcepts)
      .leftJoin(
        flashcardProgress,
        and(
          eq(flashcardProgress.microconceptId, microconcepts.id),
          eq(flashcardProgress.userId, userId)
        )
      )
      .where(eq(microconcepts.id, microconceptId))
      .limit(1);

    if (!row) {
      return null;
    }

    return new MicroconceptModel({
      id: row.id,
      chapterId: row.chapterId,
      conceptTitle: row.conceptTitle,
      slideRange: row.slideRange,
      orderIndex: row.orderIndex,
      slug: row.slug,
      title: row.title,
      explanationMarkdown: row.explanationMarkdown,
      examplesMarkdown: row.examplesMarkdown,
      media: MediaItemModel.parseJsonList(row.mediaJson),
      prompt: row.prompt,
      questionType: row.questionType,
      mcqOptions: McqQuestionHelper.parseStringArrayJson(row.mcqOptionsJson),
      mcqCorrectIndices: McqQuestionHelper.parseNumberArrayJson(
        row.mcqCorrectIndicesJson
      ),
      mcqMultiSelect: row.mcqMultiSelect,
      acceptedAnswer: row.acceptedAnswer,
      acceptedEmbedding: row.acceptedEmbedding ?? null,
      workedSolutionMarkdown: row.workedSolutionMarkdown,
      status: row.status ?? "unseen",
      attemptsCount: row.attemptsCount ?? 0,
      lastUserAnswer: row.lastUserAnswer ?? null,
      lastSimilarityScore: row.lastSimilarityScore ?? null,
    });
  }

  /**
   * Retrieves all microconcepts for a chapter left-joined with the user's
   * `flashcard_progress`, ordered by `order_index, id`.
   */
  public async findWithProgressByChapterId(
    chapterId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<MicroconceptModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        id: microconcepts.id,
        chapterId: microconcepts.chapterId,
        conceptTitle: microconcepts.conceptTitle,
        slideRange: microconcepts.slideRange,
        orderIndex: microconcepts.orderIndex,
        slug: microconcepts.slug,
        title: microconcepts.title,
        explanationMarkdown: microconcepts.explanationMarkdown,
        examplesMarkdown: microconcepts.examplesMarkdown,
        mediaJson: microconcepts.mediaJson,
        prompt: microconcepts.prompt,
        questionType: microconcepts.questionType,
        mcqOptionsJson: microconcepts.mcqOptionsJson,
        mcqCorrectIndicesJson: microconcepts.mcqCorrectIndicesJson,
        mcqMultiSelect: microconcepts.mcqMultiSelect,
        acceptedAnswer: microconcepts.acceptedAnswer,
        acceptedEmbedding: microconcepts.acceptedEmbedding,
        workedSolutionMarkdown: microconcepts.workedSolutionMarkdown,
        status: flashcardProgress.status,
        attemptsCount: flashcardProgress.attemptsCount,
        lastUserAnswer: flashcardProgress.lastUserAnswer,
        lastSimilarityScore: flashcardProgress.lastSimilarityScore,
      })
      .from(microconcepts)
      .leftJoin(
        flashcardProgress,
        and(
          eq(flashcardProgress.microconceptId, microconcepts.id),
          eq(flashcardProgress.userId, userId)
        )
      )
      .where(eq(microconcepts.chapterId, chapterId))
      .orderBy(asc(microconcepts.orderIndex), asc(microconcepts.id));

    return rows.map(
      (row) =>
        new MicroconceptModel({
          id: row.id,
          chapterId: row.chapterId,
          conceptTitle: row.conceptTitle,
          slideRange: row.slideRange,
          orderIndex: row.orderIndex,
          slug: row.slug,
          title: row.title,
          explanationMarkdown: row.explanationMarkdown,
          examplesMarkdown: row.examplesMarkdown,
          media: MediaItemModel.parseJsonList(row.mediaJson),
          prompt: row.prompt,
          questionType: row.questionType,
          mcqOptions: McqQuestionHelper.parseStringArrayJson(
            row.mcqOptionsJson
          ),
          mcqCorrectIndices: McqQuestionHelper.parseNumberArrayJson(
            row.mcqCorrectIndicesJson
          ),
          mcqMultiSelect: row.mcqMultiSelect,
          acceptedAnswer: row.acceptedAnswer,
          acceptedEmbedding: row.acceptedEmbedding ?? null,
          workedSolutionMarkdown: row.workedSolutionMarkdown,
          status: row.status ?? "unseen",
          attemptsCount: row.attemptsCount ?? 0,
          lastUserAnswer: row.lastUserAnswer ?? null,
          lastSimilarityScore: row.lastSimilarityScore ?? null,
        })
    );
  }

  /**
   * Aggregates total and mastered flashcard counts per `chapterId` for the
   * user's syllabus view.
   */
  public async getChapterFlashcardStats(
    userId: string,
    tx?: DbExecutor
  ): Promise<Map<number, { total: number; mastered: number }>> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        chapterId: microconcepts.chapterId,
        status: flashcardProgress.status,
      })
      .from(microconcepts)
      .leftJoin(
        flashcardProgress,
        and(
          eq(flashcardProgress.microconceptId, microconcepts.id),
          eq(flashcardProgress.userId, userId)
        )
      );

    const stats = new Map<number, { total: number; mastered: number }>();
    for (const row of rows) {
      const current = stats.get(row.chapterId) ?? { total: 0, mastered: 0 };
      current.total += 1;
      if (row.status === "mastered") {
        current.mastered += 1;
      }
      stats.set(row.chapterId, current);
    }

    return stats;
  }

  /**
   * Upserts per-user `flashcard_progress` via `onConflictDoUpdate` using the
   * model's getters (`status`, `attemptsCount`, `lastUserAnswer`,
   * `lastSimilarityScore`, `updatedAt: sql\`NOW()\``).
   */
  public async upsertProgress(
    model: MicroconceptModel,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .insert(flashcardProgress)
      .values({
        userId,
        microconceptId: model.id,
        status: model.status,
        attemptsCount: model.attemptsCount,
        lastUserAnswer: model.lastUserAnswer,
        lastSimilarityScore: model.lastSimilarityScore,
        updatedAt: sql`NOW()`,
      })
      .onConflictDoUpdate({
        target: [flashcardProgress.userId, flashcardProgress.microconceptId],
        set: {
          status: model.status,
          attemptsCount: model.attemptsCount,
          lastUserAnswer: model.lastUserAnswer,
          lastSimilarityScore: model.lastSimilarityScore,
          updatedAt: sql`NOW()`,
        },
      });
  }

  /**
   * Checks whether a chapter has at least one microconcept and every
   * microconcept has status `"mastered"` for the given user.
   */
  public async areAllMasteredInChapter(
    chapterId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<boolean> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        status: flashcardProgress.status,
      })
      .from(microconcepts)
      .leftJoin(
        flashcardProgress,
        and(
          eq(flashcardProgress.microconceptId, microconcepts.id),
          eq(flashcardProgress.userId, userId)
        )
      )
      .where(eq(microconcepts.chapterId, chapterId));

    return rows.length > 0 && rows.every((card) => card.status === "mastered");
  }
}
