import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { DatabaseSeeder } from "./seed/DatabaseSeeder";
import { CourseSeedSchema, type CourseSeed } from "./seed/SeedValidator";

/**
 * Loads the `2me3` course metadata from `app/seed/courses/2me3/course.json`.
 */
function load2me3CourseSeed(): CourseSeed {
  const coursePath = path.resolve(
    process.cwd(),
    "seed",
    "courses",
    "2me3",
    "course.json"
  );
  const raw = fs.readFileSync(coursePath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  return CourseSeedSchema.parse(parsed);
}

/**
 * Idempotent transactional migration adding first-class MCQ columns to
 * `public.microconcepts` and `public.exam_questions`, and upserting the
 * `2me3` course metadata row into `public.courses`.
 */
async function main(): Promise<void> {
  DatabaseSeeder.loadEnvFiles([process.cwd()]);

  const databaseUrl =
    process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      "Missing DIRECT_URL or DATABASE_URL in environment (.env.local / .env)."
    );
  }

  const course2me3 = load2me3CourseSeed();
  const sql = postgres(databaseUrl, { max: 1, prepare: false });

  try {
    await sql.begin(async (tx) => {
      await tx.unsafe(`
        ALTER TABLE public.microconcepts
          ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'short_answer',
          ADD COLUMN IF NOT EXISTS mcq_options_json text NOT NULL DEFAULT '[]',
          ADD COLUMN IF NOT EXISTS mcq_correct_indices_json text NOT NULL DEFAULT '[]',
          ADD COLUMN IF NOT EXISTS mcq_multi_select boolean NOT NULL DEFAULT false;
      `);

      await tx.unsafe(`
        ALTER TABLE public.exam_questions
          ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'short_answer',
          ADD COLUMN IF NOT EXISTS mcq_options_json text NOT NULL DEFAULT '[]',
          ADD COLUMN IF NOT EXISTS mcq_correct_indices_json text NOT NULL DEFAULT '[]',
          ADD COLUMN IF NOT EXISTS mcq_multi_select boolean NOT NULL DEFAULT false;
      `);

      await tx`
        INSERT INTO public.courses (
          slug,
          code,
          title,
          description,
          has_cumulative_exam,
          unlock_all_chapters,
          unlock_all_exams,
          display_order
        )
        VALUES (
          ${course2me3.slug},
          ${course2me3.code},
          ${course2me3.title},
          ${course2me3.description},
          ${course2me3.hasCumulativeExam},
          ${course2me3.unlockAllChapters},
          ${course2me3.unlockAllExams},
          ${course2me3.displayOrder}
        )
        ON CONFLICT (slug) DO UPDATE SET
          code = EXCLUDED.code,
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          has_cumulative_exam = EXCLUDED.has_cumulative_exam,
          unlock_all_chapters = EXCLUDED.unlock_all_chapters,
          unlock_all_exams = EXCLUDED.unlock_all_exams,
          display_order = EXCLUDED.display_order;
      `;
    });

    console.log(
      { courseSlug: course2me3.slug },
      "MCQ schema migration and 2me3 course upsert complete"
    );
  } catch (error) {
    console.error({ error }, "Failed to run MCQ schema migration");
    throw error;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch(() => {
  process.exit(1);
});
