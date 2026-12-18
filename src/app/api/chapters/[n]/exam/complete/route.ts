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
    const result = await db.transaction<ExamCompleteResponse | null>(
      async (tx) => {
        const [chapter] = await tx
          .select()
          .from(chapters)
          .where(eq(chapters.chapterNumber, chapterNumber))
          .limit(1);

        if (!chapter) {
          return null;
        }

        const latestAttempts = await getLatestExamAttemptsForChapter(
          chapterNumber,
          tx
        );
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

        await tx
          .update(chapters)
          .set({ examCompleted: true })
          .where(eq(chapters.id, chapter.id));

        const [nextChapter] = await tx
          .select({
            id: chapters.id,
            chapterNumber: chapters.chapterNumber,
          })
          .from(chapters)
          .where(eq(chapters.chapterNumber, chapterNumber + 1))
          .limit(1);

        let unlockedChapterNumber: number | null = null;
        let queuedForNextChapter: CarryoverQueuedQuestion[] = [];

        if (nextChapter) {
          await tx
            .update(chapters)
            .set({ isUnlocked: true })
            .where(eq(chapters.id, nextChapter.id));

          unlockedChapterNumber = nextChapter.chapterNumber;

          const activeQueue = await tx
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
            );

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
      }
    );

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
