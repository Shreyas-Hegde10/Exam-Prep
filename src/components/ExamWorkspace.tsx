"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Unlock,
  XCircle,
} from "lucide-react";
import { McqOptionList } from "@/components/McqOptionList";
import { RichContent } from "@/components/RichContent";
import {
  GradingErrorBanner,
  WorkedSolutionPanel,
  WorkspaceStateCard,
} from "@/components/WorkspaceFeedback";
import {
  ApiHttpError,
  ExamSessionController,
  MarkdownContentHelper,
  StudyApiClient,
} from "@/client";

const apiClient = new StudyApiClient();
const markdownHelper = new MarkdownContentHelper();

export interface ExamWorkspaceProps {
  courseSlug?: string;
}

export default function ExamWorkspace({
  courseSlug: courseSlugProp,
}: ExamWorkspaceProps = {}) {
  const params = useParams<{ courseSlug?: string | string[]; n: string }>();
  const rawCourseSlug = courseSlugProp ?? params?.courseSlug;
  const courseSlug =
    (Array.isArray(rawCourseSlug) ? rawCourseSlug[0] : rawCourseSlug)?.trim() ||
    "2ga3";
  const chapterNumber = markdownHelper.parseChapterNumberParam(params?.n);
  const syllabusHref = `/courses/${courseSlug}`;

  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<{
    title: string;
    message: string;
    canRetry: boolean;
    studyHref?: string;
    studyLabel?: string;
  } | null>(null);

  const [session, setSession] = useState<ExamSessionController>(
    () => new ExamSessionController()
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const [showWorkedSolution, setShowWorkedSolution] = useState<boolean>(false);

  const [isCompleting, setIsCompleting] = useState<boolean>(false);
  const [completionError, setCompletionError] = useState<string | null>(null);

  const loadedChapterRef = useRef<string | null>(null);
  const isCompletedRef = useRef<boolean>(false);

  const {
    chapter,
    questions,
    chapterQuestionCount,
    carryoverCount,
    currentIndex,
    answerText,
    selectedOptionIndices,
    gradeResult,
    summary,
  } = session;

  const fetchExam = useCallback(
    async (targetChapter: number, signal?: AbortSignal) => {
      try {
        const data = await apiClient.getChapterExam(
          targetChapter,
          signal,
          courseSlug
        );
        const nextSession = new ExamSessionController();
        const access = nextSession.loadFromWorkspace(data);

        if (!access.allowed) {
          setSession(nextSession.clone());
          if (access.reason === "locked") {
            setLoadError({
              title: `Chapter ${targetChapter} is Locked`,
              message: `Complete Chapter ${Math.max(1, targetChapter - 1)}'s sample exam to unlock Chapter ${targetChapter}.`,
              canRetry: false,
            });
            return;
          }
          setLoadError({
            title: "Flashcard Mastery Required",
            message: `Master all flashcards in Chapter ${targetChapter} before starting the Chapter ${targetChapter} Sample Exam.`,
            canRetry: false,
            studyHref: `/courses/${courseSlug}/chapter/${targetChapter}/study`,
            studyLabel: `Study Chapter ${targetChapter} Flashcards`,
          });
          return;
        }

        loadedChapterRef.current = `${courseSlug}:${targetChapter}`;
        isCompletedRef.current = false;
        setLoadError(null);
        setSession(nextSession.clone());
        setGradingError(null);
        setShowWorkedSolution(false);
        setCompletionError(null);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiHttpError && err.status === 404) {
          setLoadError({
            title: "Chapter Not Found",
            message: err.message,
            canRetry: false,
          });
          return;
        }
        setLoadError({
          title: "Unable to Load Sample Exam",
          message:
            err instanceof Error
              ? err.message
              : "Network error while loading exam.",
          canRetry: true,
        });
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [courseSlug]
  );

  useEffect(() => {
    if (chapterNumber === null) {
      return;
    }

    // Preserve in-progress exam question/draft across Next.js <Activity> hide/show,
    // but reset to a fresh exam if the previous attempt was already completed.
    if (
      loadedChapterRef.current === `${courseSlug}:${chapterNumber}` &&
      !isCompletedRef.current
    ) {
      return;
    }

    const controller = new AbortController();
    void fetchExam(chapterNumber, controller.signal);
    return () => {
      controller.abort();
    };
  }, [chapterNumber, courseSlug, fetchExam]);

  const handleReloadExam = useCallback(() => {
    if (chapterNumber === null) {
      return;
    }
    setLoading(true);
    setLoadError(null);
    setSession((prev) => {
      const next = prev.clone();
      next.summary = null;
      return next;
    });
    isCompletedRef.current = false;
    void fetchExam(chapterNumber);
  }, [chapterNumber, fetchExam]);

  const currentQuestion = session.getCurrentQuestion();

  const handleSubmitAndGrade = useCallback(async () => {
    if (chapterNumber === null || !currentQuestion || isSubmitting) {
      return;
    }

    const isMcq = currentQuestion.questionType === "mcq";
    if (isMcq && selectedOptionIndices.length === 0) {
      setGradingError("Please select at least one option before submitting.");
      return;
    }

    setIsSubmitting(true);
    setGradingError(null);

    try {
      const result = await apiClient.gradeExamQuestion(
        isMcq
          ? {
              courseSlug,
              examChapterNumber: chapterNumber,
              questionId: currentQuestion.id,
              userAnswer: "",
              selectedOptionIndices,
            }
          : {
              courseSlug,
              examChapterNumber: chapterNumber,
              questionId: currentQuestion.id,
              userAnswer: answerText,
            }
      );
      setSession((prev) => {
        const next = prev.clone();
        next.gradeResult = result;
        return next;
      });
    } catch (err) {
      if (err instanceof ApiHttpError) {
        setGradingError(err.message);
        return;
      }
      setGradingError(
        err instanceof Error
          ? isMcq
            ? `${err.message}. Your selection has been preserved.`
            : `${err.message}. Your typed answer has been preserved.`
          : isMcq
            ? "Network error while grading. Your selection has been preserved."
            : "Network error while grading. Your typed answer has been preserved."
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [answerText, chapterNumber, courseSlug, currentQuestion, isSubmitting, selectedOptionIndices]);

  const handleCompleteExam = useCallback(async () => {
    if (chapterNumber === null || isCompleting) {
      return;
    }

    setIsCompleting(true);
    setCompletionError(null);

    try {
      const result = await apiClient.completeChapterExam(
        chapterNumber,
        courseSlug
      );
      isCompletedRef.current = true;
      setSession((prev) => {
        const next = prev.clone();
        next.summary = result;
        return next;
      });
    } catch (err) {
      setCompletionError(
        err instanceof Error
          ? err.message
          : "Network error while completing exam."
      );
    } finally {
      setIsCompleting(false);
    }
  }, [chapterNumber, courseSlug, isCompleting]);

  const handleContinue = useCallback(() => {
    const next = session.clone();
    if (next.advance()) {
      setSession(next);
      setGradingError(null);
      setShowWorkedSolution(false);
      setCompletionError(null);
      return;
    }

    void handleCompleteExam();
  }, [handleCompleteExam, session]);

  if (chapterNumber === null) {
    return (
      <WorkspaceStateCard
        title="Invalid Chapter"
        description="The requested chapter number is not valid. Choose a chapter from the syllabus."
        secondaryHref={syllabusHref}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
          <div className="rounded-xl border border-slate-200 bg-white p-8">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-72 rounded bg-slate-200" />
            <div className="mt-6 h-32 w-full rounded bg-slate-100" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <WorkspaceStateCard
        title={loadError.title}
        description={loadError.message}
        tone={loadError.canRetry ? "error" : "default"}
        actionLabel={loadError.canRetry ? "Retry" : undefined}
        onAction={loadError.canRetry ? handleReloadExam : undefined}
        secondaryHref={loadError.studyHref ?? syllabusHref}
        secondaryLabel={loadError.studyLabel ?? "Back to Syllabus"}
      />
    );
  }

  const carryoverBadgeLabel = currentQuestion?.isCarryover
    ? `Previous question from Chapter#${currentQuestion.originChapterNumber}`
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={syllabusHref}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Syllabus</span>
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-950 sm:text-lg">
                Chapter {chapter?.chapterNumber ?? chapterNumber} Sample Exam
              </h1>
              {chapter?.title && (
                <p className="truncate text-xs text-slate-500">
                  {chapter.title}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {summary ? (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800">
                Exam Summary
              </span>
            ) : (
              <>
                {carryoverCount > 0 && (
                  <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-600 sm:inline-flex">
                    {chapterQuestionCount} Ch.{chapterNumber} + {carryoverCount}{" "}
                    Carry-Over
                  </span>
                )}
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-slate-800">
                  Question {questions.length > 0 ? currentIndex + 1 : 0} of{" "}
                  {questions.length}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        {summary ? (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
              <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Chapter {summary.chapterNumber} Exam Results
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                    Total Score: {summary.scorePercent}%
                  </h2>
                  <p className="mt-1 font-mono text-sm tabular-nums text-slate-600">
                    {summary.correctCount} / {summary.totalQuestions} Correct ·{" "}
                    {summary.incorrectCount} Incorrect
                  </p>
                </div>

                {summary.unlockedChapterNumber !== null ? (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-900">
                    <Unlock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Chapter {summary.unlockedChapterNumber} Unlocked
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-900">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Final Chapter Exam Completed</span>
                  </div>
                )}
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Chapter {summary.chapterNumber} Questions
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-950">
                    {summary.chapterBreakdown.scorePercent}%
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                    {summary.chapterBreakdown.correct} /{" "}
                    {summary.chapterBreakdown.total} Correct
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Carry-Over Questions
                  </p>
                  {summary.carryoverBreakdown.total > 0 ? (
                    <>
                      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-950">
                        {summary.carryoverBreakdown.scorePercent}%
                      </p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                        {summary.carryoverBreakdown.correct} /{" "}
                        {summary.carryoverBreakdown.total} Correct
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-slate-600">
                      No carry-over questions in this exam.
                    </p>
                  )}
                </div>
              </div>

              {summary.unlockedChapterNumber !== null && (
                <div className="mt-6 border-t border-slate-200 pt-6">
                  <h3 className="text-sm font-semibold text-slate-950">
                    Queued for Chapter {summary.unlockedChapterNumber} Sample
                    Exam ({summary.queuedForNextChapter.length})
                  </h3>

                  {summary.queuedForNextChapter.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-600">
                      None — all attempted questions were answered correctly.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {summary.queuedForNextChapter.map((item) => (
                        <li
                          key={item.questionId}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="mb-2">
                            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-950">
                              {item.carryoverBadgeText ||
                                `Previous question from Chapter#${item.originChapterNumber}`}
                            </span>
                          </div>
                          <RichContent markdown={item.promptMarkdown} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-6">
                {summary.unlockedChapterNumber !== null && (
                  <Link
                    href={`/courses/${courseSlug}/chapter/${summary.unlockedChapterNumber}/study`}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                  >
                    <span>
                      Continue to Chapter {summary.unlockedChapterNumber}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}

                <Link
                  href={syllabusHref}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Syllabus</span>
                </Link>

                <button
                  type="button"
                  onClick={handleReloadExam}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake Exam</span>
                </button>
              </div>
            </section>
          </div>
        ) : !currentQuestion ? (
          <WorkspaceStateCard
            title="No Exam Questions Found"
            description={`No sample exam questions are available for Chapter ${chapterNumber}.`}
            actionLabel="Reload"
            onAction={handleReloadExam}
            secondaryHref={syllabusHref}
          />
        ) : (
          <article className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Question {currentIndex + 1} of {questions.length}
              </span>

              {carryoverBadgeLabel && (
                <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-mono text-xs font-semibold text-amber-950">
                  {carryoverBadgeLabel}
                </span>
              )}
            </div>

            <div className="space-y-6 p-6">
              <div>
                <RichContent
                  markdown={currentQuestion.promptMarkdown}
                  media={currentQuestion.media}
                />
              </div>

              {currentQuestion.questionType === "mcq" ? (
                <div>
                  <p className="mb-2 block text-sm font-medium text-slate-800">
                    Your Answer
                  </p>
                  <McqOptionList
                    options={currentQuestion.mcqOptions}
                    multiSelect={currentQuestion.mcqMultiSelect}
                    selectedIndices={selectedOptionIndices}
                    onChange={(nextIndices) => {
                      setGradingError(null);
                      setSession((prev) => {
                        const next = prev.clone();
                        next.selectedOptionIndices = nextIndices;
                        return next;
                      });
                    }}
                    disabled={isSubmitting || gradeResult !== null}
                    correctIndices={gradeResult?.correctOptionIndices}
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="exam-answer"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Your Answer
                  </label>
                  <textarea
                    id="exam-answer"
                    rows={6}
                    value={answerText}
                    onChange={(event) => {
                      const value = event.target.value;
                      setSession((prev) => {
                        const next = prev.clone();
                        next.answerText = value;
                        return next;
                      });
                    }}
                    readOnly={gradeResult !== null}
                    placeholder="Write your complete technical response..."
                    className={[
                      "mt-2 w-full rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900",
                      gradeResult !== null
                        ? "border-slate-200 bg-slate-50 text-slate-700"
                        : "border-slate-300 bg-white",
                    ].join(" ")}
                  />
                </div>
              )}

              {gradingError && (
                <GradingErrorBanner
                  message={gradingError}
                  onRetry={() => void handleSubmitAndGrade()}
                  isRetrying={isSubmitting}
                />
              )}

              <WorkedSolutionPanel
                isOpen={showWorkedSolution}
                onToggle={() => setShowWorkedSolution((prev) => !prev)}
                markdown={
                  gradeResult?.workedSolutionMarkdown ??
                  currentQuestion.workedSolutionMarkdown
                }
              />

              {completionError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-3.5 text-sm text-rose-950"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-700"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold">
                          Could Not Complete Exam
                        </p>
                        <p className="mt-0.5 text-rose-900">
                          {completionError}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCompleteExam()}
                      disabled={isCompleting}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={[
                          "h-3.5 w-3.5",
                          isCompleting ? "animate-spin" : "",
                        ].join(" ")}
                        aria-hidden="true"
                      />
                      <span>
                        {isCompleting ? "Retrying..." : "Retry Summary"}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {gradeResult && (
                <div
                  role="status"
                  className={[
                    "rounded-xl border p-4 sm:p-5",
                    gradeResult.isCorrect
                      ? "border-emerald-200 bg-emerald-50/80"
                      : "border-amber-300 bg-amber-50/80",
                  ].join(" ")}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      {gradeResult.isCorrect ? (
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
                            gradeResult.isCorrect
                              ? "text-emerald-950"
                              : "text-amber-950",
                          ].join(" ")}
                        >
                          {currentQuestion.questionType === "mcq"
                            ? gradeResult.isCorrect
                              ? "Correct — Multiple Choice"
                              : "Incorrect — Multiple Choice"
                            : gradeResult.isCorrect
                              ? "Correct"
                              : "Incorrect"}
                        </p>
                        {currentQuestion.questionType !== "mcq" && (
                          <p
                            className={[
                              "mt-0.5 font-mono text-xs tabular-nums",
                              gradeResult.isCorrect
                                ? "text-emerald-900"
                                : "text-amber-900",
                            ].join(" ")}
                          >
                            Similarity: {gradeResult.score.toFixed(2)} (
                            {Math.round(gradeResult.score * 100)}%) · Threshold:{" "}
                            {gradeResult.threshold.toFixed(2)} (
                            {Math.round(gradeResult.threshold * 100)}%)
                          </p>
                        )}
                        {gradeResult.retiredFromCarryover && (
                          <p className="mt-1 text-xs text-emerald-900">
                            Retired from carry-over queue — will not reappear in
                            future chapter exams.
                          </p>
                        )}
                        {gradeResult.queuedForNextChapter && (
                          <p className="mt-1 text-xs text-amber-900">
                            {chapterNumber < 6
                              ? `Queued for carry-over review in Chapter ${chapterNumber + 1}'s exam.`
                              : "Recorded as unresolved in the carry-over queue."}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleContinue}
                      disabled={isCompleting}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                    >
                      <span>
                        {!session.isLastQuestion()
                          ? "Next Question"
                          : isCompleting
                            ? "Finalizing Exam..."
                            : "Finish Exam & View Summary"}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {!gradeResult && (
                <div className="flex items-center justify-end border-t border-slate-200 pt-5">
                  <button
                    type="button"
                    onClick={() => void handleSubmitAndGrade()}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                  >
                    <span>
                      {isSubmitting ? "Grading..." : "Submit & Continue"}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
