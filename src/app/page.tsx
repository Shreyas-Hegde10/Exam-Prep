"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, BookOpen, CheckCircle2, Lock } from "lucide-react";
import type { ChapterSummary, CourseSummary } from "@/lib/types";
import { StudyApiClient } from "@/client";

const apiClient = new StudyApiClient();

interface CourseNodeCircleProps {
  chapter: ChapterSummary;
}

function CourseNodeCircle({ chapter }: CourseNodeCircleProps) {
  const percent =
    chapter.totalFlashcards > 0
      ? Math.round((chapter.masteredFlashcards / chapter.totalFlashcards) * 100)
      : 0;
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - percent / 100);

  const isMastered = chapter.flashcardsMastered;
  const isLocked = !chapter.isUnlocked;

  const ringColor = isMastered
    ? "stroke-emerald-600"
    : chapter.masteredFlashcards > 0
      ? "stroke-slate-900"
      : "stroke-transparent";

  const bgClass = isMastered
    ? "bg-emerald-50 text-emerald-700"
    : isLocked
      ? "bg-slate-100 text-slate-400"
      : "bg-slate-100 text-slate-700";

  return (
    <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white">
      <svg
        className="h-10 w-10 -rotate-90"
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          strokeWidth="2.5"
          className="stroke-slate-200"
        />
        {percent > 0 && (
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className={ringColor}
          />
        )}
      </svg>
      <span
        className={[
          "absolute flex h-7 w-7 items-center justify-center rounded-full",
          bgClass,
        ].join(" ")}
      >
        {isMastered ? (
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        ) : isLocked ? (
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </span>
    </span>
  );
}

function CourseCardSkeleton() {
  return (
    <div
      className="rounded-xl border border-slate-200 bg-white p-6"
      aria-busy="true"
      aria-label="Loading course"
    >
      <div className="border-b border-slate-200 pb-3">
        <div className="h-4 w-28 rounded bg-slate-200" />
        <div className="mt-1.5 h-3 w-48 rounded bg-slate-100" />
      </div>
      <div className="mt-5 space-y-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-4">
            <div className="h-10 w-10 shrink-0 rounded-full bg-slate-200" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-48 rounded bg-slate-200" />
              <div className="h-3 w-24 rounded bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MyCoursesPage() {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiClient
      .getCourses(controller.signal)
      .then((data) => {
        setError(null);
        setCourses(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load courses. Please try again."
        );
        setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          My courses
        </h1>

        {!loading && error && (
          <div
            role="alert"
            className="mt-8 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50/60 p-4 text-sm text-rose-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && courses.length === 0 && (
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">No courses available yet.</p>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
          {loading && (
            <>
              <CourseCardSkeleton />
              <CourseCardSkeleton />
            </>
          )}

          {!loading &&
            !error &&
            courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                className="group block rounded-xl border border-slate-200 bg-white p-6 transition-colors hover:border-slate-300 hover:bg-slate-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                <div className="border-b border-slate-200 pb-3">
                  <h2 className="text-base font-semibold tracking-tight text-slate-950 group-hover:text-slate-900">
                    {course.code}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {course.title}
                  </p>
                </div>

                {course.chapters.length === 0 ? (
                  <p className="mt-5 text-sm text-slate-600">
                    No chapters available yet.
                  </p>
                ) : (
                  <ol className="relative mt-5 space-y-5">
                    {course.chapters.map((chapter, idx) => {
                      const isLast = idx === course.chapters.length - 1;
                      const showProgress =
                        chapter.masteredFlashcards > 0 ||
                        chapter.flashcardsMastered;

                      return (
                        <li
                          key={chapter.id}
                          className="relative flex items-center gap-4"
                        >
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute left-5 top-10 h-[calc(100%-0.5rem)] w-px -translate-x-1/2 bg-slate-200"
                            />
                          )}

                          <CourseNodeCircle chapter={chapter} />

                          <div className="min-w-0 flex-1">
                            <p
                              className={[
                                "truncate text-sm font-medium",
                                chapter.isUnlocked
                                  ? "text-slate-900"
                                  : "text-slate-500",
                              ].join(" ")}
                            >
                              {chapter.title}
                            </p>
                            {showProgress && (
                              <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                                {chapter.masteredFlashcards} /{" "}
                                {chapter.totalFlashcards} completed
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Link>
            ))}
        </div>
      </main>
    </div>
  );
}
