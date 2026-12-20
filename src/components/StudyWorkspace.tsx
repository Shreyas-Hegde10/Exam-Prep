"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  RotateCcw,
  SkipForward,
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
  MarkdownContentHelper,
  StudyApiClient,
  StudySessionController,
} from "@/client";
import type {
  FlashcardItem,
  FlashcardStatus,
  FlashcardWorkspaceResponse,
} from "@/lib/types";

const apiClient = new StudyApiClient();
const markdownHelper = new MarkdownContentHelper();

const ATTEMPT_STATUS_STYLE: Record<
  Exclude<FlashcardStatus, "unseen">,
  {
    label: string;
    badgeClassName: string;
    bannerClassName: string;
    titleClassName: string;
    textClassName: string;
  }
> = {
  wrong: {
    label: "Needs Retry",
    badgeClassName: "border-amber-300 bg-amber-50 text-amber-900",
    bannerClassName: "border-amber-200 bg-amber-50/70",
    titleClassName: "text-amber-950",
    textClassName: "text-amber-900",
  },
  mastered: {
    label: "Mastered",
    badgeClassName: "border-emerald-200 bg-emerald-50 text-emerald-800",
    bannerClassName: "border-emerald-200 bg-emerald-50/70",
    titleClassName: "text-emerald-950",
    textClassName: "text-emerald-900",
  },
};

function CardStatusBadge({ status }: { status: FlashcardStatus }) {
  if (status === "unseen") {
    return null;
  }
  const style = ATTEMPT_STATUS_STYLE[status];
  const Icon = status === "mastered" ? CheckCircle2 : XCircle;

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold",
        style.badgeClassName,
      ].join(" ")}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

function CardAttemptStatusBanner({
  status,
  lastSimilarityScore,
  description,
}: {
  status: Exclude<FlashcardStatus, "unseen">;
  lastSimilarityScore: number | null;
  description: string;
}) {
  const style = ATTEMPT_STATUS_STYLE[status];
  const Icon = status === "mastered" ? CheckCircle2 : XCircle;
  const similarityLabel =
    markdownHelper.formatSimilarityLabel(lastSimilarityScore);

  return (
    <div
      className={["rounded-lg border px-4 py-3", style.bannerClassName].join(
        " "
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon
          className={["mt-0.5 h-4 w-4 shrink-0", style.titleClassName].join(" ")}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className={["text-xs font-semibold", style.titleClassName].join(" ")}>
              {style.label}
            </span>
            {similarityLabel && (
              <span
                className={[
                  "font-mono text-xs tabular-nums",
                  style.textClassName,
                ].join(" ")}
              >
                {similarityLabel}
              </span>
            )}
          </div>
          <p className={["mt-1 text-xs", style.textClassName].join(" ")}>
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}

function PreviousFlashcardButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>Previous Flashcard</span>
    </button>
  );
}

function SkipFlashcardButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
    >
      <span>Skip Flashcard</span>
      <SkipForward className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export interface StudyWorkspaceProps {
  courseSlug?: string;
}

export default function StudyWorkspace({
  courseSlug: courseSlugProp,
}: StudyWorkspaceProps = {}) {
  const params = useParams<{ courseSlug?: string | string[]; n: string }>();
  const rawCourseSlug = courseSlugProp ?? params?.courseSlug;
  const courseSlug =
    (Array.isArray(rawCourseSlug) ? rawCourseSlug[0] : rawCourseSlug)?.trim() ||
    "2ga3";
  const chapterNumber = markdownHelper.parseChapterNumberParam(params?.n);
  const syllabusHref = `/courses/${courseSlug}`;
  const examHref =
    chapterNumber !== null
      ? `/courses/${courseSlug}/chapter/${chapterNumber}/exam`
      : syllabusHref;

  const [loading, setLoading] = useState<boolean>(true);
  const [transitioningQueue, setTransitioningQueue] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<{
    title: string;
    message: string;
    canRetry: boolean;
  } | null>(null);

  const [session, setSession] = useState<StudySessionController>(
    () => new StudySessionController()
  );
  const [allMicroconcepts, setAllMicroconcepts] = useState<FlashcardItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [masteredCount, setMasteredCount] = useState<number>(0);

  const [showFlashcardReview, setShowFlashcardReview] =
    useState<boolean>(false);
  const [showCompletedReview, setShowCompletedReview] =
    useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const [showWorkedSolution, setShowWorkedSolution] = useState<boolean>(false);

  const loadedChapterRef = useRef<string | null>(null);
  const modeRef = useRef<StudySessionController["mode"]>("main");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const {
    chapter,
    mode,
    queue,
    currentIndex,
    step: viewStep,
    answerText,
    selectedOptionIndices,
    gradeResult,
  } = session;

  const applyWorkspaceData = useCallback((data: FlashcardWorkspaceResponse) => {
    const nextSession = new StudySessionController();
    nextSession.loadFromWorkspace(data);

    setAllMicroconcepts(data.microconcepts);
    setTotalCount(data.totalCount);
    setMasteredCount(data.masteredCount);
    modeRef.current = nextSession.mode;
    setSession(nextSession.clone());
    setShowFlashcardReview(false);
    setGradingError(null);
    setShowWorkedSolution(false);
  }, []);

  const fetchFlashcards = useCallback(
    async (
      targetChapter: number,
      options: { signal?: AbortSignal } = {}
    ) => {
      const { signal } = options;

      try {
        const data = await apiClient.getChapterFlashcards(
          targetChapter,
          signal,
          courseSlug
        );

        if (!data.chapter.isUnlocked) {
          setSession((prev) => {
            const next = prev.clone();
            next.chapter = data.chapter;
            return next;
          });
          setLoadError({
            title: `Chapter ${targetChapter} is Locked`,
            message: `Complete Chapter ${Math.max(1, targetChapter - 1)}'s sample exam to unlock Chapter ${targetChapter}.`,
            canRetry: false,
          });
          return;
        }

        loadedChapterRef.current = `${courseSlug}:${targetChapter}`;
        setLoadError(null);
        applyWorkspaceData(data);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiHttpError && err.status === 403) {
          setLoadError({
            title: `Chapter ${targetChapter} is Locked`,
            message: err.message,
            canRetry: false,
          });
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
          title: "Unable to Load Flashcards",
          message:
            err instanceof Error
              ? err.message
              : "Network error while loading flashcards.",
          canRetry: true,
        });
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setTransitioningQueue(false);
        }
      }
    },
    [applyWorkspaceData, courseSlug]
  );

  useEffect(() => {
    if (chapterNumber === null) {
      return;
    }

    // Preserve in-progress recall/draft state across Next.js <Activity> hide/show
    // when returning to an active chapter session.
    if (
      loadedChapterRef.current === `${courseSlug}:${chapterNumber}` &&
      modeRef.current !== "completed"
    ) {
      return;
    }

    const controller = new AbortController();
    void fetchFlashcards(chapterNumber, { signal: controller.signal });
    return () => {
      controller.abort();
    };
  }, [chapterNumber, courseSlug, fetchFlashcards]);

  const handleReloadFlashcards = useCallback(
    (isQueueTransition = false) => {
      if (chapterNumber === null) {
        return;
      }
      if (isQueueTransition) {
        setTransitioningQueue(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      void fetchFlashcards(chapterNumber);
    },
    [chapterNumber, fetchFlashcards]
  );

  const currentCard = session.getCurrentCard();

  const handleGradeSubmit = useCallback(async () => {
    if (!currentCard || isSubmitting) {
      return;
    }

    const isMcq = currentCard.questionType === "mcq";
    if (isMcq && selectedOptionIndices.length === 0) {
      setGradingError("Please select at least one option before submitting.");
      return;
    }

    setIsSubmitting(true);
    setGradingError(null);

    try {
      const result = await apiClient.gradeFlashcard(
        isMcq
          ? {
              microconceptId: currentCard.id,
              userAnswer: "",
              selectedOptionIndices,
            }
          : {
              microconceptId: currentCard.id,
              userAnswer: answerText,
            }
      );

      setSession((prev) => {
        const next = prev.clone();
        next.applyGradeResult(result);
        return next;
      });

      if (result.status === "mastered" && currentCard.status !== "mastered") {
        setMasteredCount((prev) =>
          totalCount > 0 ? Math.min(totalCount, prev + 1) : prev + 1
        );
      } else if (
        result.status !== "mastered" &&
        currentCard.status === "mastered"
      ) {
        setMasteredCount((prev) => Math.max(0, prev - 1));
      }

      setAllMicroconcepts((prev) =>
        prev.map((item) =>
          item.id === currentCard.id
            ? {
                ...item,
                status: result.status,
                attemptsCount: item.attemptsCount + 1,
                lastUserAnswer: isMcq ? "" : answerText,
                lastSimilarityScore: result.score,
                workedSolutionMarkdown:
                  result.workedSolutionMarkdown || item.workedSolutionMarkdown,
              }
            : item
        )
      );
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
  }, [answerText, currentCard, isSubmitting, selectedOptionIndices, totalCount]);

  const handleOpenRecall = useCallback(() => {
    setGradingError(null);
    setSession((prev) => {
      const next = prev.clone();
      next.gradeResult = null;
      next.step = "recall";
      return next;
    });
  }, []);

  const handleRetryQuestion = useCallback(() => {
    setGradingError(null);
    setSession((prev) => {
      const next = prev.clone();
      next.gradeResult = null;
      next.selectedOptionIndices = [];
      return next;
    });
    if (typeof window !== "undefined" && currentCard?.questionType !== "mcq") {
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  }, [currentCard?.questionType]);

  const handlePrevious = useCallback(() => {
    if (isSubmitting || currentIndex <= 0) {
      return;
    }

    const next = session.clone();
    next.currentIndex = currentIndex - 1;
    const prevCard = next.getCurrentCard();
    next.step = next.mode === "remediation" ? "recall" : "study";
    next.gradeResult = null;
    next.selectedOptionIndices = [];
    next.answerText =
      !prevCard || prevCard.status === "unseen"
        ? ""
        : next.mode === "main"
          ? (prevCard.lastUserAnswer ?? "")
          : "";
    setSession(next);
    setShowFlashcardReview(false);
    setGradingError(null);
    setShowWorkedSolution(false);
  }, [currentIndex, isSubmitting, session]);

  const handleAdvance = useCallback(() => {
    if (chapterNumber === null || isSubmitting) {
      return;
    }

    if (currentIndex + 1 < queue.length) {
      const next = session.clone();
      next.advance();
      modeRef.current = next.mode;
      setSession(next);
      setShowFlashcardReview(false);
      setGradingError(null);
      setShowWorkedSolution(false);
      return;
    }

    handleReloadFlashcards(true);
  }, [
    chapterNumber,
    currentIndex,
    handleReloadFlashcards,
    isSubmitting,
    queue.length,
    session,
  ]);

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
            <div className="h-4 w-36 rounded bg-slate-200" />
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
        onAction={
          loadError.canRetry ? () => handleReloadFlashcards(false) : undefined
        }
        secondaryHref={syllabusHref}
      />
    );
  }

  const progressPercent =
    totalCount > 0 ? Math.round((masteredCount / totalCount) * 100) : 0;

  const modeBadge =
    mode === "remediation"
      ? {
          label: "Retry Missed Questions",
          className: "border-amber-300 bg-amber-50 text-amber-900",
        }
      : mode === "completed"
        ? {
            label: "Completed",
            className: "border-emerald-200 bg-emerald-50 text-emerald-800",
          }
        : {
            label: "Learning",
            className: "border-slate-200 bg-slate-100 text-slate-800",
          };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
                  Chapter {chapter?.chapterNumber ?? chapterNumber}:{" "}
                  {chapter?.title ?? "Study"}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {chapter?.examUnlocked && mode !== "completed" && (
                <Link
                  href={examHref}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Take Exam</span>
                </Link>
              )}
              <span
                className={[
                  "inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold",
                  modeBadge.className,
                ].join(" ")}
              >
                {modeBadge.label}
              </span>
              <span className="font-mono text-xs font-medium tabular-nums text-slate-700">
                {masteredCount} / {totalCount} Mastered
              </span>
            </div>
          </div>

          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
            role="progressbar"
            aria-label={`Chapter ${chapterNumber} flashcard mastery`}
            aria-valuemin={0}
            aria-valuemax={totalCount}
            aria-valuenow={masteredCount}
          >
            <div
              className={[
                "h-full rounded-full transition-all duration-300",
                mode === "completed" ? "bg-emerald-600" : "bg-slate-900",
              ].join(" ")}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        {transitioningQueue && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              Checking chapter mastery status...
            </p>
          </div>
        )}

        {!transitioningQueue && mode === "completed" && (
          <div className="space-y-6">
            <section className="rounded-xl border border-emerald-200 bg-white p-6 sm:p-8">
              <div className="flex items-start gap-3.5">
                <CheckCircle2
                  className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-800">
                    Flashcards Mastered
                  </p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">
                    Chapter {chapterNumber} Microconcepts Complete
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    You have mastered all {totalCount} microconcept flashcards in{" "}
                    <span className="font-medium text-slate-900">
                      {chapter?.title}
                    </span>
                    . The Chapter {chapterNumber} Sample Exam is now unlocked.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      href={examHref}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                    >
                      <FileText className="h-4 w-4" aria-hidden="true" />
                      <span>Launch Chapter {chapterNumber} Sample Exam</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>

                    <Link
                      href={syllabusHref}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Back to Syllabus</span>
                    </Link>

                    {allMicroconcepts.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setShowCompletedReview((prev) => !prev)
                        }
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                      >
                        <BookOpen className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {showCompletedReview
                            ? "Hide Reference Notes"
                            : "Review Flashcard Notes"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {showCompletedReview && allMicroconcepts.length > 0 && (
              <section className="space-y-4">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  Chapter {chapterNumber} Reference Flashcards
                </h3>
                {allMicroconcepts.map((card) => (
                  <article
                    key={card.id}
                    className="rounded-xl border border-slate-200 bg-white p-6"
                  >
                    <p className="font-mono text-xs uppercase tracking-wider text-slate-500">
                      {card.conceptTitle}
                      {card.slideRange ? ` · Slides ${card.slideRange}` : ""}
                    </p>
                    <h4 className="mt-1 text-lg font-semibold text-slate-950">
                      {card.title}
                    </h4>
                    <div className="mt-4">
                      <RichContent markdown={card.explanationMarkdown} />
                    </div>
                    {(card.examplesMarkdown.trim().length > 0 ||
                      card.media.length > 0) && (
                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Examples &amp; Diagrams
                        </p>
                        <RichContent
                          markdown={card.examplesMarkdown}
                          media={card.media}
                        />
                      </div>
                    )}
                  </article>
                ))}
              </section>
            )}
          </div>
        )}

        {!transitioningQueue && mode !== "completed" && !currentCard && (
          <WorkspaceStateCard
            title="No Flashcards Available"
            description="No flashcards were found for this chapter queue."
            actionLabel="Reload"
            onAction={() => handleReloadFlashcards(false)}
            secondaryHref={syllabusHref}
          />
        )}

        {!transitioningQueue && mode !== "completed" && currentCard && (
          <article className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {currentCard.conceptTitle}
                  </span>
                  {currentCard.slideRange && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        Slides {currentCard.slideRange}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">
                  {currentCard.title}
                </h2>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <CardStatusBadge status={currentCard.status} />
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-slate-700">
                  {mode === "remediation" ? "Missed Card" : "Card"}{" "}
                  {currentIndex + 1} of {queue.length}
                </span>
              </div>
            </div>

            {/* Study View (Learning mode before clicking Test Understanding) */}
            {viewStep === "study" && (
              <div className="space-y-6 p-6">
                {currentCard.status !== "unseen" && (
                  <CardAttemptStatusBanner
                    status={currentCard.status}
                    lastSimilarityScore={currentCard.lastSimilarityScore}
                    description={
                      currentCard.status === "wrong"
                        ? "You previously missed this flashcard. Review the explanation below, retry the question, or move on to the next card."
                        : "You have already mastered this flashcard. Review the material below, practice again, or continue to the next card."
                    }
                  />
                )}

                <div>
                  <h3 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Concept Explanation
                  </h3>
                  <RichContent markdown={currentCard.explanationMarkdown} />
                </div>

                {(currentCard.examplesMarkdown.trim().length > 0 ||
                  currentCard.media.length > 0) && (
                  <div className="border-t border-slate-200 pt-6">
                    <h3 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Examples &amp; Slide Media
                    </h3>
                    <RichContent
                      markdown={currentCard.examplesMarkdown}
                      media={currentCard.media}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                  <PreviousFlashcardButton
                    disabled={currentIndex === 0 || isSubmitting}
                    onClick={handlePrevious}
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    {currentCard.status === "wrong" && (
                      <>
                        <button
                          type="button"
                          onClick={handleOpenRecall}
                          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          <span>Retry Question</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleAdvance}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                        >
                          <span>Next Question</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}

                    {currentCard.status === "mastered" && (
                      <>
                        <button
                          type="button"
                          onClick={handleOpenRecall}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                        >
                          <span>Test Understanding</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleAdvance}
                          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <span>Next Question</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}

                    {currentCard.status === "unseen" && (
                      <>
                        <SkipFlashcardButton
                          disabled={isSubmitting}
                          onClick={handleAdvance}
                        />
                        <button
                          type="button"
                          onClick={handleOpenRecall}
                          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <span>Test Understanding</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Recall View (Active free-response prompt + grading) */}
            {viewStep === "recall" && (
              <div className="space-y-6 p-6">
                {mode === "remediation" && (
                  <div
                    className={[
                      "rounded-lg border px-4 py-3",
                      currentCard.status === "mastered"
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-amber-200 bg-amber-50/70",
                    ].join(" ")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {currentCard.status !== "unseen" && (
                          <CardStatusBadge status={currentCard.status} />
                        )}
                        <p
                          className={[
                            "text-xs font-medium",
                            currentCard.status === "mastered"
                              ? "text-emerald-950"
                              : "text-amber-950",
                          ].join(" ")}
                        >
                          {currentCard.status === "mastered"
                            ? "Remediation pass — mastered on this round. Review notes, re-submit, or move on."
                            : "Remediation pass — answer from memory or review the flashcard material if needed."}
                          {currentCard.lastSimilarityScore !== null && (
                            <span className="ml-1.5 font-mono tabular-nums">
                              ({markdownHelper.formatSimilarityLabel(currentCard.lastSimilarityScore)})
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setShowFlashcardReview((prev) => !prev)
                        }
                        aria-expanded={showFlashcardReview}
                        className={[
                          "inline-flex items-center gap-1.5 rounded-md border bg-white px-2.5 py-1 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                          currentCard.status === "mastered"
                            ? "border-emerald-300 text-emerald-950 hover:bg-emerald-100"
                            : "border-amber-300 text-amber-950 hover:bg-amber-100",
                        ].join(" ")}
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {showFlashcardReview
                            ? "Hide Flashcard"
                            : "Review Flashcard"}
                        </span>
                        {showFlashcardReview ? (
                          <ChevronUp
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>

                    {!gradeResult &&
                      currentCard.lastUserAnswer &&
                      currentCard.lastUserAnswer.trim().length > 0 &&
                      answerText.trim().length === 0 && (
                        <div
                          className={[
                            "mt-3 flex flex-wrap items-start justify-between gap-2 rounded-md border bg-white/80 px-3 py-2",
                            currentCard.status === "mastered"
                              ? "border-emerald-200"
                              : "border-amber-200",
                          ].join(" ")}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              Previous Answer
                            </p>
                            <p className="mt-1 max-h-20 overflow-y-auto whitespace-pre-wrap text-xs text-slate-700">
                              {currentCard.lastUserAnswer}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const prevAnswer = currentCard.lastUserAnswer ?? "";
                              setSession((prev) => {
                                const next = prev.clone();
                                next.answerText = prevAnswer;
                                return next;
                              });
                            }}
                            className="shrink-0 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                          >
                            Load Previous Answer
                          </button>
                        </div>
                      )}

                    {showFlashcardReview && (
                      <div
                        className={[
                          "mt-4 space-y-5 border-t pt-4",
                          currentCard.status === "mastered"
                            ? "border-emerald-200"
                            : "border-amber-200",
                        ].join(" ")}
                      >
                        <RichContent
                          markdown={currentCard.explanationMarkdown}
                        />
                        {(currentCard.examplesMarkdown.trim().length > 0 ||
                          currentCard.media.length > 0) && (
                          <div
                            className={[
                              "border-t pt-4",
                              currentCard.status === "mastered"
                                ? "border-emerald-200/80"
                                : "border-amber-200/80",
                            ].join(" ")}
                          >
                            <p
                              className={[
                                "mb-2 font-mono text-xs font-semibold uppercase tracking-wider",
                                currentCard.status === "mastered"
                                  ? "text-emerald-900"
                                  : "text-amber-900",
                              ].join(" ")}
                            >
                              Examples &amp; Slide Media
                            </p>
                            <RichContent
                              markdown={currentCard.examplesMarkdown}
                              media={currentCard.media}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {mode === "main" &&
                  !gradeResult &&
                  currentCard.status !== "unseen" && (
                    <CardAttemptStatusBanner
                      status={currentCard.status}
                      lastSimilarityScore={currentCard.lastSimilarityScore}
                      description={
                        currentCard.status === "wrong"
                          ? currentCard.lastUserAnswer
                            ? "Your previous answer is loaded below. Revise and resubmit, or advance to the next question."
                            : "Revise your explanation below and resubmit, or advance to the next question."
                          : "You have already mastered this flashcard. You can re-submit an answer below or advance with Next Question."
                      }
                    />
                  )}

                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Recall Prompt
                    </h3>
                    {mode === "main" && !gradeResult && !isSubmitting && (
                      <button
                        type="button"
                        onClick={() =>
                          setSession((prev) => {
                            const next = prev.clone();
                            next.step = "study";
                            return next;
                          })
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Back to Study Card</span>
                      </button>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                    <RichContent markdown={currentCard.prompt} />
                  </div>
                </div>

                {currentCard.questionType === "mcq" ? (
                  <div>
                    <p className="mb-2 block text-sm font-medium text-slate-800">
                      Your Answer
                    </p>
                    <McqOptionList
                      options={currentCard.mcqOptions}
                      multiSelect={currentCard.mcqMultiSelect}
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
                      htmlFor="flashcard-answer"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Your Explanation
                    </label>
                    <textarea
                      ref={textareaRef}
                      id="flashcard-answer"
                      rows={5}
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
                      placeholder="Write your explanation in your own words..."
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
                    onRetry={() => void handleGradeSubmit()}
                    isRetrying={isSubmitting}
                  />
                )}

                <WorkedSolutionPanel
                  isOpen={showWorkedSolution}
                  onToggle={() => setShowWorkedSolution((prev) => !prev)}
                  markdown={
                    gradeResult?.workedSolutionMarkdown ??
                    currentCard.workedSolutionMarkdown
                  }
                />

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
                            {currentCard.questionType === "mcq"
                              ? gradeResult.isCorrect
                                ? "Correct — Multiple Choice"
                                : "Incorrect — Multiple Choice"
                              : gradeResult.isCorrect
                                ? "Mastered"
                                : "Needs Retry"}
                          </p>
                          {currentCard.questionType !== "mcq" && (
                            <p
                              className={[
                                "mt-0.5 font-mono text-xs tabular-nums",
                                gradeResult.isCorrect
                                  ? "text-emerald-900"
                                  : "text-amber-900",
                              ].join(" ")}
                            >
                              Similarity: {gradeResult.score.toFixed(2)} (
                              {Math.round(gradeResult.score * 100)}%) ·
                              Threshold: {gradeResult.threshold.toFixed(2)} (
                              {Math.round(gradeResult.threshold * 100)}%)
                            </p>
                          )}
                          {!gradeResult.isCorrect && (
                            <p className="mt-1 text-xs text-amber-900">
                              Retry this question now or move on — it will stay
                              queued for remediation at the end of the chapter.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                        {!gradeResult.isCorrect && (
                          <button
                            type="button"
                            onClick={handleRetryQuestion}
                            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            <span>Retry Question</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleAdvance}
                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                        >
                          <span>Next Question</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!gradeResult && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                    <PreviousFlashcardButton
                      disabled={currentIndex === 0 || isSubmitting}
                      onClick={handlePrevious}
                    />

                    <div className="flex flex-wrap items-center gap-3">
                      {currentCard.status === "unseen" ? (
                        <SkipFlashcardButton
                          disabled={isSubmitting}
                          onClick={handleAdvance}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={handleAdvance}
                          disabled={isSubmitting}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                        >
                          <span>Next Question</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleGradeSubmit()}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                      >
                        <span>
                          {isSubmitting ? "Grading..." : "Submit Answer"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {gradeResult && (
                  <div className="flex items-center justify-start border-t border-slate-200 pt-5">
                    <PreviousFlashcardButton
                      disabled={currentIndex === 0 || isSubmitting}
                      onClick={handlePrevious}
                    />
                  </div>
                )}
              </div>
            )}
          </article>
        )}
      </main>
    </div>
  );
}
