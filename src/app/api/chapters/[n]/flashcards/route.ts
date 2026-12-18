import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, flashcardProgress, microconcepts } from "@/db/schema";
import {
  ensureDynamicRequest,
  jsonError,
  jsonNoStore,
  parseChapterNumber,
  parseMediaJson,
  toChapterMeta,
} from "@/lib/grading";
import type {
  FlashcardItem,
  FlashcardStatus,
  FlashcardWorkspaceMode,
  FlashcardWorkspaceResponse,
} from "@/lib/types";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function GET(
  _request: Request,
  context: RouteParams
): Promise<Response> {
  await ensureDynamicRequest();

  const { n } = await context.params;
  const chapterNumber = parseChapterNumber(n);
  if (chapterNumber === null) {
    return jsonError("Invalid chapter number.", 400);
  }

  try {
    const [chapter] = await db
      .select()
      .from(chapters)
      .where(eq(chapters.chapterNumber, chapterNumber))
      .limit(1);

    if (!chapter) {
      return jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    const rows = await db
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
        workedSolutionMarkdown: microconcepts.workedSolutionMarkdown,
        status: flashcardProgress.status,
        attemptsCount: flashcardProgress.attemptsCount,
        lastUserAnswer: flashcardProgress.lastUserAnswer,
        lastSimilarityScore: flashcardProgress.lastSimilarityScore,
      })
      .from(microconcepts)
      .leftJoin(
        flashcardProgress,
        eq(flashcardProgress.microconceptId, microconcepts.id)
      )
      .where(eq(microconcepts.chapterId, chapter.id))
      .orderBy(asc(microconcepts.orderIndex), asc(microconcepts.id));

    let masteredCount = 0;
    let wrongCount = 0;
    let unseenCount = 0;

    const items: FlashcardItem[] = rows.map((row) => {
      const status: FlashcardStatus = row.status ?? "unseen";
      if (status === "mastered") {
        masteredCount += 1;
      } else if (status === "wrong") {
        wrongCount += 1;
      } else {
        unseenCount += 1;
      }

      return {
        id: row.id,
        chapterId: row.chapterId,
        conceptTitle: row.conceptTitle,
        slideRange: row.slideRange,
        orderIndex: row.orderIndex,
        slug: row.slug,
        title: row.title,
        explanationMarkdown: row.explanationMarkdown,
        examplesMarkdown: row.examplesMarkdown,
        media: parseMediaJson(row.mediaJson),
        prompt: row.prompt,
        workedSolutionMarkdown: row.workedSolutionMarkdown,
        status,
        attemptsCount: row.attemptsCount ?? 0,
        lastUserAnswer: row.lastUserAnswer ?? null,
        lastSimilarityScore: row.lastSimilarityScore ?? null,
      };
    });

    let mode: FlashcardWorkspaceMode;
    if (unseenCount > 0) {
      mode = "main";
    } else if (wrongCount > 0) {
      mode = "remediation";
    } else {
      mode = "completed";
    }

    const payload: FlashcardWorkspaceResponse = {
      chapter: toChapterMeta(chapter),
      mode,
      totalCount: items.length,
      masteredCount,
      wrongCount,
      unseenCount,
      microconcepts: items,
    };

    return jsonNoStore(payload);
  } catch (error) {
    console.error(
      `[GET /api/chapters/${chapterNumber}/flashcards] Failed:`,
      error
    );
    return jsonError("Failed to load chapter flashcards.", 500);
  }
}
