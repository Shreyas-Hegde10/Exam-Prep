import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  chapters,
  examQuestions,
  flashcardProgress,
  microconcepts,
} from "@/db/schema";
import {
  buildExamScoreBreakdown,
  ensureDynamicRequest,
  getLatestExamAttemptsForChapter,
  jsonError,
  jsonNoStore,
  toChapterMeta,
} from "@/lib/grading";
import type { ChapterSummary, ChaptersResponse } from "@/lib/types";

export async function GET(): Promise<Response> {
  await ensureDynamicRequest();

  try {
    const [chapterRows, flashcardRows, examQuestionRows] = await Promise.all([
      db.select().from(chapters).orderBy(asc(chapters.chapterNumber)),
      db
        .select({
          chapterId: microconcepts.chapterId,
          status: flashcardProgress.status,
        })
        .from(microconcepts)
        .leftJoin(
          flashcardProgress,
          eq(flashcardProgress.microconceptId, microconcepts.id)
        ),
      db
        .select({
          chapterId: examQuestions.chapterId,
        })
        .from(examQuestions),
    ]);

    const flashcardStats = new Map<
      number,
      { total: number; mastered: number }
    >();
    for (const row of flashcardRows) {
      const current = flashcardStats.get(row.chapterId) ?? {
        total: 0,
        mastered: 0,
      };
      current.total += 1;
      if (row.status === "mastered") {
        current.mastered += 1;
      }
      flashcardStats.set(row.chapterId, current);
    }

    const examQuestionCounts = new Map<number, number>();
    for (const row of examQuestionRows) {
      examQuestionCounts.set(
        row.chapterId,
        (examQuestionCounts.get(row.chapterId) ?? 0) + 1
      );
    }

    const result: ChapterSummary[] = await Promise.all(
      chapterRows.map(async (ch) => {
        const fc = flashcardStats.get(ch.id) ?? { total: 0, mastered: 0 };
        const totalExamQuestions = examQuestionCounts.get(ch.id) ?? 0;

        let examScorePercent: number | null = null;
        if (ch.examCompleted) {
          const latestAttempts = await getLatestExamAttemptsForChapter(
            ch.chapterNumber
          );
          if (latestAttempts.length > 0) {
            examScorePercent =
              buildExamScoreBreakdown(latestAttempts).scorePercent;
          }
        }

        return {
          ...toChapterMeta(ch),
          totalFlashcards: fc.total,
          masteredFlashcards: fc.mastered,
          totalExamQuestions,
          examScorePercent,
        };
      })
    );

    const payload: ChaptersResponse = { chapters: result };
    return jsonNoStore(payload);
  } catch (error) {
    console.error("[GET /api/chapters] Failed to load chapters:", error);
    return jsonError("Failed to load chapters.", 500);
  }
}
