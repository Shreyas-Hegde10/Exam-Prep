import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { chapters, examQuestions } from "@/db/schema";
import {
  ensureDynamicRequest,
  jsonError,
  jsonNoStore,
  parseMediaJson,
} from "@/lib/grading";
import type {
  CumulativeExamMode,
  CumulativeExamQuestionItem,
  CumulativeExamResponse,
} from "@/lib/types";

/**
 * Curated 10-question final exam blueprint reflecting the 90-minute topic weights:
 * - CPU (20 min): Ch 1 Performance + Ch 4 Single-Cycle Datapath
 * - RISC-V Instructions (20 min): Ch 2 Decode/RTL/Encode + C-to-RISC-V Arrays/Stack
 * - Arithmetic for Computers (15 min): Ch 3 IEEE 754 Single + Half-Precision GRS
 * - Instruction Pipeline (15 min): Ch 4 NOPs/Reordering + Forwarding/Unified Mem
 * - Memory Hierarchy (20 min): Ch 5 Cache Bit Mapping + Virtual Memory/Page Tables
 */
const WEIGHTED_FINAL_SLUGS: readonly string[] = [
  "ch1-q2-ips-and-clock-scaling",
  "ch4-q1-single-cycle-datapath-trace",
  "ch2-q1-encode-decode-s-type",
  "ch2-q2-c-to-riscv-arrays",
  "ch3-q3-ieee754-encode-decode",
  "ch3-q4-half-precision-grs",
  "ch4-q3-pipeline-nops-and-reordering",
  "ch4-q4-pipeline-loop-forwarding-structural",
  "ch5-q1-direct-mapped-and-set-assoc-fields",
  "ch5-q5-virtual-memory-and-two-level-pt",
];

function getTopicSection(chapterNumber: number, slug: string): string {
  if (chapterNumber === 1) {
    return "CPU (20 min)";
  }
  if (chapterNumber === 2) {
    return "RISC-V Instructions (20 min)";
  }
  if (chapterNumber === 3) {
    return "Arithmetic for Computers (15 min)";
  }
  if (chapterNumber === 4) {
    if (
      slug.includes("single-cycle") ||
      slug.includes("critical-path")
    ) {
      return "CPU (20 min)";
    }
    return "Instruction Pipeline (15 min)";
  }
  return "Memory Hierarchy (20 min)";
}

export async function GET(request: Request): Promise<Response> {
  await ensureDynamicRequest();

  const url = new URL(request.url);
  const rawMode = url.searchParams.get("mode");
  const mode: CumulativeExamMode = rawMode === "full" ? "full" : "weighted";

  try {
    const rows = db
      .select({
        id: examQuestions.id,
        chapterId: examQuestions.chapterId,
        orderIndex: examQuestions.orderIndex,
        slug: examQuestions.slug,
        promptMarkdown: examQuestions.promptMarkdown,
        mediaJson: examQuestions.mediaJson,
        workedSolutionMarkdown: examQuestions.workedSolutionMarkdown,
        chapterNumber: chapters.chapterNumber,
        chapterTitle: chapters.title,
      })
      .from(examQuestions)
      .innerJoin(chapters, eq(examQuestions.chapterId, chapters.id))
      .where(and(gte(chapters.chapterNumber, 1), lte(chapters.chapterNumber, 5)))
      .orderBy(
        asc(chapters.chapterNumber),
        asc(examQuestions.orderIndex),
        asc(examQuestions.id)
      )
      .all();

    const allQuestions: CumulativeExamQuestionItem[] = rows.map((row) => ({
      id: row.id,
      chapterId: row.chapterId,
      orderIndex: row.orderIndex,
      slug: row.slug,
      promptMarkdown: row.promptMarkdown,
      media: parseMediaJson(row.mediaJson),
      workedSolutionMarkdown: row.workedSolutionMarkdown,
      originChapterNumber: row.chapterNumber,
      chapterTitle: row.chapterTitle,
      topicSection: getTopicSection(row.chapterNumber, row.slug),
    }));

    let selectedQuestions: CumulativeExamQuestionItem[];

    if (mode === "weighted") {
      const bySlug = new Map(allQuestions.map((q) => [q.slug, q]));
      selectedQuestions = WEIGHTED_FINAL_SLUGS.map((slug) =>
        bySlug.get(slug)
      ).filter((q): q is CumulativeExamQuestionItem => q !== undefined);

      // Fallback if custom seed slugs differ from defaults
      if (selectedQuestions.length === 0) {
        selectedQuestions = allQuestions;
      }
    } else {
      selectedQuestions = allQuestions;
    }

    const payload: CumulativeExamResponse = {
      mode,
      totalCount: selectedQuestions.length,
      questions: selectedQuestions,
    };

    return jsonNoStore(payload);
  } catch (error) {
    console.error("GET /api/exam/cumulative failed", { error });
    return jsonError("Failed to load cumulative exam.", 500);
  }
}
