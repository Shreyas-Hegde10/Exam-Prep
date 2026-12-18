import { mediaItemSchema, type MediaItem } from "@/lib/types";

/**
 * Represents a single visual media attachment (e.g., lecture slide diagram or
 * circuit figure) associated with a microconcept or exam question. Encapsulates
 * its source path, alt text, and optional caption, and provides safe JSON
 * parsing from database `media_json` strings.
 */
export class MediaItemModel {
  private _src: string = "";
  private _alt: string = "";
  private _caption: string | undefined;

  /**
   * Initializes a validated `MediaItemModel` instance.
   */
  constructor(src: string, alt: string = "", caption?: string) {
    this.src = src;
    this.alt = alt;
    this.caption = caption;
  }

  get src(): string {
    return this._src;
  }

  set src(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error("MediaItemModel src must be a non-empty string.");
    }
    this._src = trimmed;
  }

  get alt(): string {
    return this._alt;
  }

  set alt(value: string) {
    this._alt = value ?? "";
  }

  get caption(): string | undefined {
    return this._caption;
  }

  set caption(value: string | undefined) {
    this._caption = value;
  }

  /**
   * Returns the best human-readable label for accessibility/lightbox headers
   * (prefers trimmed `caption`, falls back to trimmed `alt`, then `"Slide diagram"`).
   */
  getDisplayLabel(): string {
    const trimmedCaption = this._caption?.trim();
    if (trimmedCaption) {
      return trimmedCaption;
    }

    const trimmedAlt = this._alt.trim();
    if (trimmedAlt) {
      return trimmedAlt;
    }

    return "Slide diagram";
  }

  /**
   * Serializes the model into a plain `MediaItem` DTO for JSON API responses.
   */
  toDTO(): MediaItem {
    const dto: MediaItem = {
      src: this._src,
    };

    if (this._alt !== undefined) {
      dto.alt = this._alt;
    }

    if (this._caption !== undefined) {
      dto.caption = this._caption;
    }

    return dto;
  }

  /**
   * Safely parses a `media_json` column string and validates each entry against
   * `mediaItemSchema`, ignoring malformed entries instead of throwing.
   */
  static parseJsonList(raw: string | null | undefined): MediaItemModel[] {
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

    const items: MediaItemModel[] = [];
    for (const entry of parsed) {
      const result = mediaItemSchema.safeParse(entry);
      if (!result.success) {
        continue;
      }
      if (!result.data.src.trim()) {
        continue;
      }
      items.push(
        new MediaItemModel(
          result.data.src,
          result.data.alt ?? "",
          result.data.caption
        )
      );
    }

    return items;
  }
}
