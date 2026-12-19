import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { type z } from "zod";
import { db, type DbExecutor } from "@/db";
import { chapters, examAttempts, examQuestions } from "@/db/schema";
import {
  cosineSimilarity,
  EmbeddingServiceError,
  getEmbedding,
  isBlankAnswer,
} from "./embeddings";
import {
  mediaItemSchema,
  type ChapterMeta,
  type ExamScoreBreakdown,
  type MediaItem,
} from "./types";

export const DEFAULT_FLASHCARD_THRESHOLD = 0.78;
export const DEFAULT_EXAM_THRESHOLD = 0.75;

/**
 * Thrown when a reference row in SQLite is missing its precomputed embedding BLOB.
 */
export class MissingReferenceEmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingReferenceEmbeddingError";
  }
}

/**
 * Marks GET Route Handlers as dynamic under Next.js Cache Components so
 * synchronous better-sqlite3 reads are never prerendered at build time.
 */
export async function ensureDynamicRequest(): Promise<void> {
  try {
    await connection();
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("was called outside a request scope")
    ) {
      return;
    }
    throw error;
  }
}

/**
 * Parses a positive integer chapter number from a dynamic route segment.
 */
export function parseChapterNumber(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1) {
    return null;
  }
  return num;
}

/**
 * Formats the carry-over badge text required by PRD Section 5 Flow B.
 */
export function formatCarryoverBadge(originChapterNumber: number): string {
  return `Previous question from Chapter#${originChapterNumber}`;
}

/**
 * Safely parses stored media_json strings into validated MediaItem arrays.
 */
export function parseMediaJson(raw: string | null | undefined): MediaItem[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const items: MediaItem[] = [];
    for (const entry of parsed) {
      const validated = mediaItemSchema.safeParse(entry);
      if (validated.success) {
        items.push({
          src: validated.data.src,
          alt: validated.data.alt ?? "",
          ...(validated.data.caption !== undefined
            ? { caption: validated.data.caption }
            : {}),
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

export function jsonNoStore<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function jsonError(
  message: string,
  status: number,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    details === undefined
      ? { error: message }
      : { error: message, details },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

/**
 * Parses and validates a JSON request body against a Zod schema.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<
  { success: true; data: T } | { success: false; response: NextResponse }
> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      success: false,
      response: jsonError("Request body must be valid JSON.", 400),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      success: false,
      response: jsonError(
        "Invalid request payload.",
        400,
        parsed.error.issues
      ),
    };
  }

  return { success: true, data: parsed.data };
}

function getSimilarityThreshold(
  envKey: "FLASHCARD_SIMILARITY_THRESHOLD" | "EXAM_SIMILARITY_THRESHOLD",
  fallback: number
): number {
  const raw = process.env[envKey];
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < -1 || parsed > 1) {
    return fallback;
  }
  return parsed;
}

export function getFlashcardThreshold(): number {
  return getSimilarityThreshold(
    "FLASHCARD_SIMILARITY_THRESHOLD",
    DEFAULT_FLASHCARD_THRESHOLD
  );
}

export function getExamThreshold(): number {
  return getSimilarityThreshold(
    "EXAM_SIMILARITY_THRESHOLD",
    DEFAULT_EXAM_THRESHOLD
  );
}

/**
 * Grades a user's free-response answer against a precomputed pgvector embedding.
 * Blank answers return score = 0 and isCorrect = false without calling Gemini.
 */
export async function gradeAgainstEmbedding(
  userAnswer: string,
  acceptedEmbedding: number[] | Float32Array | null,
  threshold: number
): Promise<{ isCorrect: boolean; score: number }> {
  if (isBlankAnswer(userAnswer)) {
    return { isCorrect: false, score: 0 };
  }

  if (!acceptedEmbedding || acceptedEmbedding.length === 0) {
    throw new MissingReferenceEmbeddingError(
      "Missing precomputed accepted_embedding in database. Run db:seed first."
    );
  }

  const userVec = await getEmbedding(userAnswer);
  const score = cosineSimilarity(userVec, acceptedEmbedding);
  return {
    isCorrect: score >= threshold,
    score,
  };
}

/**
 * Maps grading failures to appropriate HTTP responses (503 for Gemini outages, 500 otherwise).
 */
export function handleGradingError(error: unknown, context: string): NextResponse {
  if (error instanceof EmbeddingServiceError) {
    console.error(`[${context}] Embedding service error:`, error.message);
    return jsonError(error.message, 503);
  }
  if (error instanceof MissingReferenceEmbeddingError) {
    console.error(`[${context}] Reference embedding missing:`, error.message);
    return jsonError(error.message, 500);
  }
  console.error(`[${context}] Unexpected grading error:`, error);
  return jsonError("Internal server error.", 500);
}

export interface LatestExamAttemptSummary {
  questionId: number;
  isCorrect: boolean;
  originChapterNumber: number;
}

/**
 * Deduplicates exam_attempts for a chapter exam down to the latest attempt per questionId.
 */
export async function getLatestExamAttemptsForChapter(
  examChapterNumber: number,
  client: DbExecutor = db
): Promise<LatestExamAttemptSummary[]> {
  const rows = await client
    .select({
      id: examAttempts.id,
      questionId: examAttempts.questionId,
      isCorrect: examAttempts.isCorrect,
      originChapterNumber: chapters.chapterNumber,
    })
    .from(examAttempts)
    .innerJoin(examQuestions, eq(examAttempts.questionId, examQuestions.id))
    .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
    .where(eq(examAttempts.examChapterNumber, examChapterNumber))
    .orderBy(desc(examAttempts.id));

  const seenQuestions = new Set<number>();
  const latest: LatestExamAttemptSummary[] = [];

  for (const row of rows) {
    if (seenQuestions.has(row.questionId)) {
      continue;
    }
    seenQuestions.add(row.questionId);
    latest.push({
      questionId: row.questionId,
      isCorrect: row.isCorrect,
      originChapterNumber: row.originChapterNumber,
    });
  }

  return latest;
}

export function toChapterMeta(row: {
  id: number;
  courseSlug?: string;
  chapterNumber: number;
  title: string;
  isUnlocked: boolean;
  examUnlocked?: boolean;
  flashcardsMastered: boolean;
  examCompleted: boolean;
}): ChapterMeta {
  return {
    id: row.id,
    courseSlug: row.courseSlug ?? "2ga3",
    chapterNumber: row.chapterNumber,
    title: row.title,
    isUnlocked: row.isUnlocked,
    examUnlocked:
      row.examUnlocked ?? Boolean(row.flashcardsMastered || row.examCompleted),
    flashcardsMastered: row.flashcardsMastered,
    examCompleted: row.examCompleted,
  };
}

export function buildExamScoreBreakdown(
  attempts: LatestExamAttemptSummary[]
): ExamScoreBreakdown {
  const total = attempts.length;
  const correct = attempts.filter((attempt) => attempt.isCorrect).length;
  const incorrect = total - correct;
  const scorePercent = total > 0 ? Math.round((correct / total) * 100) : 0;
  return {
    total,
    correct,
    incorrect,
    scorePercent,
  };
}
