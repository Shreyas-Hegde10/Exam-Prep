import { isValidElement, type ReactNode } from "react";

const DEFAULT_LANGUAGE_LABELS: Record<string, string> = {
  riscv: "RISC-V",
  "risc-v": "RISC-V",
  asm: "Assembly",
  assembly: "Assembly",
  s: "Assembly",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  verilog: "Verilog",
  systemverilog: "SystemVerilog",
  sv: "SystemVerilog",
  vhdl: "VHDL",
  py: "Python",
  python: "Python",
  sh: "Shell",
  bash: "Bash",
  txt: "Text",
  text: "Text",
};

/**
 * Encapsulates presentation helpers used by `RichContent` and workspace views:
 * code-block language label resolution, external link detection, route parameter
 * parsing, question heading extraction, and similarity score formatting.
 */
export class MarkdownContentHelper {
  private _languageLabels: Record<string, string>;

  /**
   * Creates a `MarkdownContentHelper` merging default RISC-V/C/Verilog/Python
   * labels with any custom overrides.
   */
  constructor(customLabels?: Record<string, string>) {
    this._languageLabels = {
      ...DEFAULT_LANGUAGE_LABELS,
      ...(customLabels ?? {}),
    };
  }

  public get languageLabels(): Record<string, string> {
    return this._languageLabels;
  }

  public set languageLabels(value: Record<string, string>) {
    this._languageLabels = { ...value };
  }

  /**
   * Inspects a React `<code className="language-...">` element and returns its
   * human-readable badge label, or `null` if no language class is present.
   */
  public extractCodeLanguage(children: ReactNode): string | null {
    if (!isValidElement<{ className?: string }>(children)) {
      return null;
    }
    const className = children.props?.className;
    if (typeof className !== "string") {
      return null;
    }
    const match = /\blanguage-([a-zA-Z0-9_+-]+)\b/.exec(className);
    if (!match) {
      return null;
    }
    const raw = match[1].toLowerCase();
    return this._languageLabels[raw] ?? match[1].toUpperCase();
  }

  /**
   * Returns `true` when `href` is an absolute `http://` or `https://` URL.
   */
  public isExternalHref(href?: string): boolean {
    return typeof href === "string" && /^https?:\/\//i.test(href);
  }

  /**
   * Formats a similarity score as `"Last similarity: 0.84 (84%)"`, or returns
   * `null` when no score is available.
   */
  public formatSimilarityLabel(score: number | null): string | null {
    if (score === null) {
      return null;
    }
    return `Last similarity: ${score.toFixed(2)} (${Math.round(score * 100)}%)`;
  }

  /**
   * Safely parses a dynamic Next.js `[n]` route param into a positive integer
   * chapter number, returning `null` if invalid.
   */
  public parseChapterNumberParam(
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
   * Extracts a clean single-line heading from the first line of a question's
   * prompt markdown (stripping bold `**` markers), falling back to `fallbackSlug`.
   */
  public extractQuestionHeading(
    promptMarkdown: string,
    fallbackSlug: string
  ): string {
    const firstLine = promptMarkdown.split("\n")[0]?.trim() ?? "";
    const cleaned = firstLine.replace(/^\*\*|\*\*$/g, "").trim();
    return cleaned || fallbackSlug;
  }
}
