import { z } from "zod";

export interface MediaItem {
  src: string;
  alt?: string;
  caption?: string;
}

export const mediaItemSchema = z.object({
  src: z.string(),
  alt: z.string().optional(),
  caption: z.string().optional(),
});

export interface CourseMeta {
  id: number;
  slug: string;
  code: string;
  title: string;
  description: string;
  hasCumulativeExam: boolean;
  unlockAllChapters: boolean;
  unlockAllExams: boolean;
  displayOrder: number;
}

export interface ChapterMeta {
  id: number;
  courseSlug: string;
  chapterNumber: number;
  title: string;
  isUnlocked: boolean;
  examUnlocked: boolean;
  flashcardsMastered: boolean;
  examCompleted: boolean;
}

export interface ChapterSummary extends ChapterMeta {
  totalFlashcards: number;
  masteredFlashcards: number;
  totalExamQuestions: number;
  examScorePercent: number | null;
}

export interface CourseSummary extends CourseMeta {
  chapters: ChapterSummary[];
}

export interface CoursesResponse {
  courses: CourseSummary[];
}

export interface ChaptersResponse {
  course: CourseMeta;
  chapters: ChapterSummary[];
}

export type QuestionType = "short_answer" | "mcq";

export type FlashcardStatus = "unseen" | "wrong" | "mastered";

export type FlashcardWorkspaceMode = "main" | "remediation" | "completed";

export interface FlashcardItem {
  id: number;
  chapterId: number;
  conceptTitle: string;
  slideRange: string | null;
  orderIndex: number;
  slug: string;
  title: string;
  explanationMarkdown: string;
  examplesMarkdown: string;
  media: MediaItem[];
  prompt: string;
  questionType: QuestionType;
  mcqOptions: string[];
  mcqMultiSelect: boolean;
  workedSolutionMarkdown: string;
  status: FlashcardStatus;
  attemptsCount: number;
  lastUserAnswer: string | null;
  lastSimilarityScore: number | null;
}

export interface FlashcardWorkspaceResponse {
  chapter: ChapterMeta;
  mode: FlashcardWorkspaceMode;
  totalCount: number;
  masteredCount: number;
  wrongCount: number;
  unseenCount: number;
  microconcepts: FlashcardItem[];
}

export interface ExamQuestionItem {
  id: number;
  chapterId: number;
  orderIndex: number;
  slug: string;
  promptMarkdown: string;
  media: MediaItem[];
  questionType: QuestionType;
  mcqOptions: string[];
  mcqMultiSelect: boolean;
  workedSolutionMarkdown: string;
  isCarryover: boolean;
  originChapterNumber: number;
  carryoverBadgeText: string | null;
}

export interface ExamWorkspaceResponse {
  chapter: ChapterMeta;
  totalCount: number;
  chapterQuestionCount: number;
  carryoverCount: number;
  questions: ExamQuestionItem[];
}

export interface GradeFlashcardResponse {
  isCorrect: boolean;
  score: number;
  threshold: number;
  workedSolutionMarkdown: string;
  status: FlashcardStatus;
  allMastered: boolean;
  correctOptionIndices?: number[];
}

export interface GradeExamResponse {
  isCorrect: boolean;
  score: number;
  threshold: number;
  workedSolutionMarkdown: string;
  queuedForNextChapter: boolean;
  retiredFromCarryover: boolean;
  correctOptionIndices?: number[];
}

export interface ExamScoreBreakdown {
  total: number;
  correct: number;
  incorrect: number;
  scorePercent: number;
}

export interface CarryoverQueuedQuestion {
  questionId: number;
  slug: string;
  promptMarkdown: string;
  originChapterNumber: number;
  carryoverBadgeText: string;
}

export interface ExamCompleteResponse {
  chapterNumber: number;
  unlockedChapterNumber: number | null;
  examCompleted: boolean;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  scorePercent: number;
  chapterBreakdown: ExamScoreBreakdown;
  carryoverBreakdown: ExamScoreBreakdown;
  queuedForNextChapter: CarryoverQueuedQuestion[];
}

export const gradeFlashcardRequestSchema = z.object({
  microconceptId: z.number().int().positive(),
  userAnswer: z.string().default(""),
  selectedOptionIndices: z.array(z.number().int().min(0)).optional(),
});

export type GradeFlashcardRequest = z.infer<typeof gradeFlashcardRequestSchema>;

export const gradeExamRequestSchema = z.object({
  courseSlug: z.string().min(1).default("2ga3"),
  examChapterNumber: z.number().int().positive(),
  questionId: z.number().int().positive(),
  userAnswer: z.string().default(""),
  selectedOptionIndices: z.array(z.number().int().min(0)).optional(),
});

export type GradeExamRequest = z.infer<typeof gradeExamRequestSchema>;

export type CumulativeExamMode = "weighted" | "full";

export interface CumulativeExamQuestionItem {
  id: number;
  chapterId: number;
  orderIndex: number;
  slug: string;
  promptMarkdown: string;
  media: MediaItem[];
  questionType: QuestionType;
  mcqOptions: string[];
  mcqMultiSelect: boolean;
  workedSolutionMarkdown: string;
  originChapterNumber: number;
  chapterTitle: string;
  topicSection: string;
}

export interface CumulativeExamResponse {
  mode: CumulativeExamMode;
  totalCount: number;
  questions: CumulativeExamQuestionItem[];
}

export const gradeCumulativeRequestSchema = z.object({
  questionId: z.number().int().positive(),
  userAnswer: z.string().default(""),
  selectedOptionIndices: z.array(z.number().int().min(0)).optional(),
});

export type GradeCumulativeRequest = z.infer<typeof gradeCumulativeRequestSchema>;

export interface GradeCumulativeResponse {
  isCorrect: boolean;
  score: number;
  threshold: number;
  workedSolutionMarkdown: string;
  correctOptionIndices?: number[];
}
