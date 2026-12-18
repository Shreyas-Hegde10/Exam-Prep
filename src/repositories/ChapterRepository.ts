import { asc, eq } from "drizzle-orm";
import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import { chapters } from "@/db/schema";
import { ChapterModel } from "@/models";

/**
 * Async PostgreSQL data access repository for the `chapters` table. Provides
 * ordered listing, lookup by chapter number, and boolean progression flag
 * mutations.
 */
export class ChapterRepository {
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
   * Fetches all chapters sorted ascending by `chapter_number`.
   */
  public async findAllOrdered(tx?: DbExecutor): Promise<ChapterModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select()
      .from(chapters)
      .orderBy(asc(chapters.chapterNumber));

    return rows.map((row) => ChapterModel.fromRow(row));
  }

  /**
   * Finds a single chapter by its `chapterNumber` (`limit(1)`).
   */
  public async findByChapterNumber(
    chapterNumber: number,
    tx?: DbExecutor
  ): Promise<ChapterModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select()
      .from(chapters)
      .where(eq(chapters.chapterNumber, chapterNumber))
      .limit(1);

    return row ? ChapterModel.fromRow(row) : null;
  }

  /**
   * Sets `flashcards_mastered = true` for the given chapter.
   */
  public async markFlashcardsMastered(
    chapterId: number,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .update(chapters)
      .set({ flashcardsMastered: true })
      .where(eq(chapters.id, chapterId));
  }

  /**
   * Sets `exam_completed = true` for the given chapter.
   */
  public async markExamCompleted(
    chapterId: number,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .update(chapters)
      .set({ examCompleted: true })
      .where(eq(chapters.id, chapterId));
  }

  /**
   * Sets `is_unlocked = true` for the given chapter.
   */
  public async unlockChapter(
    chapterId: number,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .update(chapters)
      .set({ isUnlocked: true })
      .where(eq(chapters.id, chapterId));
  }
}
