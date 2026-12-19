import { and, asc, eq, sql } from "drizzle-orm";
import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import { chapters, userChapterProgress } from "@/db/schema";
import { ChapterModel, type CourseModel } from "@/models";

/**
 * Async PostgreSQL data access repository for the `chapters` and
 * `user_chapter_progress` tables. Provides ordered listing, lookup by chapter
 * number, and per-user boolean progression flag upserts.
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
   * Fetches all chapters sorted ascending by `chapter_number` joined with the
   * user's `user_chapter_progress` row.
   */
  public async findAllOrdered(
    userId: string,
    tx?: DbExecutor
  ): Promise<ChapterModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        chapter: chapters,
        progress: userChapterProgress,
      })
      .from(chapters)
      .leftJoin(
        userChapterProgress,
        and(
          eq(userChapterProgress.chapterId, chapters.id),
          eq(userChapterProgress.userId, userId)
        )
      )
      .orderBy(asc(chapters.chapterNumber));

    return rows.map((row) => ChapterModel.fromRow(row.chapter, row.progress));
  }

  /**
   * Fetches all chapters for a specific course sorted ascending by
   * `chapter_number` joined with the user's `user_chapter_progress` row.
   */
  public async findAllOrderedByCourse(
    course: CourseModel,
    userId: string,
    tx?: DbExecutor
  ): Promise<ChapterModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        chapter: chapters,
        progress: userChapterProgress,
      })
      .from(chapters)
      .leftJoin(
        userChapterProgress,
        and(
          eq(userChapterProgress.chapterId, chapters.id),
          eq(userChapterProgress.userId, userId)
        )
      )
      .where(eq(chapters.courseId, course.id))
      .orderBy(asc(chapters.chapterNumber));

    return rows.map((row) =>
      ChapterModel.fromRow(row.chapter, row.progress, course)
    );
  }

  /**
   * Finds a single chapter within a specific course by its `chapterNumber`
   * joined with the user's `user_chapter_progress` row.
   */
  public async findByCourseAndChapterNumber(
    course: CourseModel,
    chapterNumber: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<ChapterModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select({
        chapter: chapters,
        progress: userChapterProgress,
      })
      .from(chapters)
      .leftJoin(
        userChapterProgress,
        and(
          eq(userChapterProgress.chapterId, chapters.id),
          eq(userChapterProgress.userId, userId)
        )
      )
      .where(
        and(
          eq(chapters.courseId, course.id),
          eq(chapters.chapterNumber, chapterNumber)
        )
      )
      .limit(1);

    return row ? ChapterModel.fromRow(row.chapter, row.progress, course) : null;
  }

  /**
   * Finds a single chapter by its `chapterNumber` (`limit(1)`) joined with the
   * user's `user_chapter_progress` row.
   */
  public async findByChapterNumber(
    chapterNumber: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<ChapterModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select({
        chapter: chapters,
        progress: userChapterProgress,
      })
      .from(chapters)
      .leftJoin(
        userChapterProgress,
        and(
          eq(userChapterProgress.chapterId, chapters.id),
          eq(userChapterProgress.userId, userId)
        )
      )
      .where(eq(chapters.chapterNumber, chapterNumber))
      .limit(1);

    return row ? ChapterModel.fromRow(row.chapter, row.progress) : null;
  }

  /**
   * Upserts `flashcards_mastered = true` for the given user and chapter.
   */
  public async markFlashcardsMastered(
    chapterId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .insert(userChapterProgress)
      .values({
        userId,
        chapterId,
        isUnlocked: true,
        flashcardsMastered: true,
        updatedAt: sql`NOW()`,
      })
      .onConflictDoUpdate({
        target: [userChapterProgress.userId, userChapterProgress.chapterId],
        set: {
          flashcardsMastered: true,
          updatedAt: sql`NOW()`,
        },
      });
  }

  /**
   * Upserts `exam_completed = true` for the given user and chapter.
   */
  public async markExamCompleted(
    chapterId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .insert(userChapterProgress)
      .values({
        userId,
        chapterId,
        isUnlocked: true,
        examCompleted: true,
        updatedAt: sql`NOW()`,
      })
      .onConflictDoUpdate({
        target: [userChapterProgress.userId, userChapterProgress.chapterId],
        set: {
          examCompleted: true,
          updatedAt: sql`NOW()`,
        },
      });
  }

  /**
   * Upserts `is_unlocked = true` for the given user and chapter.
   */
  public async unlockChapter(
    chapterId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .insert(userChapterProgress)
      .values({
        userId,
        chapterId,
        isUnlocked: true,
        updatedAt: sql`NOW()`,
      })
      .onConflictDoUpdate({
        target: [userChapterProgress.userId, userChapterProgress.chapterId],
        set: {
          isUnlocked: true,
          updatedAt: sql`NOW()`,
        },
      });
  }
}
