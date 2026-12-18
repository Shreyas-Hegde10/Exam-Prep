import { sql } from "drizzle-orm";
import {
  blob,
  integer,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const chapters = sqliteTable("chapters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  chapterNumber: integer("chapter_number").notNull().unique(),
  title: text("title").notNull(),
  isUnlocked: integer("is_unlocked").notNull().default(0),
  flashcardsMastered: integer("flashcards_mastered").notNull().default(0),
  examCompleted: integer("exam_completed").notNull().default(0),
});

export const microconcepts = sqliteTable("microconcepts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  chapterId: integer("chapter_id")
    .notNull()
    .references(() => chapters.id),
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
  acceptedEmbedding: blob("accepted_embedding", { mode: "buffer" }),
  workedSolutionMarkdown: text("worked_solution_markdown").notNull(),
});

export const flashcardProgress = sqliteTable("flashcard_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  microconceptId: integer("microconcept_id")
    .notNull()
    .unique()
    .references(() => microconcepts.id),
  status: text("status", { enum: ["unseen", "wrong", "mastered"] })
    .notNull()
    .default("unseen"),
  attemptsCount: integer("attempts_count").notNull().default(0),
  lastUserAnswer: text("last_user_answer"),
  lastSimilarityScore: real("last_similarity_score"),
  updatedAt: text("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export const examQuestions = sqliteTable("exam_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  chapterId: integer("chapter_id")
    .notNull()
    .references(() => chapters.id),
  orderIndex: integer("order_index").notNull(),
  slug: text("slug").notNull().unique(),
  promptMarkdown: text("prompt_markdown").notNull(),
  mediaJson: text("media_json").notNull().default("[]"),
  acceptedAnswer: text("accepted_answer").notNull(),
  acceptedEmbedding: blob("accepted_embedding", { mode: "buffer" }),
  workedSolutionMarkdown: text("worked_solution_markdown").notNull(),
});

export const examAttempts = sqliteTable("exam_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  examChapterNumber: integer("exam_chapter_number").notNull(),
  questionId: integer("question_id")
    .notNull()
    .references(() => examQuestions.id),
  userAnswer: text("user_answer").notNull(),
  similarityScore: real("similarity_score").notNull(),
  isCorrect: integer("is_correct").notNull(),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
});

export const carryoverQueue = sqliteTable("carryover_queue", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  questionId: integer("question_id")
    .notNull()
    .unique()
    .references(() => examQuestions.id),
  originChapterNumber: integer("origin_chapter_number").notNull(),
  status: text("status", { enum: ["active", "retired"] })
    .notNull()
    .default("active"),
  updatedAt: text("updated_at").default(sql`CURRENT_TIMESTAMP`),
});

export type Chapter = typeof chapters.$inferSelect;
export type NewChapter = typeof chapters.$inferInsert;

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
