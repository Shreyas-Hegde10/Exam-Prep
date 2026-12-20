"use client";

import { CheckCircle2, XCircle } from "lucide-react";

export interface McqOptionListProps {
  options: string[];
  multiSelect: boolean;
  selectedIndices: number[];
  onChange: (nextIndices: number[]) => void;
  disabled?: boolean;
  correctIndices?: number[];
}

function getOptionLabel(index: number): string {
  if (index >= 0 && index < 26) {
    return String.fromCharCode(65 + index);
  }
  return String(index + 1);
}

/**
 * Reusable accessible multiple-choice option selector used across Study,
 * Chapter Exam, and Cumulative Exam workspaces.
 */
export function McqOptionList({
  options,
  multiSelect,
  selectedIndices,
  onChange,
  disabled = false,
  correctIndices,
}: McqOptionListProps) {
  const isGraded = Array.isArray(correctIndices);
  const selectedSet = new Set(selectedIndices);
  const correctSet = new Set(correctIndices ?? []);

  const handleToggle = (index: number) => {
    if (disabled || isGraded) {
      return;
    }

    if (!multiSelect) {
      onChange([index]);
      return;
    }

    const next = new Set(selectedSet);
    if (next.has(index)) {
      next.delete(index);
    } else {
      next.add(index);
    }
    onChange(Array.from(next).sort((a, b) => a - b));
  };

  return (
    <div className="space-y-2.5">
      <p className="font-mono text-xs font-medium text-slate-500">
        {multiSelect ? "Select all that apply" : "Select one option"}
      </p>

      <div
        role={multiSelect ? "group" : "radiogroup"}
        aria-label={multiSelect ? "Multiple choice options (select all that apply)" : "Multiple choice options"}
        className="space-y-2"
      >
        {options.map((option, idx) => {
          const isSelected = selectedSet.has(idx);
          const isCorrect = correctSet.has(idx);
          const letter = getOptionLabel(idx);

          let cardClassName =
            "border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50";
          let badgeClassName =
            "border-slate-300 bg-slate-50 text-slate-700";

          if (isGraded) {
            if (isCorrect && isSelected) {
              cardClassName =
                "border-emerald-300 bg-emerald-50/80 text-emerald-950";
              badgeClassName =
                "border-emerald-400 bg-emerald-100 text-emerald-900";
            } else if (isCorrect && !isSelected) {
              cardClassName =
                "border-dashed border-emerald-300 bg-emerald-50/40 text-emerald-900";
              badgeClassName =
                "border-emerald-300 bg-emerald-50 text-emerald-800";
            } else if (!isCorrect && isSelected) {
              cardClassName =
                "border-amber-300 bg-amber-50/80 text-amber-950";
              badgeClassName =
                "border-amber-400 bg-amber-100 text-amber-900";
            } else {
              cardClassName =
                "border-slate-200 bg-slate-50/50 text-slate-500";
              badgeClassName =
                "border-slate-200 bg-slate-100 text-slate-400";
            }
          } else if (isSelected) {
            cardClassName =
              "border-slate-900 bg-slate-900/5 text-slate-950 ring-1 ring-slate-900";
            badgeClassName =
              "border-slate-900 bg-slate-900 text-white";
          }

          return (
            <button
              key={`${idx}-${option}`}
              type="button"
              role={multiSelect ? "checkbox" : "radio"}
              aria-checked={isSelected}
              aria-pressed={isSelected}
              disabled={disabled || isGraded}
              onClick={() => handleToggle(idx)}
              className={[
                "flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
                disabled || isGraded ? "cursor-default" : "cursor-pointer",
                cardClassName,
              ].join(" ")}
            >
              <span
                className={[
                  "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold",
                  badgeClassName,
                ].join(" ")}
              >
                {letter}
              </span>

              <span className="min-w-0 flex-1 leading-relaxed">{option}</span>

              {isGraded && isCorrect && isSelected && (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                  aria-label="Correctly selected"
                />
              )}

              {isGraded && isCorrect && !isSelected && (
                <span className="mt-0.5 shrink-0 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                  Correct
                </span>
              )}

              {isGraded && !isCorrect && isSelected && (
                <XCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-800"
                  aria-label="Incorrectly selected"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
