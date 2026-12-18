import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  carryoverQueue,
  chapters,
  examAttempts,
  examQuestions,
} from "@/db/schema";
import {
  getExamThreshold,
  gradeAgainstEmbedding,
  handleGradingError,
  jsonError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/grading";
import { gradeExamRequestSchema, type GradeExamResponse } from "@/lib/types";

export async function POST(request: Request): Promise<Response> {
  const parsedBody = await parseJsonBody(request, gradeExamRequestSchema);
  if (!parsedBody.success) {
    return parsedBody.response;
  }

  const { examChapterNumber, questionId, userAnswer } = parsedBody.data;

  const [[examChapter], [question]] = await Promise.all([
    db
      .select({ id: chapters.id })
      .from(chapters)
      .where(eq(chapters.chapterNumber, examChapterNumber))
      .limit(1),
    db
      .select({
        id: examQuestions.id,
        acceptedEmbedding: examQuestions.acceptedEmbedding,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        questionChapterNumber: chapters.chapterNumber,
      })
      .from(examQuestions)
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(eq(examQuestions.id, questionId))
      .limit(1),
  ]);

  if (!examChapter) {
    return jsonError(`Chapter ${examChapterNumber} not found.`, 404);
  }

  if (!question) {
    return jsonError(`Exam question ${questionId} not found.`, 404);
  }

  if (question.questionChapterNumber > examChapterNumber) {
    return jsonError(
      `Question ${questionId} originates from Chapter ${question.questionChapterNumber} and cannot be graded in Chapter ${examChapterNumber} exam.`,
      400
    );
  }

  const threshold = getExamThreshold();
  let gradeResult: { isCorrect: boolean; score: number };

  try {
    gradeResult = await gradeAgainstEmbedding(
      userAnswer,
      question.acceptedEmbedding,
      threshold
    );
  } catch (error) {
    return handleGradingError(error, "POST /api/grade/exam");
  }

  const { isCorrect, score } = gradeResult;

  try {
    const { queuedForNextChapter, retiredFromCarryover } = await db.transaction(
      async (tx) => {
        await tx.insert(examAttempts).values({
          examChapterNumber,
          questionId: question.id,
          userAnswer,
          similarityScore: score,
          isCorrect,
        });

        const [existingCarryover] = await tx
          .select({
            id: carryoverQueue.id,
            status: carryoverQueue.status,
          })
          .from(carryoverQueue)
          .where(eq(carryoverQueue.questionId, question.id))
          .limit(1);

        if (!isCorrect) {
          if (existingCarryover) {
            await tx
              .update(carryoverQueue)
              .set({
                status: "active",
                originChapterNumber: question.questionChapterNumber,
                updatedAt: sql`NOW()`,
              })
              .where(eq(carryoverQueue.id, existingCarryover.id));
          } else {
            await tx.insert(carryoverQueue).values({
              questionId: question.id,
              originChapterNumber: question.questionChapterNumber,
              status: "active",
            });
          }

          return {
            queuedForNextChapter: true,
            retiredFromCarryover: false,
          };
        }

        if (existingCarryover) {
          await tx
            .update(carryoverQueue)
            .set({
              status: "retired",
              updatedAt: sql`NOW()`,
            })
            .where(eq(carryoverQueue.id, existingCarryover.id));

          return {
            queuedForNextChapter: false,
            retiredFromCarryover: existingCarryover.status === "active",
          };
        }

        return {
          queuedForNextChapter: false,
          retiredFromCarryover: false,
        };
      }
    );

    const payload: GradeExamResponse = {
      isCorrect,
      score,
      threshold,
      workedSolutionMarkdown: question.workedSolutionMarkdown,
      queuedForNextChapter,
      retiredFromCarryover,
    };

    return jsonNoStore(payload);
  } catch (error) {
    console.error("[POST /api/grade/exam] Database error:", error);
    return jsonError("Failed to record exam grade.", 500);
  }
}
