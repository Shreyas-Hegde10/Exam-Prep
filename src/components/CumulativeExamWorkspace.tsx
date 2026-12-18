"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  RotateCcw,
  Shuffle,
  XCircle,
} from "lucide-react";
import { RichContent } from "@/components/RichContent";
import {
  GradingErrorBanner,
  WorkedSolutionPanel,
  WorkspaceStateCard,
  readApiErrorMessage,
} from "@/components/WorkspaceFeedback";
import type {
  CumulativeExamMode,
  CumulativeExamQuestionItem,
  CumulativeExamResponse,
  GradeCumulativeResponse,
} from "@/lib/types";

interface QuestionAttemptState {
  answerText: string;
  gradeResult: GradeCumulativeResponse | null;
  isRetrying: boolean;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function extractQuestionHeading(promptMarkdown: string, fallbackSlug: string): string {
  const firstLine = promptMarkdown.split("\n")[0]?.trim() ?? "";
  const cleaned = firstLine.replace(/^\*\*|\*\*$/g, "").trim();
  return cleaned || fallbackSlug;
}

async function fetchCumulativeExamData(
  mode: CumulativeExamMode,
  signal?: AbortSignal
): Promise<CumulativeExamResponse> {
  const response = await fetch(`/api/exam/cumulative?mode=${mode}`, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    const message = await readApiErrorMessage(
      response,
      "Failed to load cumulative exam"
    );
    throw new Error(message);
  }

  return (await response.json()) as CumulativeExamResponse;
}

export default function CumulativeExamWorkspace() {
  const [mode, setMode] = useState<CumulativeExamMode>("weighted");
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [questions, setQuestions] = useState<CumulativeExamQuestionItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [attempts, setAttempts] = useState<Record<number, QuestionAttemptState>>(
    {}
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const [showWorkedSolution, setShowWorkedSolution] = useState<boolean>(false);
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [isMissedOnlyPass, setIsMissedOnlyPass] = useState<boolean>(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const resetSessionWithQuestions = useCallback(
    (nextQuestions: CumulativeExamQuestionItem[], missedOnly = false) => {
      setQuestions(nextQuestions);
      setCurrentIndex(0);
      setAttempts({});
      setGradingError(null);
      setShowWorkedSolution(false);
      setShowSummary(false);
      setIsMissedOnlyPass(missedOnly);
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();

    fetchCumulativeExamData(mode, controller.signal)
      .then((data) => {
        setLoadError(null);
        resetSessionWithQuestions(data.questions, false);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load cumulative exam."
        );
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [mode, resetSessionWithQuestions]);

  const handleModeSwitch = useCallback(
    (nextMode: CumulativeExamMode) => {
      if (nextMode === mode && !isMissedOnlyPass) {
        return;
      }
      setLoading(true);
      setLoadError(null);
      if (nextMode === mode) {
        fetchCumulativeExamData(nextMode)
          .then((data) => {
            resetSessionWithQuestions(data.questions, false);
            setLoading(false);
          })
          .catch((err: unknown) => {
            setLoadError(
              err instanceof Error
                ? err.message
                : "Unable to load cumulative exam."
            );
            setLoading(false);
          });
      } else {
        setMode(nextMode);
      }
    },
    [isMissedOnlyPass, mode, resetSessionWithQuestions]
  );

  const handleShuffle = useCallback(() => {
    if (questions.length <= 1 || isSubmitting) {
      return;
    }
    resetSessionWithQuestions(shuffleArray(questions), isMissedOnlyPass);
  }, [isMissedOnlyPass, isSubmitting, questions, resetSessionWithQuestions]);

  const currentQuestion = questions[currentIndex] ?? null;
  const currentAttempt: QuestionAttemptState = currentQuestion
    ? (attempts[currentQuestion.id] ?? {
        answerText: "",
        gradeResult: null,
        isRetrying: false,
      })
    : { answerText: "", gradeResult: null, isRetrying: false };

  const isLockedAfterGrade =
    currentAttempt.gradeResult !== null && !currentAttempt.isRetrying;

  const handleAnswerChange = useCallback(
    (value: string) => {
      if (!currentQuestion) {
        return;
      }
      setAttempts((prev) => {
        const existing = prev[currentQuestion.id] ?? {
          answerText: "",
          gradeResult: null,
          isRetrying: false,
        };
        return {
          ...prev,
          [currentQuestion.id]: {
            ...existing,
            answerText: value,
          },
        };
      });
    },
    [currentQuestion]
  );

  const handleGradeSubmit = useCallback(async () => {
    if (!currentQuestion || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setGradingError(null);

    try {
      const response = await fetch("/api/grade/cumulative", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: currentQuestion.id,
          userAnswer: currentAttempt.answerText,
        }),
      });

      if (!response.ok) {
        const message = await readApiErrorMessage(
          response,
          "Unable to grade your answer"
        );
        setGradingError(message);
        return;
      }

      const result = (await response.json()) as GradeCumulativeResponse;
      setAttempts((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          answerText: currentAttempt.answerText,
          gradeResult: result,
          isRetrying: false,
        },
      }));
    } catch (err) {
      setGradingError(
        err instanceof Error
          ? `${err.message}. Your typed answer has been preserved.`
          : "Network error while grading. Your typed answer has been preserved."
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [currentAttempt.answerText, currentQuestion, isSubmitting]);

  const handleRetryCurrentQuestion = useCallback(() => {
    if (!currentQuestion) {
      return;
    }
    setGradingError(null);
    setAttempts((prev) => {
      const existing = prev[currentQuestion.id];
      if (!existing) {
        return prev;
      }
      return {
        ...prev,
        [currentQuestion.id]: {
          ...existing,
          isRetrying: true,
        },
      };
    });
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [currentQuestion]);

  const handleNavigate = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= questions.length || isSubmitting) {
        return;
      }
      setCurrentIndex(nextIndex);
      setGradingError(null);
      setShowWorkedSolution(false);
    },
    [isSubmitting, questions.length]
  );

  const stats = useMemo(() => {
    let gradedCount = 0;
    let correctCount = 0;
    const byChapter = new Map<
      number,
      { chapterNumber: number; title: string; total: number; correct: number }
    >();
    const missedQuestions: CumulativeExamQuestionItem[] = [];

    for (const q of questions) {
      const entry = byChapter.get(q.originChapterNumber) ?? {
        chapterNumber: q.originChapterNumber,
        title: q.chapterTitle,
        total: 0,
        correct: 0,
      };
      entry.total += 1;

      const att = attempts[q.id];
      if (att?.gradeResult) {
        gradedCount += 1;
        if (att.gradeResult.isCorrect) {
          correctCount += 1;
          entry.correct += 1;
        } else {
          missedQuestions.push(q);
        }
      } else {
        missedQuestions.push(q);
      }
      byChapter.set(q.originChapterNumber, entry);
    }

    const total = questions.length;
    const scorePercent =
      total > 0 ? Math.round((correctCount / total) * 100) : 0;

    return {
      total,
      gradedCount,
      correctCount,
      scorePercent,
      chapterBreakdown: Array.from(byChapter.values()).sort(
        (a, b) => a.chapterNumber - b.chapterNumber
      ),
      missedQuestions,
    };
  }, [attempts, questions]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
          <div className="rounded-xl border border-slate-200 bg-white p-8">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="mt-3 h-7 w-72 rounded bg-slate-200" />
            <div className="mt-6 h-32 w-full rounded bg-slate-100" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <WorkspaceStateCard
        title="Unable to Load Cumulative Exam"
        description={loadError}
        actionLabel="Retry"
        onAction={() => handleModeSwitch(mode)}
        tone="error"
      />
    );
  }

  if (questions.length === 0) {
    return (
      <WorkspaceStateCard
        title="No Exam Questions Available"
        description="Run the database seed script to populate Chapters 1–5 exam questions."
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Syllabus</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Cumulative exam mode"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleModeSwitch("weighted")}
                  className={[
                    "rounded-md px-2.5 py-1 font-medium transition-colors",
                    mode === "weighted" && !isMissedOnlyPass
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:text-slate-950",
                  ].join(" ")}
                >
                  90-Min Final (10 Qs)
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch("full")}
                  className={[
                    "rounded-md px-2.5 py-1 font-medium transition-colors",
                    mode === "full" && !isMissedOnlyPass
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:text-slate-950",
                  ].join(" ")}
                >
                  Full Ch 1–5 (25 Qs)
                </button>
              </div>

              {!showSummary && (
                <button
                  type="button"
                  onClick={handleShuffle}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 disabled:opacity-50"
                >
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Shuffle</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-950 sm:text-xl">
                Cumulative Final Exam (Chapters 1–5)
                {isMissedOnlyPass && (
                  <span className="ml-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                    Missed Questions Review
                  </span>
                )}
              </h1>
            </div>
            {!showSummary && (
              <p className="font-mono text-xs font-medium tabular-nums text-slate-600">
                Question {currentIndex + 1} of {questions.length} &middot;{" "}
                {stats.gradedCount}/{questions.length} graded
              </p>
            )}
          </div>

          {!showSummary && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-slate-900 transition-all duration-200"
                style={{
                  width: `${Math.round(((currentIndex + 1) / questions.length) * 100)}%`,
                }}
              />
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        {showSummary ? (
          <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-col gap-2 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Cumulative Exam Summary
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                  {stats.correctCount} / {stats.total} Correct (
                  {stats.scorePercent}%)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {stats.gradedCount} of {stats.total} questions graded across
                  Chapters 1–5.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {stats.missedQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      resetSessionWithQuestions(stats.missedQuestions, true)
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Retry Missed ({stats.missedQuestions.length})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleModeSwitch(mode)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <span>Retake Exam</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Performance by Chapter
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {stats.chapterBreakdown.map((ch) => {
                  const pct =
                    ch.total > 0 ? Math.round((ch.correct / ch.total) * 100) : 0;
                  return (
                    <div
                      key={ch.chapterNumber}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          Ch {ch.chapterNumber}: {ch.title}
                        </p>
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-700">
                          {ch.correct}/{ch.total} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-slate-900"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {stats.missedQuestions.length > 0 && (
              <div className="border-t border-slate-200 pt-5">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Questions Missed or Unanswered ({stats.missedQuestions.length})
                </h3>
                <ul className="mt-3 space-y-2">
                  {stats.missedQuestions.map((q) => (
                    <li
                      key={q.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm"
                    >
                      <span className="font-medium text-slate-900">
                        {extractQuestionHeading(q.promptMarkdown, q.slug)}
                      </span>
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        Chapter #{q.originChapterNumber} &middot;{" "}
                        {q.topicSection}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end border-t border-slate-200 pt-4">
              <Link
                href="/"
                className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-950"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Return to Syllabus</span>
              </Link>
            </div>
          </section>
        ) : (
          currentQuestion && (
            <article className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-6 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
                    Chapter #{currentQuestion.originChapterNumber}
                  </span>
                  <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-mono text-xs font-medium text-sky-900">
                    {currentQuestion.topicSection}
                  </span>
                </div>
                <span className="text-xs text-slate-500">
                  {currentQuestion.chapterTitle}
                </span>
              </div>

              <div className="space-y-6 p-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                  <RichContent
                    markdown={currentQuestion.promptMarkdown}
                    media={currentQuestion.media}
                  />
                </div>

                <div>
                  <label
                    htmlFor="cumulative-exam-answer"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Your Answer
                  </label>
                  <textarea
                    ref={textareaRef}
                    id="cumulative-exam-answer"
                    rows={6}
                    value={currentAttempt.answerText}
                    onChange={(event) => handleAnswerChange(event.target.value)}
                    readOnly={isLockedAfterGrade}
                    placeholder="Write your complete answer covering each sub-part..."
                    className={[
                      "mt-2 w-full rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900",
                      isLockedAfterGrade
                        ? "border-slate-200 bg-slate-50 text-slate-700"
                        : "border-slate-300 bg-white",
                    ].join(" ")}
                  />
                </div>

                {gradingError && (
                  <GradingErrorBanner
                    message={gradingError}
                    onRetry={() => void handleGradeSubmit()}
                    isRetrying={isSubmitting}
                  />
                )}

                <WorkedSolutionPanel
                  isOpen={showWorkedSolution}
                  onToggle={() => setShowWorkedSolution((prev) => !prev)}
                  markdown={
                    currentAttempt.gradeResult?.workedSolutionMarkdown ??
                    currentQuestion.workedSolutionMarkdown
                  }
                />

                {isLockedAfterGrade && currentAttempt.gradeResult && (
                  <div
                    role="status"
                    className={[
                      "rounded-xl border p-4 sm:p-5",
                      currentAttempt.gradeResult.isCorrect
                        ? "border-emerald-200 bg-emerald-50/80"
                        : "border-amber-300 bg-amber-50/80",
                    ].join(" ")}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-2.5">
                        {currentAttempt.gradeResult.isCorrect ? (
                          <CheckCircle2
                            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
                            aria-hidden="true"
                          />
                        )}
                        <div>
                          <p
                            className={[
                              "text-sm font-semibold",
                              currentAttempt.gradeResult.isCorrect
                                ? "text-emerald-950"
                                : "text-amber-950",
                            ].join(" ")}
                          >
                            {currentAttempt.gradeResult.isCorrect
                              ? "Correct"
                              : "Incorrect"}
                          </p>
                          <p
                            className={[
                              "mt-0.5 font-mono text-xs tabular-nums",
                              currentAttempt.gradeResult.isCorrect
                                ? "text-emerald-900"
                                : "text-amber-900",
                            ].join(" ")}
                          >
                            Similarity:{" "}
                            {currentAttempt.gradeResult.score.toFixed(2)} (
                            {Math.round(currentAttempt.gradeResult.score * 100)}
                            %) &middot; Threshold:{" "}
                            {currentAttempt.gradeResult.threshold.toFixed(2)} (
                            {Math.round(
                              currentAttempt.gradeResult.threshold * 100
                            )}
                            %)
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!currentAttempt.gradeResult.isCorrect && (
                          <button
                            type="button"
                            onClick={handleRetryCurrentQuestion}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-sm font-medium text-amber-950 transition-colors hover:bg-amber-100"
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            <span>Retry Question</span>
                          </button>
                        )}
                        {currentIndex + 1 < questions.length ? (
                          <button
                            type="button"
                            onClick={() => handleNavigate(currentIndex + 1)}
                            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                          >
                            <span>Next Question</span>
                            <ArrowRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowSummary(true)}
                            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                          >
                            <ClipboardList
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>View Summary</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                  <button
                    type="button"
                    onClick={() => handleNavigate(currentIndex - 1)}
                    disabled={currentIndex === 0 || isSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Previous</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isLockedAfterGrade && (
                      <button
                        type="button"
                        onClick={() => void handleGradeSubmit()}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>
                          {isSubmitting ? "Grading..." : "Submit Answer"}
                        </span>
                      </button>
                    )}

                    {currentIndex + 1 < questions.length ? (
                      <button
                        type="button"
                        onClick={() => handleNavigate(currentIndex + 1)}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-45"
                      >
                        <span>Next</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowSummary(true)}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-45"
                      >
                        <ClipboardList
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                        <span>Finish &amp; Summary</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          )
        )}
      </main>
    </div>
  );
}
