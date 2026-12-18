import { and, asc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { carryoverQueue, chapters, examQuestions } from "@/db/schema";
import {
  ensureDynamicRequest,
  formatCarryoverBadge,
  jsonError,
  jsonNoStore,
  parseChapterNumber,
  parseMediaJson,
  toChapterMeta,
} from "@/lib/grading";
import type { ExamQuestionItem, ExamWorkspaceResponse } from "@/lib/types";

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

    const [chapterQuestionRows, carryoverRows] = await Promise.all([
      db
        .select({
          id: examQuestions.id,
          chapterId: examQuestions.chapterId,
          orderIndex: examQuestions.orderIndex,
          slug: examQuestions.slug,
          promptMarkdown: examQuestions.promptMarkdown,
          mediaJson: examQuestions.mediaJson,
          workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        })
        .from(examQuestions)
        .where(eq(examQuestions.chapterId, chapter.id))
        .orderBy(asc(examQuestions.orderIndex), asc(examQuestions.id)),
      db
        .select({
          id: examQuestions.id,
          chapterId: examQuestions.chapterId,
          orderIndex: examQuestions.orderIndex,
          slug: examQuestions.slug,
          promptMarkdown: examQuestions.promptMarkdown,
          mediaJson: examQuestions.mediaJson,
          workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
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
            lt(carryoverQueue.originChapterNumber, chapterNumber)
          )
        )
        .orderBy(
          asc(carryoverQueue.originChapterNumber),
          asc(examQuestions.orderIndex),
          asc(examQuestions.id)
        ),
    ]);

    const chapterQuestions: ExamQuestionItem[] = chapterQuestionRows.map(
      (row) => ({
        id: row.id,
        chapterId: row.chapterId,
        orderIndex: row.orderIndex,
        slug: row.slug,
        promptMarkdown: row.promptMarkdown,
        media: parseMediaJson(row.mediaJson),
        workedSolutionMarkdown: row.workedSolutionMarkdown,
        isCarryover: false,
        originChapterNumber: chapterNumber,
        carryoverBadgeText: null,
      })
    );

    const carryoverQuestions: ExamQuestionItem[] = carryoverRows.map((row) => ({
      id: row.id,
      chapterId: row.chapterId,
      orderIndex: row.orderIndex,
      slug: row.slug,
      promptMarkdown: row.promptMarkdown,
      media: parseMediaJson(row.mediaJson),
      workedSolutionMarkdown: row.workedSolutionMarkdown,
      isCarryover: true,
      originChapterNumber: row.originChapterNumber,
      carryoverBadgeText: formatCarryoverBadge(row.originChapterNumber),
    }));

    const questions = [...chapterQuestions, ...carryoverQuestions];

    const payload: ExamWorkspaceResponse = {
      chapter: toChapterMeta(chapter),
      totalCount: questions.length,
      chapterQuestionCount: chapterQuestions.length,
      carryoverCount: carryoverQuestions.length,
      questions,
    };

    return jsonNoStore(payload);
  } catch (error) {
    console.error(`[GET /api/chapters/${chapterNumber}/exam] Failed:`, error);
    return jsonError("Failed to load chapter exam.", 500);
  }
}
