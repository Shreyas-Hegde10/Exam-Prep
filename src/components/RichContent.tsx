"use client";

import React, {
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex, { type Options as RehypeKatexOptions } from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { X, ZoomIn } from "lucide-react";
import "katex/dist/katex.min.css";

export interface MediaItem {
  src: string;
  alt?: string;
  caption?: string;
}

export interface RichContentProps {
  markdown: string;
  media?: MediaItem[];
  className?: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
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

const REMARK_PLUGINS = [remarkGfm, remarkMath];
const KATEX_OPTIONS: RehypeKatexOptions = { strict: "ignore" };
const REHYPE_PLUGINS: [[typeof rehypeKatex, RehypeKatexOptions]] = [
  [rehypeKatex, KATEX_OPTIONS],
];

function extractCodeLanguage(children: ReactNode): string | null {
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
  return LANGUAGE_LABELS[raw] ?? match[1].toUpperCase();
}

function isExternalHref(href?: string): boolean {
  return typeof href === "string" && /^https?:\/\//i.test(href);
}

interface MediaLightboxProps {
  item: MediaItem;
  onClose: () => void;
}

function MediaLightbox({ item, onClose }: MediaLightboxProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const label = item.caption?.trim() || item.alt?.trim() || "Slide diagram";

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-zinc-800 px-4 py-3">
          <p className="truncate text-sm font-medium text-zinc-200">{label}</p>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close diagram preview"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-800 text-zinc-200 transition-colors hover:bg-zinc-700 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-zinc-950/60 p-3 sm:p-5">
          <div className="max-w-full rounded-lg bg-white p-2 sm:p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.src}
              alt={item.alt || item.caption || "Expanded slide diagram"}
              className="mx-auto block h-auto max-h-[76vh] w-auto max-w-full object-contain"
            />
          </div>
        </div>

        {(item.caption || item.alt) && (
          <div className="border-t border-zinc-800 px-4 py-2.5 text-xs leading-relaxed text-zinc-300">
            {item.caption || item.alt}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Renders GFM Markdown, inline/block KaTeX equations, scrollable code blocks,
 * and a responsive zoomable slide media gallery without layout overflow.
 */
export function RichContent({
  markdown,
  media,
  className,
}: RichContentProps) {
  const [lightboxItem, setLightboxItem] = useState<MediaItem | null>(null);

  const closeLightbox = useCallback(() => {
    setLightboxItem(null);
  }, []);

  const validMedia = useMemo(
    () =>
      (media ?? []).filter(
        (item): item is MediaItem =>
          Boolean(item && typeof item.src === "string" && item.src.trim())
      ),
    [media]
  );

  const components = useMemo<Components>(
    () => ({
      h1: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <h1
            className={[
              "mt-6 mb-3 first:mt-0 text-2xl font-semibold tracking-tight",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      h2: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <h2
            className={[
              "mt-5 mb-2.5 first:mt-0 text-xl font-semibold tracking-tight",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      h3: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <h3
            className={[
              "mt-4 mb-2 first:mt-0 text-lg font-semibold tracking-tight",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      h4: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <h4
            className={[
              "mt-3.5 mb-1.5 first:mt-0 text-base font-semibold",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      p: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <p
            className={["my-3 first:mt-0 last:mb-0 leading-7", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      a: ({ node, href, className: elClass, ...rest }) => {
        void node;
        const external = isExternalHref(href);
        return (
          <a
            href={href}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className={[
              "font-medium underline decoration-zinc-400 underline-offset-4 transition-colors hover:decoration-current",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      ul: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <ul
            className={[
              "my-3 first:mt-0 last:mb-0 list-disc space-y-1.5 pl-6 [&_ol]:my-1.5 [&_ul]:my-1.5",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      ol: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <ol
            className={[
              "my-3 first:mt-0 last:mb-0 list-decimal space-y-1.5 pl-6 [&_ol]:my-1.5 [&_ul]:my-1.5",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      li: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <li
            className={["pl-0.5 leading-7", elClass].filter(Boolean).join(" ")}
            {...rest}
          />
        );
      },
      blockquote: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <blockquote
            className={[
              "my-4 first:mt-0 last:mb-0 rounded-r-md border-l-2 border-zinc-400/70 bg-zinc-500/[0.04] py-2 pr-3 pl-4 opacity-90",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      hr: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <hr
            className={["my-6 border-0 border-t border-zinc-500/20", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      strong: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <strong
            className={["font-semibold", elClass].filter(Boolean).join(" ")}
            {...rest}
          />
        );
      },
      table: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <div className="my-4 w-full max-w-full overflow-x-auto rounded-lg border border-zinc-500/25">
            <table
              className={["w-full border-collapse text-left text-sm", elClass]
                .filter(Boolean)
                .join(" ")}
              {...rest}
            />
          </div>
        );
      },
      thead: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <thead
            className={[
              "border-b border-zinc-500/25 bg-zinc-500/10",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      tbody: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <tbody
            className={["divide-y divide-zinc-500/15", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      tr: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <tr
            className={["border-b border-zinc-500/15 last:border-b-0", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      th: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <th
            className={["px-3.5 py-2.5 align-top font-semibold", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      td: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <td
            className={["px-3.5 py-2.5 align-top", elClass]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      pre: ({ node, children, className: elClass, ...rest }) => {
        void node;
        const languageLabel = extractCodeLanguage(children);
        return (
          <div className="my-4 first:mt-0 last:mb-0 w-full max-w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-100">
            {languageLabel && (
              <div className="border-b border-zinc-800 bg-zinc-900/75 px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                {languageLabel}
              </div>
            )}
            <pre
              className={[
                "w-full max-w-full overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-zinc-100 [&_code]:rounded-none [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[1em] [&_code]:text-inherit [&_code]:break-normal",
                elClass,
              ]
                .filter(Boolean)
                .join(" ")}
              {...rest}
            >
              {children}
            </pre>
          </div>
        );
      },
      code: ({ node, className: elClass, ...rest }) => {
        void node;
        return (
          <code
            className={[
              "rounded border border-zinc-500/25 bg-zinc-500/10 px-1.5 py-0.5 font-mono text-[0.875em] break-words",
              elClass,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          />
        );
      },
      img: ({ node, src, alt }) => {
        void node;
        if (typeof src !== "string" || !src.trim()) {
          return null;
        }
        return (
          <button
            type="button"
            onClick={() => setLightboxItem({ src, alt })}
            aria-label={alt ? `Zoom image: ${alt}` : "Zoom image"}
            className="my-2 inline-block max-w-full cursor-zoom-in overflow-hidden rounded-lg border border-zinc-500/25 bg-white p-1.5 align-top transition-colors hover:border-zinc-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt || "Embedded diagram"}
              loading="lazy"
              decoding="async"
              className="block h-auto max-h-96 w-auto max-w-full object-contain"
            />
          </button>
        );
      },
    }),
    []
  );

  const hasMarkdown = markdown.trim().length > 0;

  return (
    <div
      className={["min-w-0 w-full max-w-full font-sans text-inherit", className]
        .filter(Boolean)
        .join(" ")}
    >
      {hasMarkdown && (
        <div className="min-w-0 max-w-full break-words text-[15px] leading-relaxed [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1">
          <ReactMarkdown
            remarkPlugins={REMARK_PLUGINS}
            rehypePlugins={REHYPE_PLUGINS}
            components={components}
          >
            {markdown}
          </ReactMarkdown>
        </div>
      )}

      {validMedia.length > 0 && (
        <div
          className={[
            hasMarkdown ? "mt-5" : "",
            "grid gap-4",
            validMedia.length === 1
              ? "grid-cols-1"
              : "grid-cols-1 sm:grid-cols-2",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {validMedia.map((item, index) => {
            const altText = item.alt || item.caption || `Slide diagram ${index + 1}`;
            return (
              <figure
                key={`${item.src}-${index}`}
                className="group flex flex-col overflow-hidden rounded-lg border border-zinc-500/25 bg-zinc-500/[0.03]"
              >
                <button
                  type="button"
                  onClick={() => setLightboxItem(item)}
                  aria-label={`Inspect ${altText}`}
                  className="relative flex w-full flex-1 cursor-zoom-in items-center justify-center bg-white p-3 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-inset"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.src}
                    alt={altText}
                    loading="lazy"
                    decoding="async"
                    className={[
                      "block h-auto w-full object-contain",
                      validMedia.length === 1 ? "max-h-[28rem]" : "max-h-64",
                    ].join(" ")}
                  />
                  <span className="pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white/95 px-2 py-1 text-[11px] font-medium text-zinc-700 shadow-xs transition-colors group-hover:border-zinc-400 group-hover:text-zinc-950">
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Zoom</span>
                  </span>
                </button>
                {item.caption && (
                  <figcaption className="border-t border-zinc-500/20 px-3.5 py-2.5 text-xs leading-snug opacity-85">
                    {item.caption}
                  </figcaption>
                )}
              </figure>
            );
          })}
        </div>
      )}

      {lightboxItem && (
        <MediaLightbox item={lightboxItem} onClose={closeLightbox} />
      )}
    </div>
  );
}

export default RichContent;
