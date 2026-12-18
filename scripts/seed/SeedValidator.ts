import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const MediaItemSchema = z.object({
  src: z.string().min(1),
  alt: z.string().default(""),
  caption: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

export const MicroconceptSeedSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  explanationMarkdown: z.string().min(1),
  examplesMarkdown: z.string(),
  media: z.array(MediaItemSchema).default([]),
  prompt: z.string().min(1),
  acceptedAnswer: z.string().min(1),
  workedSolutionMarkdown: z.string().min(1),
});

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

export const ExamQuestionSeedSchema = z.object({
  slug: z.string().min(1),
  orderIndex: z.number().int().min(0),
  promptMarkdown: z.string().min(1),
  media: z.array(MediaItemSchema).default([]),
  acceptedAnswer: z.string().min(1),
  workedSolutionMarkdown: z.string().min(1),
});

export const ExamSeedSchema = z.object({
  chapterNumber: z.number().int().min(1),
  questions: z.array(ExamQuestionSeedSchema).min(1),
});

export type MediaItemSeed = z.infer<typeof MediaItemSchema>;
export type MicroconceptSeed = z.infer<typeof MicroconceptSeedSchema>;
export type ConceptSeed = z.infer<typeof ConceptSeedSchema>;
export type ChapterSeed = z.infer<typeof ChapterSeedSchema>;
export type ExamQuestionSeed = z.infer<typeof ExamQuestionSeedSchema>;
export type ExamSeed = z.infer<typeof ExamSeedSchema>;

export interface SeedBundle {
  chapters: ChapterSeed[];
  exams: ExamSeed[];
}

interface SeedFileEntry {
  chapterNumber: number;
  filePath: string;
  fileName: string;
}

/**
 * Discovers, reads, and validates `seed/chapters/chapter-*.json` and
 * `seed/exams/exam-*.json` files against Zod schemas, enforcing
 * filename-to-JSON consistency and global slug uniqueness.
 */
export class SeedValidator {
  private _seedDir: string;

  /**
   * Initializes the validator with an explicit or auto-resolved `seed/` directory.
   */
  constructor(seedDir?: string) {
    const resolved = seedDir?.trim() || SeedValidator.resolveDefaultSeedDir();
    this._seedDir = resolved;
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
    const chaptersDir = path.join(this._seedDir, "chapters");
    const examsDir = path.join(this._seedDir, "exams");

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

    return { chapters: loadedChapters, exams: loadedExams };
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
    const rawContent = fs.readFileSync(entry.filePath, "utf8");
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawContent);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid JSON in ${entry.filePath}: ${message}`);
    }

    const result = schema.safeParse(parsedJson);
    if (!result.success) {
      throw new Error(
        `Validation failed for ${entry.filePath}:\n${SeedValidator.formatZodIssues(result.error.issues)}`
      );
    }

    return result.data;
  }
}
