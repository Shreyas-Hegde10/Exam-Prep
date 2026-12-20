import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

export type QuestionType = "short_answer" | "mcq";

export const EMBEDDING_DIMENSIONS = 3072;

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  hasCumulativeExam: boolean("has_cumulative_exam").notNull().default(false),
  unlockAllChapters: boolean("unlock_all_chapters").notNull().default(false),
  unlockAllExams: boolean("unlock_all_exams").notNull().default(false),
  displayOrder: integer("display_order").notNull().default(0),
});

export const chapters = pgTable(
  "chapters",
  {
    id: serial("id").primaryKey(),
    courseId: integer("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    title: text("title").notNull(),
  },
  (table) => [
    unique("chapters_course_chapter_uniq").on(
      table.courseId,
      table.chapterNumber
    ),
  ]
);

export const userChapterProgress = pgTable(
  "user_chapter_progress",
  {
    id: serial("id").primaryKey(),
    // Nullable during legacy transition; FK to auth.users(id) ON DELETE CASCADE enforced in SQL migration.
    userId: uuid("user_id"),
    chapterId: integer("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    isUnlocked: boolean("is_unlocked").notNull().default(false),
    flashcardsMastered: boolean("flashcards_mastered").notNull().default(false),
    examCompleted: boolean("exam_completed").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique("user_chapter_progress_user_chapter_uniq").on(
      table.userId,
      table.chapterId
    ),
  ]
);

export const microconcepts = pgTable("microconcepts", {
  id: serial("id").primaryKey(),
  chapterId: integer("chapter_id")
    .notNull()
    .references(() => chapters.id, { onDelete: "cascade" }),
  conceptTitle: text("concept_title").notNull(),
  slideRange: text("slide_range"),
  orderIndex: integer("order_index").notNull(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  explanationMarkdown: text("explanation_markdown").notNull(),
  examplesMarkdown: text("examples_markdown").notNull(),
  mediaJson: text("media_json").notNull().default("[]"),
  prompt: text("prompt").notNull(),
  acceptedAnswer: text("accepted_answer").notNull(),
  acceptedEmbedding: vector("accepted_embedding", {
    dimensions: EMBEDDING_DIMENSIONS,
  }),
  workedSolutionMarkdown: text("worked_solution_markdown").notNull(),
  questionType: text("question_type", { enum: ["short_answer", "mcq"] })
    .notNull()
    .default("short_answer"),
  mcqOptionsJson: text("mcq_options_json").notNull().default("[]"),
  mcqCorrectIndicesJson: text("mcq_correct_indices_json")
    .notNull()
    .default("[]"),
  mcqMultiSelect: boolean("mcq_multi_select").notNull().default(false),
});

export const flashcardProgress = pgTable(
  "flashcard_progress",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id"),
    microconceptId: integer("microconcept_id")
      .notNull()
      .references(() => microconcepts.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["unseen", "wrong", "mastered"] })
      .notNull()
      .default("unseen"),
    attemptsCount: integer("attempts_count").notNull().default(0),
    lastUserAnswer: text("last_user_answer"),
    lastSimilarityScore: real("last_similarity_score"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique("flashcard_progress_user_microconcept_uniq").on(
      table.userId,
      table.microconceptId
    ),
  ]
);

export const examQuestions = pgTable("exam_questions", {
  id: serial("id").primaryKey(),
  chapterId: integer("chapter_id")
    .notNull()
    .references(() => chapters.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  slug: text("slug").notNull().unique(),
  promptMarkdown: text("prompt_markdown").notNull(),
  mediaJson: text("media_json").notNull().default("[]"),
  acceptedAnswer: text("accepted_answer").notNull(),
  acceptedEmbedding: vector("accepted_embedding", {
    dimensions: EMBEDDING_DIMENSIONS,
  }),
  workedSolutionMarkdown: text("worked_solution_markdown").notNull(),
  questionType: text("question_type", { enum: ["short_answer", "mcq"] })
    .notNull()
    .default("short_answer"),
  mcqOptionsJson: text("mcq_options_json").notNull().default("[]"),
  mcqCorrectIndicesJson: text("mcq_correct_indices_json")
    .notNull()
    .default("[]"),
  mcqMultiSelect: boolean("mcq_multi_select").notNull().default(false),
});

export const examAttempts = pgTable(
  "exam_attempts",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id"),
    examChapterNumber: integer("exam_chapter_number").notNull(),
    questionId: integer("question_id")
      .notNull()
      .references(() => examQuestions.id, { onDelete: "cascade" }),
    userAnswer: text("user_answer").notNull(),
    similarityScore: real("similarity_score").notNull(),
    isCorrect: boolean("is_correct").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("exam_attempts_user_chapter_idx").on(
      table.userId,
      table.examChapterNumber
    ),
  ]
);

export const carryoverQueue = pgTable(
  "carryover_queue",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id"),
    questionId: integer("question_id")
      .notNull()
      .references(() => examQuestions.id, { onDelete: "cascade" }),
    originChapterNumber: integer("origin_chapter_number").notNull(),
    status: text("status", { enum: ["active", "retired"] })
      .notNull()
      .default("active"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique("carryover_queue_user_question_uniq").on(
      table.userId,
      table.questionId
    ),
  ]
);

export type Course = typeof courses.$inferSelect;
export type NewCourse = typeof courses.$inferInsert;

export type Chapter = typeof chapters.$inferSelect;
export type NewChapter = typeof chapters.$inferInsert;

export type UserChapterProgress = typeof userChapterProgress.$inferSelect;
export type NewUserChapterProgress = typeof userChapterProgress.$inferInsert;

export type Microconcept = typeof microconcepts.$inferSelect;
export type NewMicroconcept = typeof microconcepts.$inferInsert;

export type FlashcardStatus = "unseen" | "wrong" | "mastered";
export type FlashcardProgress = typeof flashcardProgress.$inferSelect;
export type NewFlashcardProgress = typeof flashcardProgress.$inferInsert;

export type ExamQuestion = typeof examQuestions.$inferSelect;
export type NewExamQuestion = typeof examQuestions.$inferInsert;

export type ExamAttempt = typeof examAttempts.$inferSelect;
export type NewExamAttempt = typeof examAttempts.$inferInsert;

export type CarryoverStatus = "active" | "retired";
export type CarryoverQueueItem = typeof carryoverQueue.$inferSelect;
export type NewCarryoverQueueItem = typeof carryoverQueue.$inferInsert;
