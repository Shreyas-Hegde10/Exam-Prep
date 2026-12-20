import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const CourseSeedSchema = z.object({
  slug: z.string().min(1),
  code: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  hasCumulativeExam: z.boolean().default(false),
  unlockAllChapters: z.boolean().default(false),
  unlockAllExams: z.boolean().default(false),
  displayOrder: z.number().int().default(0),
});

export const DEFAULT_2GA3_COURSE: z.infer<typeof CourseSeedSchema> = {
  slug: "2ga3",
  code: "COMPSCI 2GA3",
  title: "Introduction to Computer Architecture",
  description:
    "Work through each chapter sequentially. Master every microconcept flashcard to unlock that chapter's sample exam, and carry missed exam questions forward until resolved.",
  hasCumulativeExam: true,
  unlockAllChapters: false,
  unlockAllExams: false,
  displayOrder: 1,
};

export const MediaItemSchema = z.object({
  src: z.string().min(1),
  alt: z.string().default(""),
  caption: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

function validateMcqSeedFields(
  item: {
    questionType: "short_answer" | "mcq";
    mcqOptions: string[];
    mcqCorrectIndices: number[];
    mcqMultiSelect: boolean;
  },
  ctx: z.RefinementCtx
): void {
  if (item.questionType !== "mcq") {
    return;
  }

  if (item.mcqOptions.length < 2) {
    ctx.addIssue({
      code: "custom",
      path: ["mcqOptions"],
      message: "MCQ items must provide at least 2 options.",
    });
  }

  if (item.mcqCorrectIndices.length < 1) {
    ctx.addIssue({
      code: "custom",
      path: ["mcqCorrectIndices"],
      message: "MCQ items must provide at least 1 correct option index.",
    });
  }

  for (let i = 0; i < item.mcqCorrectIndices.length; i += 1) {
    const idx = item.mcqCorrectIndices[i];
    if (idx >= item.mcqOptions.length) {
      ctx.addIssue({
        code: "custom",
        path: ["mcqCorrectIndices", i],
        message: `Correct option index ${idx} is out of bounds for ${item.mcqOptions.length} options.`,
      });
    }
  }

  if (!item.mcqMultiSelect && item.mcqCorrectIndices.length !== 1) {
    ctx.addIssue({
      code: "custom",
      path: ["mcqCorrectIndices"],
      message:
        "Single-select MCQ items (mcqMultiSelect=false) must have exactly 1 correct option index.",
    });
  }
}

export const MicroconceptSeedSchema = z
  .object({
    slug: z.string().min(1),
    title: z.string().min(1),
    explanationMarkdown: z.string().min(1),
    examplesMarkdown: z.string(),
    media: z.array(MediaItemSchema).default([]),
    prompt: z.string().min(1),
    questionType: z.enum(["short_answer", "mcq"]).default("short_answer"),
    mcqOptions: z.array(z.string().min(1)).default([]),
    mcqCorrectIndices: z.array(z.number().int().min(0)).default([]),
    mcqMultiSelect: z.boolean().default(false),
    acceptedAnswer: z.string().min(1),
    workedSolutionMarkdown: z.string().min(1),
  })
  .superRefine(validateMcqSeedFields);

export const ConceptSeedSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  slideRange: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  microconcepts: z.array(MicroconceptSeedSchema).min(1),
});

export const ChapterSeedSchema = z.object({
  chapterNumber: z.number().int().min(1),
  title: z.string().min(1),
  concepts: z.array(ConceptSeedSchema).min(1),
});

export const ExamQuestionSeedSchema = z
  .object({
    slug: z.string().min(1),
    orderIndex: z.number().int().min(0),
    promptMarkdown: z.string().min(1),
    media: z.array(MediaItemSchema).default([]),
    questionType: z.enum(["short_answer", "mcq"]).default("short_answer"),
    mcqOptions: z.array(z.string().min(1)).default([]),
    mcqCorrectIndices: z.array(z.number().int().min(0)).default([]),
    mcqMultiSelect: z.boolean().default(false),
    acceptedAnswer: z.string().min(1),
    workedSolutionMarkdown: z.string().min(1),
  })
  .superRefine(validateMcqSeedFields);

export const ExamSeedSchema = z.object({
  chapterNumber: z.number().int().min(1),
  questions: z.array(ExamQuestionSeedSchema).min(1),
});

export type CourseSeed = z.infer<typeof CourseSeedSchema>;
export type MediaItemSeed = z.infer<typeof MediaItemSchema>;
export type MicroconceptSeed = z.infer<typeof MicroconceptSeedSchema>;
export type ConceptSeed = z.infer<typeof ConceptSeedSchema>;
export type ChapterSeed = z.infer<typeof ChapterSeedSchema>;
export type ExamQuestionSeed = z.infer<typeof ExamQuestionSeedSchema>;
export type ExamSeed = z.infer<typeof ExamSeedSchema>;

export interface SeedBundle {
  course: CourseSeed;
  chapters: ChapterSeed[];
  exams: ExamSeed[];
}

interface SeedFileEntry {
  chapterNumber: number;
  filePath: string;
  fileName: string;
}

/**
 * Discovers, reads, and validates course metadata, chapter seeds, and exam
 * seeds against Zod schemas, enforcing filename-to-JSON consistency and
 * global slug uniqueness. Supports both legacy `seed/chapters` + `seed/exams`
 * layout (default `2ga3`) and multi-course `seed/courses/<slug>/` layout.
 */
export class SeedValidator {
  private _seedDir: string;
  private _courseSlug: string;

  /**
   * Initializes the validator with an explicit or auto-resolved `seed/`
   * directory and optional course slug (defaults to `"2ga3"`).
   */
  constructor(seedDir?: string, courseSlug = "2ga3") {
    const resolved = seedDir?.trim() || SeedValidator.resolveDefaultSeedDir();
    this._seedDir = resolved;
    this._courseSlug = courseSlug.trim() || "2ga3";
  }

  public get seedDir(): string {
    return this._seedDir;
  }

  public set seedDir(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("seedDir must be a non-empty string.");
    }
    this._seedDir = trimmed;
  }

  public get courseSlug(): string {
    return this._courseSlug;
  }

  public set courseSlug(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("courseSlug must be a non-empty string.");
    }
    this._courseSlug = trimmed;
  }

  /**
   * Resolves the default `seed/` directory from `process.cwd()` or relative to the app root.
   */
  public static resolveDefaultSeedDir(appRoot?: string): string {
    const cwdSeedDir = path.resolve(process.cwd(), "seed");
    if (fs.existsSync(cwdSeedDir)) {
      return cwdSeedDir;
    }
    const resolvedAppRoot =
      appRoot ??
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
    return path.join(resolvedAppRoot, "seed");
  }

  /**
   * Discovers numbered chapter and exam JSON files, validates every file against
   * Zod schemas, verifies no duplicate chapter numbers or slugs, and ensures
   * every exam references a valid chapter.
   */
  public loadAndValidate(): SeedBundle {
    const courseDir = path.join(this._seedDir, "courses", this._courseSlug);
    const courseJsonPath = path.join(courseDir, "course.json");
    const hasCourseLayout = fs.existsSync(courseJsonPath);

    let course: CourseSeed;
    let chaptersDir: string;
    let examsDir: string;

    if (hasCourseLayout) {
      course = SeedValidator.parseJsonFileAndValidate(
        courseJsonPath,
        CourseSeedSchema
      );
      if (course.slug !== this._courseSlug) {
        throw new Error(
          `Course slug mismatch in ${courseJsonPath}: requested "${this._courseSlug}", JSON has "${course.slug}"`
        );
      }
      chaptersDir = path.join(courseDir, "chapters");
      examsDir = path.join(courseDir, "exams");
    } else if (this._courseSlug === "2ga3") {
      course = DEFAULT_2GA3_COURSE;
      chaptersDir = path.join(this._seedDir, "chapters");
      examsDir = path.join(this._seedDir, "exams");
    } else {
      throw new Error(
        `Course "${this._courseSlug}" not found. Expected "${courseJsonPath}".`
      );
    }

    const chapterFiles = SeedValidator.findNumberedSeedFiles(
      chaptersDir,
      /^chapter-(\d+)\.json$/
    );
    if (chapterFiles.length === 0) {
      throw new Error(
        `No chapter-*.json files found in "${chaptersDir}". Run content ingestion first.`
      );
    }

    const examFiles = SeedValidator.findNumberedSeedFiles(
      examsDir,
      /^exam-(\d+)\.json$/
    );
    if (examFiles.length === 0) {
      console.warn(
        `[seed] Warning: no exam-*.json files found in "${examsDir}". Skipping exam questions.`
      );
    }

    const loadedChapters: ChapterSeed[] = [];
    const seenChapterNumbers = new Set<number>();
    const seenMicroconceptSlugs = new Set<string>();

    for (const entry of chapterFiles) {
      const chapter = SeedValidator.parseJsonAndValidate(
        entry,
        ChapterSeedSchema
      );
      if (chapter.chapterNumber !== entry.chapterNumber) {
        throw new Error(
          `Chapter number mismatch in ${entry.filePath}: filename indicates ${entry.chapterNumber}, JSON has ${chapter.chapterNumber}`
        );
      }
      if (seenChapterNumbers.has(chapter.chapterNumber)) {
        throw new Error(
          `Duplicate chapterNumber ${chapter.chapterNumber} found in ${entry.filePath}`
        );
      }
      seenChapterNumbers.add(chapter.chapterNumber);

      for (const concept of chapter.concepts) {
        for (const mc of concept.microconcepts) {
          if (seenMicroconceptSlugs.has(mc.slug)) {
            throw new Error(
              `Duplicate microconcept slug "${mc.slug}" in ${entry.filePath}`
            );
          }
          seenMicroconceptSlugs.add(mc.slug);
        }
      }

      loadedChapters.push(chapter);
    }

    const loadedExams: ExamSeed[] = [];
    const seenExamChapters = new Set<number>();
    const seenExamQuestionSlugs = new Set<string>();

    for (const entry of examFiles) {
      const exam = SeedValidator.parseJsonAndValidate(entry, ExamSeedSchema);
      if (exam.chapterNumber !== entry.chapterNumber) {
        throw new Error(
          `Exam chapterNumber mismatch in ${entry.filePath}: filename indicates ${entry.chapterNumber}, JSON has ${exam.chapterNumber}`
        );
      }
      if (seenExamChapters.has(exam.chapterNumber)) {
        throw new Error(
          `Duplicate exam for chapterNumber ${exam.chapterNumber} in ${entry.filePath}`
        );
      }
      if (!seenChapterNumbers.has(exam.chapterNumber)) {
        throw new Error(
          `Exam in ${entry.filePath} references chapterNumber ${exam.chapterNumber}, which has no matching chapter seed file`
        );
      }
      seenExamChapters.add(exam.chapterNumber);

      for (const question of exam.questions) {
        if (seenExamQuestionSlugs.has(question.slug)) {
          throw new Error(
            `Duplicate exam question slug "${question.slug}" in ${entry.filePath}`
          );
        }
        seenExamQuestionSlugs.add(question.slug);
      }

      loadedExams.push(exam);
    }

    return { course, chapters: loadedChapters, exams: loadedExams };
  }

  private static findNumberedSeedFiles(
    dirPath: string,
    pattern: RegExp
  ): SeedFileEntry[] {
    if (!fs.existsSync(dirPath)) {
      return [];
    }

    const entries: SeedFileEntry[] = [];
    for (const dirent of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (!dirent.isFile()) continue;
      const match = pattern.exec(dirent.name);
      if (!match) continue;

      entries.push({
        chapterNumber: Number.parseInt(match[1], 10),
        filePath: path.join(dirPath, dirent.name),
        fileName: dirent.name,
      });
    }

    entries.sort((a, b) => a.chapterNumber - b.chapterNumber);
    return entries;
  }

  private static formatZodIssues(issues: z.core.$ZodIssue[]): string {
    return issues
      .map((issue) => {
        const issuePath =
          issue.path.length > 0 ? issue.path.join(".") : "(root)";
        return `  - ${issuePath}: ${issue.message}`;
      })
      .join("\n");
  }

  private static parseJsonAndValidate<T>(
    entry: SeedFileEntry,
    schema: z.ZodType<T>
  ): T {
    return SeedValidator.parseJsonFileAndValidate(entry.filePath, schema);
  }

  private static parseJsonFileAndValidate<T>(
    filePath: string,
    schema: z.ZodType<T>
  ): T {
    const rawContent = fs.readFileSync(filePath, "utf8");
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawContent);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid JSON in ${filePath}: ${message}`);
    }

    const result = schema.safeParse(parsedJson);
    if (!result.success) {
      throw new Error(
        `Validation failed for ${filePath}:\n${SeedValidator.formatZodIssues(result.error.issues)}`
      );
    }

    return result.data;
  }
}
