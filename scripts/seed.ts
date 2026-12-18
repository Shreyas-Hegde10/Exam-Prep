import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const MediaItemSchema = z.object({
  src: z.string().min(1),
  alt: z.string().default(""),
  caption: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

const MicroconceptSeedSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  explanationMarkdown: z.string().min(1),
  examplesMarkdown: z.string(),
  media: z.array(MediaItemSchema).default([]),
  prompt: z.string().min(1),
  acceptedAnswer: z.string().min(1),
  workedSolutionMarkdown: z.string().min(1),
});

const ConceptSeedSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  slideRange: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  microconcepts: z.array(MicroconceptSeedSchema).min(1),
});

const ChapterSeedSchema = z.object({
  chapterNumber: z.number().int().min(1),
  title: z.string().min(1),
  concepts: z.array(ConceptSeedSchema).min(1),
});

const ExamQuestionSeedSchema = z.object({
  slug: z.string().min(1),
  orderIndex: z.number().int().min(0),
  promptMarkdown: z.string().min(1),
  media: z.array(MediaItemSchema).default([]),
  acceptedAnswer: z.string().min(1),
  workedSolutionMarkdown: z.string().min(1),
});

const ExamSeedSchema = z.object({
  chapterNumber: z.number().int().min(1),
  questions: z.array(ExamQuestionSeedSchema).min(1),
});

type ChapterSeed = z.infer<typeof ChapterSeedSchema>;
type ExamSeed = z.infer<typeof ExamSeedSchema>;

interface SeedFileEntry {
  chapterNumber: number;
  filePath: string;
  fileName: string;
}

const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_CONCURRENCY = 4;
const MAX_EMBED_RETRIES = 3;

function getAppRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..");
}

function loadEnvFiles(baseDirs: string[]): void {
  const seenDirs = new Set<string>();
  const envFileOrder = [".env.local", ".env"];

  for (const dir of baseDirs) {
    const resolvedDir = path.resolve(dir);
    if (seenDirs.has(resolvedDir)) continue;
    seenDirs.add(resolvedDir);

    for (const fileName of envFileOrder) {
      const envPath = path.join(resolvedDir, fileName);
      if (!fs.existsSync(envPath)) continue;

      try {
        if (typeof process.loadEnvFile === "function") {
          process.loadEnvFile(envPath);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        throw new Error(`Failed to load env file "${envPath}": ${message}`);
      }
    }
  }
}

function resolveSeedDir(appRoot: string): string {
  const cwdSeedDir = path.resolve(process.cwd(), "seed");
  if (fs.existsSync(cwdSeedDir)) {
    return cwdSeedDir;
  }
  return path.join(appRoot, "seed");
}

function findNumberedSeedFiles(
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

function formatZodIssues(issues: z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const issuePath = issue.path.length > 0 ? issue.path.join(".") : "(root)";
      return `  - ${issuePath}: ${issue.message}`;
    })
    .join("\n");
}

function parseJsonAndValidate<T>(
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
      `Validation failed for ${entry.filePath}:\n${formatZodIssues(result.error.issues)}`
    );
  }

  return result.data;
}

function loadAndValidateSeeds(seedDir: string): {
  chapters: ChapterSeed[];
  exams: ExamSeed[];
} {
  const chaptersDir = path.join(seedDir, "chapters");
  const examsDir = path.join(seedDir, "exams");

  const chapterFiles = findNumberedSeedFiles(
    chaptersDir,
    /^chapter-(\d+)\.json$/
  );
  if (chapterFiles.length === 0) {
    throw new Error(
      `No chapter-*.json files found in "${chaptersDir}". Run content ingestion first.`
    );
  }

  const examFiles = findNumberedSeedFiles(examsDir, /^exam-(\d+)\.json$/);
  if (examFiles.length === 0) {
    console.warn(
      `[seed] Warning: no exam-*.json files found in "${examsDir}". Skipping exam questions.`
    );
  }

  const loadedChapters: ChapterSeed[] = [];
  const seenChapterNumbers = new Set<number>();
  const seenMicroconceptSlugs = new Set<string>();

  for (const entry of chapterFiles) {
    const chapter = parseJsonAndValidate(entry, ChapterSeedSchema);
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
    const exam = parseJsonAndValidate(entry, ExamSeedSchema);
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

function floatArrayToBuffer(values: number[]): Buffer {
  const float32 = new Float32Array(values);
  return Buffer.from(float32.buffer, float32.byteOffset, float32.byteLength);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  const status = (error as { status?: number }).status;
  if (status === 429 || (status !== undefined && status >= 500)) {
    return true;
  }
  return (
    message.includes("429") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    message.includes("503") ||
    message.includes("500") ||
    message.includes("timeout") ||
    message.includes("fetch failed")
  );
}

async function embedWithRetry(
  ai: GoogleGenAI,
  model: string,
  text: string
): Promise<Buffer> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_EMBED_RETRIES; attempt++) {
    try {
      const response = await ai.models.embedContent({
        model,
        contents: text,
      });

      const values = response.embeddings?.[0]?.values;
      if (
        !Array.isArray(values) ||
        values.length === 0 ||
        values.some((v) => typeof v !== "number" || !Number.isFinite(v))
      ) {
        throw new Error("Gemini API returned an empty or invalid embedding vector.");
      }

      return floatArrayToBuffer(values);
    } catch (error) {
      lastError = error;
      if (attempt < MAX_EMBED_RETRIES && isRetryableError(error)) {
        const delayMs = 500 * Math.pow(2, attempt);
        await sleep(delayMs);
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

interface EmbeddingJob {
  key: string;
  label: string;
  text: string;
}

async function buildEmbeddingsMap(
  chaptersData: ChapterSeed[],
  examsData: ExamSeed[],
  skipEmbeddings: boolean
): Promise<Map<string, Buffer>> {
  const embeddingsMap = new Map<string, Buffer>();
  if (skipEmbeddings) {
    return embeddingsMap;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is missing or still set to the placeholder value. Set GEMINI_API_KEY in .env.local/.env or run with --skip-embeddings for offline verification."
    );
  }

  const model =
    process.env.GEMINI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  const jobs: EmbeddingJob[] = [];
  for (const chapter of chaptersData) {
    for (const concept of chapter.concepts) {
      for (const mc of concept.microconcepts) {
        jobs.push({
          key: `microconcept:${mc.slug}`,
          label: `microconcept "${mc.slug}"`,
          text: mc.acceptedAnswer,
        });
      }
    }
  }

  for (const exam of examsData) {
    for (const question of exam.questions) {
      jobs.push({
        key: `exam:${question.slug}`,
        label: `exam question "${question.slug}"`,
        text: question.acceptedAnswer,
      });
    }
  }

  console.log(
    `[seed] Generating ${jobs.length} embeddings with model "${model}"...`
  );

  await mapWithConcurrency(jobs, EMBEDDING_CONCURRENCY, async (job, idx) => {
    try {
      const buffer = await embedWithRetry(ai, model, job.text);
      embeddingsMap.set(job.key, buffer);
      if ((idx + 1) % 20 === 0 || idx + 1 === jobs.length) {
        console.log(`[seed] Embedded ${idx + 1}/${jobs.length}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to embed ${job.label}: ${message}`);
    }
  });

  return embeddingsMap;
}

async function main(): Promise<void> {
  const skipEmbeddings = process.argv.includes("--skip-embeddings");
  const appRoot = getAppRoot();

  loadEnvFiles([process.cwd(), appRoot]);

  const seedDir = resolveSeedDir(appRoot);
  const { chapters: chaptersData, exams: examsData } =
    loadAndValidateSeeds(seedDir);

  const embeddingsMap = await buildEmbeddingsMap(
    chaptersData,
    examsData,
    skipEmbeddings
  );

  const { db, sqlite, schema } = await import("../src/db");
  const {
    chapters,
    microconcepts,
    flashcardProgress,
    examQuestions,
  } = schema;

  let microconceptCount = 0;
  let examQuestionCount = 0;

  try {
    db.transaction((tx) => {
      const chapterIdByNumber = new Map<number, number>();

      for (const chapterData of chaptersData) {
        const chapterRow = tx
          .insert(chapters)
          .values({
            chapterNumber: chapterData.chapterNumber,
            title: chapterData.title,
            isUnlocked: chapterData.chapterNumber === 1 ? 1 : 0,
          })
          .onConflictDoUpdate({
            target: chapters.chapterNumber,
            set: {
              title: chapterData.title,
            },
          })
          .returning({ id: chapters.id })
          .get();

        chapterIdByNumber.set(chapterData.chapterNumber, chapterRow.id);

        let orderIndex = 1;
        for (const concept of chapterData.concepts) {
          for (const mc of concept.microconcepts) {
            const embedding =
              embeddingsMap.get(`microconcept:${mc.slug}`) ?? null;

            const sharedFields = {
              chapterId: chapterRow.id,
              conceptTitle: concept.title,
              slideRange: concept.slideRange,
              orderIndex,
              title: mc.title,
              explanationMarkdown: mc.explanationMarkdown,
              examplesMarkdown: mc.examplesMarkdown,
              mediaJson: JSON.stringify(mc.media),
              prompt: mc.prompt,
              acceptedAnswer: mc.acceptedAnswer,
              workedSolutionMarkdown: mc.workedSolutionMarkdown,
              ...(embedding !== null ? { acceptedEmbedding: embedding } : {}),
            };

            const mcRow = tx
              .insert(microconcepts)
              .values({
                slug: mc.slug,
                ...sharedFields,
                acceptedEmbedding: embedding,
              })
              .onConflictDoUpdate({
                target: microconcepts.slug,
                set: sharedFields,
              })
              .returning({ id: microconcepts.id })
              .get();

            tx.insert(flashcardProgress)
              .values({
                microconceptId: mcRow.id,
              })
              .onConflictDoNothing({
                target: flashcardProgress.microconceptId,
              })
              .run();

            orderIndex += 1;
            microconceptCount += 1;
          }
        }
      }

      for (const examData of examsData) {
        const chapterId = chapterIdByNumber.get(examData.chapterNumber);
        if (chapterId === undefined) {
          throw new Error(
            `Missing chapter ID for exam chapterNumber ${examData.chapterNumber}`
          );
        }

        for (const question of examData.questions) {
          const embedding =
            embeddingsMap.get(`exam:${question.slug}`) ?? null;

          const sharedFields = {
            chapterId,
            orderIndex: question.orderIndex,
            promptMarkdown: question.promptMarkdown,
            mediaJson: JSON.stringify(question.media),
            acceptedAnswer: question.acceptedAnswer,
            workedSolutionMarkdown: question.workedSolutionMarkdown,
            ...(embedding !== null ? { acceptedEmbedding: embedding } : {}),
          };

          tx.insert(examQuestions)
            .values({
              slug: question.slug,
              ...sharedFields,
              acceptedEmbedding: embedding,
            })
            .onConflictDoUpdate({
              target: examQuestions.slug,
              set: sharedFields,
            })
            .run();

          examQuestionCount += 1;
        }
      }
    });

    console.log(
      `[seed] Done: ${chaptersData.length} chapters, ${microconceptCount} microconcepts, ${examQuestionCount} exam questions upserted (${skipEmbeddings ? "embeddings skipped" : `${embeddingsMap.size} embeddings stored`}).`
    );
  } finally {
    if (sqlite.open) {
      sqlite.close();
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(`[seed] Error: ${message}`);
  process.exit(1);
});
