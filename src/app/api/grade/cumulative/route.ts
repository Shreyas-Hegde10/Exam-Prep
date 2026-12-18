import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, examAttempts, examQuestions } from "@/db/schema";
import {
  getExamThreshold,
  gradeAgainstEmbedding,
  handleGradingError,
  jsonError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/grading";
import {
  gradeCumulativeRequestSchema,
  type GradeCumulativeResponse,
} from "@/lib/types";

const CUMULATIVE_EXAM_CHAPTER_SENTINEL = 0;

export async function POST(request: Request): Promise<Response> {
  const parsedBody = await parseJsonBody(request, gradeCumulativeRequestSchema);
  if (!parsedBody.success) {
    return parsedBody.response;
  }

  const { questionId, userAnswer } = parsedBody.data;

  const question = db
    .select({
      id: examQuestions.id,
      acceptedEmbedding: examQuestions.acceptedEmbedding,
      workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
      chapterNumber: chapters.chapterNumber,
    })
    .from(examQuestions)
    .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
    .where(eq(examQuestions.id, questionId))
    .get();

  if (!question) {
    return jsonError(`Exam question ${questionId} not found.`, 404);
  }

  if (question.chapterNumber < 1 || question.chapterNumber > 5) {
    return jsonError(
      `Question ${questionId} is outside Chapters 1–5.`,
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
    return handleGradingError(error, "POST /api/grade/cumulative");
  }

  const { isCorrect, score } = gradeResult;

  try {
    db.insert(examAttempts)
      .values({
        examChapterNumber: CUMULATIVE_EXAM_CHAPTER_SENTINEL,
        questionId: question.id,
        userAnswer,
        similarityScore: score,
        isCorrect: isCorrect ? 1 : 0,
      })
      .run();
  } catch (error) {
    console.error("POST /api/grade/cumulative DB insert failed", {
      error,
      questionId,
    });
    return jsonError("Failed to record cumulative exam attempt.", 500);
  }

  const payload: GradeCumulativeResponse = {
    isCorrect,
    score,
    threshold,
    workedSolutionMarkdown: question.workedSolutionMarkdown,
  };

  return jsonNoStore(payload);
}
