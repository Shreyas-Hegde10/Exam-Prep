"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  RefreshCw,
} from "lucide-react";
import { RichContent } from "@/components/RichContent";

/**
 * Parses a dynamic `[n]` route param into a valid positive integer chapter number.
 */
export function parseChapterNumberParam(
  raw: string | string[] | undefined
): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
}

/**
 * Extracts a human-readable error message from a failed API response.
 */
export async function readApiErrorMessage(
  response: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    if (typeof body?.error === "string" && body.error.trim()) {
      return body.error;
    }
    if (typeof body?.message === "string" && body.message.trim()) {
      return body.message;
    }
  } catch {
    // Ignore non-JSON error responses
  }

  if (response.status === 503) {
    return "Grading service is temporarily unavailable (503). Your typed answer has been preserved.";
  }

  return `${fallbackMessage} (HTTP ${response.status})`;
}

interface GradingErrorBannerProps {
  message: string;
  onRetry: () => void;
  isRetrying: boolean;
  retryLabel?: string;
}

/**
 * High-contrast error alert shown when grading fails or times out (e.g., HTTP 503),
 * letting the user retry without losing their typed response.
 */
export function GradingErrorBanner({
  message,
  onRetry,
  isRetrying,
  retryLabel = "Retry Grading",
}: GradingErrorBannerProps) {
  return (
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
            <p className="font-semibold text-rose-950">Grading Error</p>
            <p className="mt-0.5 text-rose-900">{message}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
        >
          <RefreshCw
            className={["h-3.5 w-3.5", isRetrying ? "animate-spin" : ""].join(" ")}
            aria-hidden="true"
          />
          <span>{isRetrying ? "Retrying..." : retryLabel}</span>
        </button>
      </div>
    </div>
  );
}

interface WorkedSolutionPanelProps {
  isOpen: boolean;
  onToggle: () => void;
  markdown: string;
}

/**
 * Toggle button and collapsible card for inspecting the worked solution
 * before or after submitting an answer.
 */
export function WorkedSolutionPanel({
  isOpen,
  onToggle,
  markdown,
}: WorkedSolutionPanelProps) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
      >
        {isOpen ? (
          <EyeOff className="h-4 w-4 text-slate-600" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4 text-slate-600" aria-hidden="true" />
        )}
        <span>{isOpen ? "Hide Worked Solution" : "Reveal Worked Solution"}</span>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <section
          aria-label="Worked solution"
          className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
        >
          <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-600">
            Worked Solution
          </h3>
          <RichContent markdown={markdown} />
        </section>
      )}
    </div>
  );
}

interface WorkspaceStateCardProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryHref?: string;
  secondaryLabel?: string;
  tone?: "default" | "error";
}

/**
 * Consistent full-width state card for workspace errors, locked routes, or empty states.
 */
export function WorkspaceStateCard({
  title,
  description,
  actionLabel,
  onAction,
  secondaryHref = "/",
  secondaryLabel = "Back to Syllabus",
  tone = "default",
}: WorkspaceStateCardProps) {
  const isError = tone === "error";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <div
          role={isError ? "alert" : undefined}
          className={[
            "rounded-xl border bg-white p-6 sm:p-8",
            isError ? "border-rose-200" : "border-slate-200",
          ].join(" ")}
        >
          <h1 className="text-lg font-semibold text-slate-950 sm:text-xl">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {description}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={onAction}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{actionLabel}</span>
              </button>
            )}
            <Link
              href={secondaryHref}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
