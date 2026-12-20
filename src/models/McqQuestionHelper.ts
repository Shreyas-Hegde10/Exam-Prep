/**
 * Deterministic grading verdict for a single-select or multi-select MCQ.
 */
export interface McqGradeOutcome {
  isCorrect: boolean;
  score: number;
  threshold: number;
}

/**
 * Shared stateless utility for safely parsing MCQ JSON columns, normalizing
 * option index arrays, formatting readable attempt summaries, and grading
 * single-select or multi-select MCQ responses deterministically.
 */
export class McqQuestionHelper {
  /**
   * Safely parses a JSON-encoded string array column (e.g., `mcq_options_json`).
   * Returns `[]` on empty or malformed input instead of throwing.
   */
  public static parseStringArrayJson(
    raw: string | null | undefined
  ): string[] {
    if (!raw || !raw.trim()) {
      return [];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((entry): entry is string => typeof entry === "string");
  }

  /**
   * Safely parses a JSON-encoded array of non-negative integers (e.g.,
   * `mcq_correct_indices_json`), deduplicated and sorted ascending.
   */
  public static parseNumberArrayJson(
    raw: string | null | undefined
  ): number[] {
    if (!raw || !raw.trim()) {
      return [];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }

    return McqQuestionHelper.normalizeIndices(
      parsed.filter(
        (entry): entry is number =>
          typeof entry === "number" && Number.isInteger(entry) && entry >= 0
      )
    );
  }

  /**
   * Deduplicates and sorts an array of non-negative integer option indices in
   * ascending order.
   */
  public static normalizeIndices(indices: number[]): number[] {
    const valid = indices.filter(
      (idx) => typeof idx === "number" && Number.isInteger(idx) && idx >= 0
    );
    return Array.from(new Set(valid)).sort((a, b) => a - b);
  }

  /**
   * Grades an MCQ selection by exact normalized set equality against the
   * expected correct option indices.
   */
  public static gradeSelection(
    selectedIndices: number[],
    correctIndices: number[]
  ): McqGradeOutcome {
    const normalizedSelected = McqQuestionHelper.normalizeIndices(selectedIndices);
    const normalizedCorrect = McqQuestionHelper.normalizeIndices(correctIndices);

    const exactMatch =
      normalizedCorrect.length > 0 &&
      normalizedSelected.length === normalizedCorrect.length &&
      normalizedSelected.every((value, idx) => value === normalizedCorrect[idx]);

    return {
      isCorrect: exactMatch,
      score: exactMatch ? 1.0 : 0.0,
      threshold: 1.0,
    };
  }

  /**
   * Builds a readable summary string of the selected MCQ option texts for
   * storing in `last_user_answer` / `user_answer` attempt history columns.
   */
  public static formatSelectedAnswerSummary(
    selectedIndices: number[],
    options: string[],
    fallbackAnswer = ""
  ): string {
    const normalized = McqQuestionHelper.normalizeIndices(selectedIndices);
    const labels = normalized
      .map((idx) => options[idx])
      .filter((text): text is string => typeof text === "string" && text.length > 0);

    if (labels.length > 0) {
      return labels.join("; ");
    }

    return fallbackAnswer.trim();
  }
}
