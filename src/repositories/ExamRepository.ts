import { and, asc, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import {
  carryoverQueue,
  chapters,
  examAttempts,
  examQuestions,
} from "@/db/schema";
import type { CarryoverQueuedQuestion } from "@/lib/types";
import {
  CarryoverItemModel,
  ExamAttemptModel,
  ExamQuestionModel,
  McqQuestionHelper,
  MediaItemModel,
} from "@/models";

/**
 * Async PostgreSQL data access repository for `exam_questions`,
 * `exam_attempts`, and `carryover_queue`. Encapsulates chapter exam queries,
 * cumulative exam range queries, attempt deduplication, and carry-over queue
 * persistence.
 */
export class ExamRepository {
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
   * Fetches a single exam question joined with its origin chapter number and
   * title (including `pgvector` `accepted_embedding`).
   */
  public async findQuestionById(
    questionId: number,
    tx?: DbExecutor
  ): Promise<ExamQuestionModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select({
        id: examQuestions.id,
        chapterId: examQuestions.chapterId,
        courseId: chapters.courseId,
        orderIndex: examQuestions.orderIndex,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        mediaJson: examQuestions.mediaJson,
        questionType: examQuestions.questionType,
        mcqOptionsJson: examQuestions.mcqOptionsJson,
        mcqCorrectIndicesJson: examQuestions.mcqCorrectIndicesJson,
        mcqMultiSelect: examQuestions.mcqMultiSelect,
        acceptedAnswer: examQuestions.acceptedAnswer,
        acceptedEmbedding: examQuestions.acceptedEmbedding,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        chapterNumber: chapters.chapterNumber,
        chapterTitle: chapters.title,
      })
      .from(examQuestions)
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(eq(examQuestions.id, questionId))
      .limit(1);

    if (!row) {
      return null;
    }

    return new ExamQuestionModel({
      id: row.id,
      chapterId: row.chapterId,
      courseId: row.courseId,
      orderIndex: row.orderIndex,
      slug: row.slug,
      promptMarkdown: row.promptMarkdown,
      media: MediaItemModel.parseJsonList(row.mediaJson),
      questionType: row.questionType,
      mcqOptions: McqQuestionHelper.parseStringArrayJson(row.mcqOptionsJson),
      mcqCorrectIndices: McqQuestionHelper.parseNumberArrayJson(
        row.mcqCorrectIndicesJson
      ),
      mcqMultiSelect: row.mcqMultiSelect,
      acceptedAnswer: row.acceptedAnswer,
      acceptedEmbedding: row.acceptedEmbedding ?? null,
      workedSolutionMarkdown: row.workedSolutionMarkdown,
      originChapterNumber: row.chapterNumber,
      isCarryover: false,
      chapterTitle: row.chapterTitle,
    });
  }

  /**
   * Fetches all native exam questions for a chapter ordered by
   * `order_index, id`.
   */
  public async findQuestionsByChapterId(
    chapterId: number,
    chapterNumber: number,
    tx?: DbExecutor
  ): Promise<ExamQuestionModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        id: examQuestions.id,
        chapterId: examQuestions.chapterId,
        orderIndex: examQuestions.orderIndex,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        mediaJson: examQuestions.mediaJson,
        questionType: examQuestions.questionType,
        mcqOptionsJson: examQuestions.mcqOptionsJson,
        mcqCorrectIndicesJson: examQuestions.mcqCorrectIndicesJson,
        mcqMultiSelect: examQuestions.mcqMultiSelect,
        acceptedAnswer: examQuestions.acceptedAnswer,
        acceptedEmbedding: examQuestions.acceptedEmbedding,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
      })
      .from(examQuestions)
      .where(eq(examQuestions.chapterId, chapterId))
      .orderBy(asc(examQuestions.orderIndex), asc(examQuestions.id));

    return rows.map(
      (row) =>
        new ExamQuestionModel({
          id: row.id,
          chapterId: row.chapterId,
          orderIndex: row.orderIndex,
          slug: row.slug,
          promptMarkdown: row.promptMarkdown,
          media: MediaItemModel.parseJsonList(row.mediaJson),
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
          originChapterNumber: chapterNumber,
          isCarryover: false,
        })
    );
  }

  /**
   * Fetches all exam questions for a course across a chapter range (e.g.,
   * Chapters 1–5 for the cumulative exam), ordered by
   * `chapter_number, order_index, id`.
   */
  public async findQuestionsInChapterRange(
    courseId: number,
    minChapter: number,
    maxChapter: number,
    tx?: DbExecutor
  ): Promise<ExamQuestionModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        id: examQuestions.id,
        chapterId: examQuestions.chapterId,
        courseId: chapters.courseId,
        orderIndex: examQuestions.orderIndex,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        mediaJson: examQuestions.mediaJson,
        questionType: examQuestions.questionType,
        mcqOptionsJson: examQuestions.mcqOptionsJson,
        mcqCorrectIndicesJson: examQuestions.mcqCorrectIndicesJson,
        mcqMultiSelect: examQuestions.mcqMultiSelect,
        acceptedAnswer: examQuestions.acceptedAnswer,
        acceptedEmbedding: examQuestions.acceptedEmbedding,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        chapterNumber: chapters.chapterNumber,
        chapterTitle: chapters.title,
      })
      .from(examQuestions)
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(
        and(
          eq(chapters.courseId, courseId),
          gte(chapters.chapterNumber, minChapter),
          lte(chapters.chapterNumber, maxChapter)
        )
      )
      .orderBy(
        asc(chapters.chapterNumber),
        asc(examQuestions.orderIndex),
        asc(examQuestions.id)
      );

    return rows.map(
      (row) =>
        new ExamQuestionModel({
          id: row.id,
          chapterId: row.chapterId,
          courseId: row.courseId,
          orderIndex: row.orderIndex,
          slug: row.slug,
          promptMarkdown: row.promptMarkdown,
          media: MediaItemModel.parseJsonList(row.mediaJson),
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
          originChapterNumber: row.chapterNumber,
          isCarryover: false,
          chapterTitle: row.chapterTitle,
        })
    );
  }

  /**
   * Returns total exam question counts per `chapterId`.
   */
  public async countQuestionsByChapter(
    tx?: DbExecutor
  ): Promise<Map<number, number>> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        chapterId: examQuestions.chapterId,
      })
      .from(examQuestions);

    const counts = new Map<number, number>();
    for (const row of rows) {
      counts.set(row.chapterId, (counts.get(row.chapterId) ?? 0) + 1);
    }

    return counts;
  }

  /**
   * Inserts a row into `exam_attempts` reading the model's getters for the given user.
   */
  public async insertAttempt(
    attempt: ExamAttemptModel,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client.insert(examAttempts).values({
      userId,
      examChapterNumber: attempt.examChapterNumber,
      questionId: attempt.questionId,
      userAnswer: attempt.userAnswer,
      similarityScore: attempt.similarityScore,
      isCorrect: attempt.isCorrect,
    });
  }

  /**
   * Queries `exam_attempts` for a user's chapter exam within a course ordered
   * newest-first and deduplicates to the latest attempt per `questionId`.
   */
  public async findLatestAttemptsForChapter(
    examChapterNumber: number,
    userId: string,
    courseId: number,
    tx?: DbExecutor
  ): Promise<ExamAttemptModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        id: examAttempts.id,
        examChapterNumber: examAttempts.examChapterNumber,
        questionId: examAttempts.questionId,
        userAnswer: examAttempts.userAnswer,
        similarityScore: examAttempts.similarityScore,
        isCorrect: examAttempts.isCorrect,
        createdAt: examAttempts.createdAt,
        originChapterNumber: chapters.chapterNumber,
      })
      .from(examAttempts)
      .innerJoin(examQuestions, eq(examAttempts.questionId, examQuestions.id))
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(
        and(
          eq(examAttempts.examChapterNumber, examChapterNumber),
          eq(examAttempts.userId, userId),
          eq(chapters.courseId, courseId)
        )
      )
      .orderBy(desc(examAttempts.id));

    const seen = new Set<number>();
    const latest: ExamAttemptModel[] = [];
    for (const row of rows) {
      if (seen.has(row.questionId)) {
        continue;
      }
      seen.add(row.questionId);
      latest.push(
        new ExamAttemptModel({
          id: row.id,
          examChapterNumber: row.examChapterNumber,
          questionId: row.questionId,
          userAnswer: row.userAnswer,
          similarityScore: row.similarityScore,
          isCorrect: row.isCorrect,
          originChapterNumber: row.originChapterNumber,
          createdAt: row.createdAt ?? null,
        })
      );
    }

    return latest;
  }

  /**
   * Returns active carry-over questions for the user within a course with
   * `origin_chapter_number < chapterNumber` for exam delivery.
   */
  public async findActiveCarryoverBeforeChapter(
    chapterNumber: number,
    userId: string,
    courseId: number,
    tx?: DbExecutor
  ): Promise<ExamQuestionModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        id: examQuestions.id,
        chapterId: examQuestions.chapterId,
        courseId: chapters.courseId,
        orderIndex: examQuestions.orderIndex,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        mediaJson: examQuestions.mediaJson,
        questionType: examQuestions.questionType,
        mcqOptionsJson: examQuestions.mcqOptionsJson,
        mcqCorrectIndicesJson: examQuestions.mcqCorrectIndicesJson,
        mcqMultiSelect: examQuestions.mcqMultiSelect,
        acceptedAnswer: examQuestions.acceptedAnswer,
        acceptedEmbedding: examQuestions.acceptedEmbedding,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        originChapterNumber: carryoverQueue.originChapterNumber,
      })
      .from(carryoverQueue)
      .innerJoin(examQuestions, eq(carryoverQueue.questionId, examQuestions.id))
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(
        and(
          eq(carryoverQueue.userId, userId),
          eq(carryoverQueue.status, "active"),
          eq(chapters.courseId, courseId),
          lt(carryoverQueue.originChapterNumber, chapterNumber)
        )
      )
      .orderBy(
        asc(carryoverQueue.originChapterNumber),
        asc(examQuestions.orderIndex),
        asc(examQuestions.id)
      );

    return rows.map(
      (row) =>
        new ExamQuestionModel({
          id: row.id,
          chapterId: row.chapterId,
          courseId: row.courseId,
          orderIndex: row.orderIndex,
          slug: row.slug,
          promptMarkdown: row.promptMarkdown,
          media: MediaItemModel.parseJsonList(row.mediaJson),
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
          originChapterNumber: row.originChapterNumber,
          isCarryover: true,
        })
    );
  }

  /**
   * Returns active carry-over questions for the user within a course with
   * `origin_chapter_number <= chapterNumber` queued for the next chapter.
   */
  public async findActiveCarryoverUpToChapter(
    chapterNumber: number,
    userId: string,
    courseId: number,
    tx?: DbExecutor
  ): Promise<CarryoverQueuedQuestion[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select({
        questionId: examQuestions.id,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        originChapterNumber: carryoverQueue.originChapterNumber,
      })
      .from(carryoverQueue)
      .innerJoin(examQuestions, eq(carryoverQueue.questionId, examQuestions.id))
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(
        and(
          eq(carryoverQueue.userId, userId),
          eq(carryoverQueue.status, "active"),
          eq(chapters.courseId, courseId),
          lte(carryoverQueue.originChapterNumber, chapterNumber)
        )
      )
      .orderBy(
        asc(carryoverQueue.originChapterNumber),
        asc(examQuestions.orderIndex),
        asc(examQuestions.id)
      );

    return rows.map((row) => {
      const item = new CarryoverItemModel({
        questionId: row.questionId,
        originChapterNumber: row.originChapterNumber,
        status: "active",
      });
      return {
        questionId: row.questionId,
        slug: row.slug,
        promptMarkdown: row.promptMarkdown,
        originChapterNumber: row.originChapterNumber,
        carryoverBadgeText: item.formatBadgeText(),
      };
    });
  }

  /**
   * Looks up an existing carry-over record for a user and question.
   */
  public async findCarryoverByQuestionId(
    questionId: number,
    userId: string,
    tx?: DbExecutor
  ): Promise<CarryoverItemModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select({
        id: carryoverQueue.id,
        questionId: carryoverQueue.questionId,
        originChapterNumber: carryoverQueue.originChapterNumber,
        status: carryoverQueue.status,
        updatedAt: carryoverQueue.updatedAt,
      })
      .from(carryoverQueue)
      .where(
        and(
          eq(carryoverQueue.questionId, questionId),
          eq(carryoverQueue.userId, userId)
        )
      )
      .limit(1);

    if (!row) {
      return null;
    }

    return new CarryoverItemModel({
      id: row.id,
      questionId: row.questionId,
      originChapterNumber: row.originChapterNumber,
      status: row.status,
      updatedAt: row.updatedAt ?? null,
    });
  }

  /**
   * Upserts a per-user `carryover_queue` row (`updatedAt: sql\`NOW()\``) via
   * `onConflictDoUpdate`.
   */
  public async saveCarryoverItem(
    item: CarryoverItemModel,
    userId: string,
    tx?: DbExecutor
  ): Promise<void> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    await client
      .insert(carryoverQueue)
      .values({
        userId,
        questionId: item.questionId,
        originChapterNumber: item.originChapterNumber,
        status: item.status,
        updatedAt: sql`NOW()`,
      })
      .onConflictDoUpdate({
        target: [carryoverQueue.userId, carryoverQueue.questionId],
        set: {
          originChapterNumber: item.originChapterNumber,
          status: item.status,
          updatedAt: sql`NOW()`,
        },
      });
  }
}
