import fs from "node:fs";
import path from "node:path";
import type { DatabaseManager } from "../../src/db/DatabaseManager";
import * as schema from "../../src/db/schema";
import type { GeminiEmbeddingClient } from "../../src/services/ai/GeminiEmbeddingClient";
import type { ChapterSeed, ExamSeed, SeedValidator } from "./SeedValidator";

const DEFAULT_CONCURRENCY = 4;
const DEFAULT_MAX_RETRIES = 3;

interface EmbeddingJob {
  key: string;
  label: string;
  text: string;
}

export interface SeedSummary {
  courseSlug: string;
  chaptersCount: number;
  microconceptsCount: number;
  examQuestionsCount: number;
  embeddingsCount: number;
  skippedEmbeddings: boolean;
}

/**
 * Coordinates environment loading, concurrent retryable Gemini embedding
 * generation (`number[]` vectors), and idempotent async transactional upserting
 * of chapters, microconcepts, and exam questions into Supabase PostgreSQL
 * (`pgvector`).
 */
export class DatabaseSeeder {
  private _dbManager: DatabaseManager;
  private _validator: SeedValidator;
  private _embeddingClient: GeminiEmbeddingClient;
  private _concurrency: number;
  private _maxRetries: number;

  /**
   * Configures the seeder with its database manager, seed validator, embedding
   * client, bounded concurrency limit, and retry count.
   */
  constructor(
    dbManager: DatabaseManager,
    validator: SeedValidator,
    embeddingClient: GeminiEmbeddingClient,
    concurrency = DEFAULT_CONCURRENCY,
    maxRetries = DEFAULT_MAX_RETRIES
  ) {
    this._dbManager = dbManager;
    this._validator = validator;
    this._embeddingClient = embeddingClient;
    this._concurrency = DatabaseSeeder.validateConcurrency(concurrency);
    this._maxRetries = DatabaseSeeder.validateMaxRetries(maxRetries);
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
  }

  public get validator(): SeedValidator {
    return this._validator;
  }

  public set validator(value: SeedValidator) {
    this._validator = value;
  }

  public get embeddingClient(): GeminiEmbeddingClient {
    return this._embeddingClient;
  }

  public set embeddingClient(value: GeminiEmbeddingClient) {
    this._embeddingClient = value;
  }

  public get concurrency(): number {
    return this._concurrency;
  }

  public set concurrency(value: number) {
    this._concurrency = DatabaseSeeder.validateConcurrency(value);
  }

  public get maxRetries(): number {
    return this._maxRetries;
  }

  public set maxRetries(value: number) {
    this._maxRetries = DatabaseSeeder.validateMaxRetries(value);
  }

  /**
   * Loads `.env.local` and `.env` across the provided base directories without duplicates.
   */
  public static loadEnvFiles(baseDirs: string[]): void {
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

  /**
   * Instance wrapper for loading `.env.local` and `.env` across base directories.
   */
  public loadEnvFiles(baseDirs: string[]): void {
    DatabaseSeeder.loadEnvFiles(baseDirs);
  }

  /**
   * Executes seed validation, generates 3072-dim `number[]` embeddings with
   * bounded concurrency (unless skipped), upserts the shared curriculum
   * (`chapters`, `microconcepts`, `examQuestions`) inside a single PostgreSQL
   * transaction without touching per-user progress tables, and closes the
   * database pool.
   */
  public async run(skipEmbeddings = false): Promise<SeedSummary> {
    const {
      course: courseData,
      chapters: chaptersData,
      exams: examsData,
    } = this._validator.loadAndValidate();

    const embeddingsMap = await this.buildEmbeddingsMap(
      chaptersData,
      examsData,
      skipEmbeddings
    );

    const { courses, chapters, microconcepts, examQuestions } = schema;

    let microconceptCount = 0;
    let examQuestionCount = 0;

    try {
      await this._dbManager.runInTransaction(async (tx) => {
        const [courseRow] = await tx
          .insert(courses)
          .values({
            slug: courseData.slug,
            code: courseData.code,
            title: courseData.title,
            description: courseData.description,
            hasCumulativeExam: courseData.hasCumulativeExam,
            unlockAllChapters: courseData.unlockAllChapters,
            unlockAllExams: courseData.unlockAllExams,
            displayOrder: courseData.displayOrder,
          })
          .onConflictDoUpdate({
            target: courses.slug,
            set: {
              code: courseData.code,
              title: courseData.title,
              description: courseData.description,
              hasCumulativeExam: courseData.hasCumulativeExam,
              unlockAllChapters: courseData.unlockAllChapters,
              unlockAllExams: courseData.unlockAllExams,
              displayOrder: courseData.displayOrder,
            },
          })
          .returning({ id: courses.id });

        const chapterIdByNumber = new Map<number, number>();

        for (const chapterData of chaptersData) {
          const [chapterRow] = await tx
            .insert(chapters)
            .values({
              courseId: courseRow.id,
              chapterNumber: chapterData.chapterNumber,
              title: chapterData.title,
            })
            .onConflictDoUpdate({
              target: [chapters.courseId, chapters.chapterNumber],
              set: {
                title: chapterData.title,
              },
            })
            .returning({ id: chapters.id });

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
                questionType: mc.questionType,
                mcqOptionsJson: JSON.stringify(mc.mcqOptions),
                mcqCorrectIndicesJson: JSON.stringify(mc.mcqCorrectIndices),
                mcqMultiSelect: mc.mcqMultiSelect,
                acceptedAnswer: mc.acceptedAnswer,
                workedSolutionMarkdown: mc.workedSolutionMarkdown,
                ...(embedding !== null ? { acceptedEmbedding: embedding } : {}),
              };

              await tx
                .insert(microconcepts)
                .values({
                  slug: mc.slug,
                  ...sharedFields,
                  acceptedEmbedding: embedding,
                })
                .onConflictDoUpdate({
                  target: microconcepts.slug,
                  set: sharedFields,
                });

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
              questionType: question.questionType,
              mcqOptionsJson: JSON.stringify(question.mcqOptions),
              mcqCorrectIndicesJson: JSON.stringify(question.mcqCorrectIndices),
              mcqMultiSelect: question.mcqMultiSelect,
              acceptedAnswer: question.acceptedAnswer,
              workedSolutionMarkdown: question.workedSolutionMarkdown,
              ...(embedding !== null ? { acceptedEmbedding: embedding } : {}),
            };

            await tx
              .insert(examQuestions)
              .values({
                slug: question.slug,
                ...sharedFields,
                acceptedEmbedding: embedding,
              })
              .onConflictDoUpdate({
                target: examQuestions.slug,
                set: sharedFields,
              });

            examQuestionCount += 1;
          }
        }
      });

      console.log(
        `[seed] Done (${courseData.slug}): ${chaptersData.length} chapters, ${microconceptCount} microconcepts, ${examQuestionCount} exam questions upserted (${skipEmbeddings ? "embeddings skipped" : `${embeddingsMap.size} embeddings stored`}).`
      );

      return {
        courseSlug: courseData.slug,
        chaptersCount: chaptersData.length,
        microconceptsCount: microconceptCount,
        examQuestionsCount: examQuestionCount,
        embeddingsCount: embeddingsMap.size,
        skippedEmbeddings: skipEmbeddings,
      };
    } finally {
      await this._dbManager.close();
    }
  }

  private async buildEmbeddingsMap(
    chaptersData: ChapterSeed[],
    examsData: ExamSeed[],
    skipEmbeddings: boolean
  ): Promise<Map<string, number[]>> {
    const embeddingsMap = new Map<string, number[]>();
    if (skipEmbeddings) {
      return embeddingsMap;
    }

    const effectiveApiKey =
      this._embeddingClient.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? null;
    if (!effectiveApiKey || effectiveApiKey === "your_api_key_here") {
      throw new Error(
        "GEMINI_API_KEY is missing or still set to the placeholder value. Set GEMINI_API_KEY in .env.local/.env or run with --skip-embeddings for offline verification."
      );
    }

    const jobs: EmbeddingJob[] = [];
    for (const chapter of chaptersData) {
      for (const concept of chapter.concepts) {
        for (const mc of concept.microconcepts) {
          if (mc.questionType === "mcq") {
            continue;
          }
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
        if (question.questionType === "mcq") {
          continue;
        }
        jobs.push({
          key: `exam:${question.slug}`,
          label: `exam question "${question.slug}"`,
          text: question.acceptedAnswer,
        });
      }
    }

    console.log(
      `[seed] Generating ${jobs.length} embeddings with model "${this._embeddingClient.model}"...`
    );

    await DatabaseSeeder.mapWithConcurrency(
      jobs,
      this._concurrency,
      async (job, idx) => {
        try {
          const vector = await this._embeddingClient.embedWithRetry(
            job.text,
            this._maxRetries
          );
          embeddingsMap.set(job.key, vector.toNumberArray());
          if ((idx + 1) % 20 === 0 || idx + 1 === jobs.length) {
            console.log(`[seed] Embedded ${idx + 1}/${jobs.length}`);
          }
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          throw new Error(`Failed to embed ${job.label}: ${message}`);
        }
      }
    );

    return embeddingsMap;
  }

  private static async mapWithConcurrency<T, R>(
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

  private static validateConcurrency(value: number): number {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error("concurrency must be a positive integer.");
    }
    return value;
  }

  private static validateMaxRetries(value: number): number {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error("maxRetries must be a non-negative integer.");
    }
    return value;
  }
}
