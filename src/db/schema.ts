import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  vector,
} from "drizzle-orm/pg-core";

export const EMBEDDING_DIMENSIONS = 3072;

export const chapters = pgTable("chapters", {
  id: serial("id").primaryKey(),
  chapterNumber: integer("chapter_number").notNull().unique(),
  title: text("title").notNull(),
  isUnlocked: boolean("is_unlocked").notNull().default(false),
  flashcardsMastered: boolean("flashcards_mastered").notNull().default(false),
  examCompleted: boolean("exam_completed").notNull().default(false),
});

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
});

export const flashcardProgress = pgTable("flashcard_progress", {
  id: serial("id").primaryKey(),
  microconceptId: integer("microconcept_id")
    .notNull()
    .unique()
    .references(() => microconcepts.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["unseen", "wrong", "mastered"] })
    .notNull()
    .default("unseen"),
  attemptsCount: integer("attempts_count").notNull().default(0),
  lastUserAnswer: text("last_user_answer"),
  lastSimilarityScore: real("last_similarity_score"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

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
});

export const examAttempts = pgTable("exam_attempts", {
  id: serial("id").primaryKey(),
  examChapterNumber: integer("exam_chapter_number").notNull(),
  questionId: integer("question_id")
    .notNull()
    .references(() => examQuestions.id, { onDelete: "cascade" }),
  userAnswer: text("user_answer").notNull(),
  similarityScore: real("similarity_score").notNull(),
  isCorrect: boolean("is_correct").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const carryoverQueue = pgTable("carryover_queue", {
  id: serial("id").primaryKey(),
  questionId: integer("question_id")
    .notNull()
    .unique()
    .references(() => examQuestions.id, { onDelete: "cascade" }),
  originChapterNumber: integer("origin_chapter_number").notNull(),
  status: text("status", { enum: ["active", "retired"] })
    .notNull()
    .default("active"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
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
