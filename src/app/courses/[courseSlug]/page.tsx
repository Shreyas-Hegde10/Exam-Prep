"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Lock,
  RefreshCw,
} from "lucide-react";
import type { ChapterSummary, CourseMeta } from "@/lib/types";
import { ApiHttpError, StudyApiClient } from "@/client";
import { ChapterModel } from "@/models/ChapterModel";

const apiClient = new StudyApiClient();

function CourseSyllabusContent() {
  const params = useParams<{ courseSlug: string }>();
  const rawSlug = params?.courseSlug;
  const courseSlug = Array.isArray(rawSlug)
    ? (rawSlug[0] ?? "")
    : (rawSlug ?? "");

  const [course, setCourse] = useState<CourseMeta | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<{
    message: string;
    isNotFound: boolean;
  } | null>(null);

  const handleRetry = useCallback(() => {
    if (!courseSlug) {
      return;
    }
    setLoading(true);
    setError(null);
    apiClient
      .getCourseSyllabus(courseSlug)
      .then((data) => {
        setError(null);
        setCourse(data.course);
        setChapters(Array.isArray(data.chapters) ? data.chapters : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const isNotFound = err instanceof ApiHttpError && err.status === 404;
        setError({
          message:
            err instanceof Error
              ? err.message
              : "Unable to load course syllabus. Please try again.",
          isNotFound,
        });
        setLoading(false);
      });
  }, [courseSlug]);

  useEffect(() => {
    if (!courseSlug) {
      return;
    }

    const controller = new AbortController();
    apiClient
      .getCourseSyllabus(courseSlug, controller.signal)
      .then((data) => {
        setError(null);
        setCourse(data.course);
        setChapters(Array.isArray(data.chapters) ? data.chapters : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        const isNotFound = err instanceof ApiHttpError && err.status === 404;
        setError({
          message:
            err instanceof Error
              ? err.message
              : "Unable to load course syllabus. Please try again.",
          isNotFound,
        });
        setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [courseSlug]);

  const effectiveError = !courseSlug
    ? { message: "Invalid course identifier.", isNotFound: true }
    : error;
  const effectiveLoading = courseSlug ? loading : false;

  const totals = useMemo(() => {
    const totalChapters = chapters.length;
    const unlockedChapters = chapters.filter((c) => c.isUnlocked).length;
    const completedExams = chapters.filter((c) => c.examCompleted).length;
    const totalFlashcards = chapters.reduce(
      (sum, c) => sum + c.totalFlashcards,
      0
    );
    const masteredFlashcards = chapters.reduce(
      (sum, c) => sum + c.masteredFlashcards,
      0
    );
    return {
      totalChapters,
      unlockedChapters,
      completedExams,
      totalFlashcards,
      masteredFlashcards,
    };
  }, [chapters]);

  const encodedCourseSlug = encodeURIComponent(courseSlug);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8 sm:px-6 sm:py-10">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>My courses</span>
            </Link>
          </div>
          <div className="flex flex-col gap-2">
            {effectiveLoading ? (
              <>
                <div className="h-3.5 w-32 rounded bg-slate-200" />
                <div className="h-8 w-72 rounded bg-slate-200" />
                <div className="h-4 w-full max-w-xl rounded bg-slate-100" />
              </>
            ) : course ? (
              <>
                <p className="font-mono text-xs font-medium uppercase tracking-widest text-slate-500">
                  {course.code}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                  {course.title}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                  {course.description}
                </p>
              </>
            ) : (
              <>
                <p className="font-mono text-xs font-medium uppercase tracking-widest text-slate-500">
                  Course Syllabus
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                  {effectiveError?.isNotFound ? "Course Not Found" : "Syllabus"}
                </h1>
              </>
            )}
          </div>

          {!effectiveLoading && !effectiveError && chapters.length > 0 && (
            <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <dt className="text-xs font-medium text-slate-500">
                  Chapters Unlocked
                </dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                  {totals.unlockedChapters} / {totals.totalChapters}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <dt className="text-xs font-medium text-slate-500">
                  Microconcepts Mastered
                </dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                  {totals.masteredFlashcards} / {totals.totalFlashcards}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <dt className="text-xs font-medium text-slate-500">
                  Sample Exams Completed
                </dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                  {totals.completedExams} / {totals.totalChapters}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        {effectiveLoading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading syllabus">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="h-3.5 w-24 rounded bg-slate-200" />
                <div className="mt-2.5 h-5 w-64 rounded bg-slate-200" />
                <div className="mt-4 h-2 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        )}

        {!effectiveLoading && effectiveError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-white p-6"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-rose-700"
                aria-hidden="true"
              />
              <div className="flex-1">
                <h2 className="text-base font-semibold text-slate-900">
                  {effectiveError.isNotFound
                    ? "Course Not Found"
                    : "Unable to Load Syllabus"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {effectiveError.message}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {!effectiveError.isNotFound && (
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                  <Link
                    href="/"
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>My courses</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {!effectiveLoading && !effectiveError && chapters.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              No Chapters Seeded
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Run the database seed script to populate this course&apos;s
              chapters and sample exams.
            </p>
          </div>
        )}

        {!effectiveLoading && !effectiveError && chapters.length > 0 && (
          <div className="space-y-6">
            {course?.hasCumulativeExam && (
              <section className="rounded-xl border border-slate-900/15 bg-white p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                        {course.slug === "2ga3"
                          ? "Chapters 1–5 Practice Final"
                          : "Cumulative Practice Final"}
                      </span>
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-xs font-medium text-sky-900">
                        Always Unlocked
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-950">
                      {course.slug === "2ga3"
                        ? "Cumulative Final Exam (Chapters 1–5)"
                        : "Cumulative Practice Final"}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {course.slug === "2ga3"
                        ? "Practice across CPU, RISC-V Instructions, Arithmetic, Instruction Pipeline, and Memory Hierarchy in either the 90-min weighted 10-question final or the full 25-question bank."
                        : "Practice across all chapters in either the weighted practice final or the full question bank."}
                    </p>
                  </div>

                  <Link
                    href={`/exam/cumulative?course=${encodedCourseSlug}`}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Start Cumulative Exam</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            )}

            <ol className="space-y-4">
              {chapters.map((chapter) => {
                const examStatus = new ChapterModel(
                  chapter
                ).getExamStatusDisplay();
                const flashcardPercent =
                  chapter.totalFlashcards > 0
                    ? Math.round(
                        (chapter.masteredFlashcards / chapter.totalFlashcards) *
                          100
                      )
                    : 0;
                const canAccessExam =
                  chapter.isUnlocked &&
                  (chapter.examUnlocked ||
                    chapter.flashcardsMastered ||
                    chapter.examCompleted);

                const studyLabel = chapter.flashcardsMastered
                  ? "Review Flashcards"
                  : chapter.masteredFlashcards > 0
                    ? "Continue Study"
                    : "Study Flashcards";

                const examLabel = chapter.examCompleted
                  ? "Retake Sample Exam"
                  : "Take Sample Exam";

                return (
                  <li
                    key={chapter.id}
                    className={[
                      "rounded-xl border p-5 transition-colors sm:p-6",
                      chapter.isUnlocked
                        ? "border-slate-200 bg-white"
                        : "border-slate-200/80 bg-slate-100/60",
                    ].join(" ")}
                  >
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                            Chapter {chapter.chapterNumber}
                          </span>
                          {!chapter.isUnlocked && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>Locked</span>
                            </span>
                          )}
                          {chapter.isUnlocked && chapter.flashcardsMastered && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                              <CheckCircle2
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              <span>Flashcards Complete</span>
                            </span>
                          )}
                        </div>

                        <h2
                          className={[
                            "mt-1.5 text-lg font-semibold tracking-tight sm:text-xl",
                            chapter.isUnlocked
                              ? "text-slate-950"
                              : "text-slate-600",
                          ].join(" ")}
                        >
                          {chapter.title}
                        </h2>

                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div>
                            <div className="flex items-center justify-between text-xs font-medium">
                              <span className="text-slate-500">
                                Flashcard Progress
                              </span>
                              <span className="font-mono tabular-nums text-slate-900">
                                {chapter.masteredFlashcards} /{" "}
                                {chapter.totalFlashcards} Mastered
                              </span>
                            </div>
                            <div
                              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                              role="progressbar"
                              aria-label={`Chapter ${chapter.chapterNumber} flashcard progress`}
                              aria-valuemin={0}
                              aria-valuemax={chapter.totalFlashcards}
                              aria-valuenow={chapter.masteredFlashcards}
                            >
                              <div
                                className={[
                                  "h-full rounded-full transition-all duration-300",
                                  chapter.flashcardsMastered
                                    ? "bg-emerald-600"
                                    : "bg-slate-900",
                                ].join(" ")}
                                style={{ width: `${flashcardPercent}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex flex-col justify-center">
                            <span className="text-xs font-medium text-slate-500">
                              Exam Status
                            </span>
                            <div className="mt-1 flex items-center">
                              <span
                                className={[
                                  "inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums",
                                  examStatus.toneClass,
                                ].join(" ")}
                              >
                                {examStatus.label}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col gap-2.5 sm:w-48">
                        {chapter.isUnlocked ? (
                          <Link
                            href={`/courses/${courseSlug}/chapter/${chapter.chapterNumber}/study`}
                            className="inline-flex w-full items-center justify-between gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                          >
                            <span className="inline-flex items-center gap-2">
                              <BookOpen
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              <span>{studyLabel}</span>
                            </span>
                            <ArrowRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Link>
                        ) : (
                          <span
                            aria-disabled="true"
                            className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-medium text-slate-500"
                          >
                            <Lock className="h-4 w-4" aria-hidden="true" />
                            <span>
                              Complete Ch. {chapter.chapterNumber - 1}
                            </span>
                          </span>
                        )}

                        {canAccessExam ? (
                          <Link
                            href={`/courses/${courseSlug}/chapter/${chapter.chapterNumber}/exam`}
                            className="inline-flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                          >
                            <span className="inline-flex items-center gap-2">
                              <FileText
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              <span>{examLabel}</span>
                            </span>
                            <ArrowRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </Link>
                        ) : (
                          <span
                            aria-disabled="true"
                            className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-400"
                          >
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Exam Locked</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </main>
    </div>
  );
}

export default function CourseSyllabusPage() {
  return (
    <Suspense fallback={null}>
      <CourseSyllabusContent />
    </Suspense>
  );
}
