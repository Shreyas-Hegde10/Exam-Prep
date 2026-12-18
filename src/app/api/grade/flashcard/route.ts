import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, flashcardProgress, microconcepts } from "@/db/schema";
import {
  getFlashcardThreshold,
  gradeAgainstEmbedding,
  handleGradingError,
  jsonError,
  jsonNoStore,
  parseJsonBody,
} from "@/lib/grading";
import {
  gradeFlashcardRequestSchema,
  type FlashcardStatus,
  type GradeFlashcardResponse,
} from "@/lib/types";

export async function POST(request: Request): Promise<Response> {
  const parsedBody = await parseJsonBody(request, gradeFlashcardRequestSchema);
  if (!parsedBody.success) {
    return parsedBody.response;
  }

  const { microconceptId, userAnswer } = parsedBody.data;

  const [microconcept] = await db
    .select({
      id: microconcepts.id,
      chapterId: microconcepts.chapterId,
      acceptedEmbedding: microconcepts.acceptedEmbedding,
      workedSolutionMarkdown: microconcepts.workedSolutionMarkdown,
    })
    .from(microconcepts)
    .where(eq(microconcepts.id, microconceptId))
    .limit(1);

  if (!microconcept) {
    return jsonError(`Microconcept ${microconceptId} not found.`, 404);
  }

  const threshold = getFlashcardThreshold();
  let gradeResult: { isCorrect: boolean; score: number };

  try {
    gradeResult = await gradeAgainstEmbedding(
      userAnswer,
      microconcept.acceptedEmbedding,
      threshold
    );
  } catch (error) {
    return handleGradingError(error, "POST /api/grade/flashcard");
  }

  const { isCorrect, score } = gradeResult;
  const newStatus: FlashcardStatus = isCorrect ? "mastered" : "wrong";

  try {
    const allMastered = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: flashcardProgress.id,
          attemptsCount: flashcardProgress.attemptsCount,
        })
        .from(flashcardProgress)
        .where(eq(flashcardProgress.microconceptId, microconcept.id))
        .limit(1);

      if (existing) {
        await tx
          .update(flashcardProgress)
          .set({
            status: newStatus,
            attemptsCount: existing.attemptsCount + 1,
            lastUserAnswer: userAnswer,
            lastSimilarityScore: score,
            updatedAt: sql`NOW()`,
          })
          .where(eq(flashcardProgress.id, existing.id));
      } else {
        await tx.insert(flashcardProgress).values({
          microconceptId: microconcept.id,
          status: newStatus,
          attemptsCount: 1,
          lastUserAnswer: userAnswer,
          lastSimilarityScore: score,
        });
      }

      const chapterCards = await tx
        .select({
          status: flashcardProgress.status,
        })
        .from(microconcepts)
        .leftJoin(
          flashcardProgress,
          eq(flashcardProgress.microconceptId, microconcepts.id)
        )
        .where(eq(microconcepts.chapterId, microconcept.chapterId));

      const masteredAll =
        chapterCards.length > 0 &&
        chapterCards.every((card) => card.status === "mastered");

      if (masteredAll) {
        await tx
          .update(chapters)
          .set({ flashcardsMastered: true })
          .where(eq(chapters.id, microconcept.chapterId));
      }

      return masteredAll;
    });

    const payload: GradeFlashcardResponse = {
      isCorrect,
      score,
      threshold,
      workedSolutionMarkdown: microconcept.workedSolutionMarkdown,
      status: newStatus,
      allMastered,
    };

    return jsonNoStore(payload);
  } catch (error) {
    console.error("[POST /api/grade/flashcard] Database error:", error);
    return jsonError("Failed to record flashcard grade.", 500);
  }
}
