import { and, asc, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import { carryoverQueue, chapters, examQuestions } from "@/db/schema";
import {
  buildExamScoreBreakdown,
  formatCarryoverBadge,
  getLatestExamAttemptsForChapter,
  jsonError,
  jsonNoStore,
  parseChapterNumber,
} from "@/lib/grading";
import type {
  CarryoverQueuedQuestion,
  ExamCompleteResponse,
} from "@/lib/types";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function POST(
  _request: Request,
  context: RouteParams
): Promise<Response> {
  const { n } = await context.params;
  const chapterNumber = parseChapterNumber(n);
  if (chapterNumber === null) {
    return jsonError("Invalid chapter number.", 400);
  }

  try {
    const result = db.transaction<ExamCompleteResponse | null>((tx) => {
      const chapter = tx
        .select()
        .from(chapters)
        .where(eq(chapters.chapterNumber, chapterNumber))
        .get();

      if (!chapter) {
        return null;
      }

      const latestAttempts = getLatestExamAttemptsForChapter(chapterNumber, tx);
      const overall = buildExamScoreBreakdown(latestAttempts);
      const chapterBreakdown = buildExamScoreBreakdown(
        latestAttempts.filter(
          (attempt) => attempt.originChapterNumber === chapterNumber
        )
      );
      const carryoverBreakdown = buildExamScoreBreakdown(
        latestAttempts.filter(
          (attempt) => attempt.originChapterNumber < chapterNumber
        )
      );

      tx.update(chapters)
        .set({ examCompleted: 1 })
        .where(eq(chapters.id, chapter.id))
        .run();

      const nextChapter = tx
        .select({
          id: chapters.id,
          chapterNumber: chapters.chapterNumber,
        })
        .from(chapters)
        .where(eq(chapters.chapterNumber, chapterNumber + 1))
        .get();

      let unlockedChapterNumber: number | null = null;
      let queuedForNextChapter: CarryoverQueuedQuestion[] = [];

      if (nextChapter) {
        tx.update(chapters)
          .set({ isUnlocked: 1 })
          .where(eq(chapters.id, nextChapter.id))
          .run();

        unlockedChapterNumber = nextChapter.chapterNumber;

        const activeQueue = tx
          .select({
            questionId: examQuestions.id,
            slug: examQuestions.slug,
            promptMarkdown: examQuestions.promptMarkdown,
            originChapterNumber: carryoverQueue.originChapterNumber,
          })
          .from(carryoverQueue)
          .innerJoin(
            examQuestions,
            eq(carryoverQueue.questionId, examQuestions.id)
          )
          .where(
            and(
              eq(carryoverQueue.status, "active"),
              lte(carryoverQueue.originChapterNumber, chapterNumber)
            )
          )
          .orderBy(
            asc(carryoverQueue.originChapterNumber),
            asc(examQuestions.orderIndex),
            asc(examQuestions.id)
          )
          .all();

        queuedForNextChapter = activeQueue.map((row) => ({
          questionId: row.questionId,
          slug: row.slug,
          promptMarkdown: row.promptMarkdown,
          originChapterNumber: row.originChapterNumber,
          carryoverBadgeText: formatCarryoverBadge(row.originChapterNumber),
        }));
      }

      return {
        chapterNumber,
        unlockedChapterNumber,
        examCompleted: true,
        totalQuestions: overall.total,
        correctCount: overall.correct,
        incorrectCount: overall.incorrect,
        scorePercent: overall.scorePercent,
        chapterBreakdown,
        carryoverBreakdown,
        queuedForNextChapter,
      };
    });

    if (!result) {
      return jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    return jsonNoStore(result);
  } catch (error) {
    console.error(
      `[POST /api/chapters/${chapterNumber}/exam/complete] Failed:`,
      error
    );
    return jsonError("Failed to complete chapter exam.", 500);
  }
}
