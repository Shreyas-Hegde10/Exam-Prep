import type { CarryoverStatus } from "@/db/schema";

/**
 * Initialization parameters for constructing a `CarryoverItemModel`.
 */
export interface CarryoverItemModelInit {
  id?: number | null;
  questionId: number;
  originChapterNumber: number;
  status?: CarryoverStatus;
  updatedAt?: Date | null;
}

/**
 * Represents an entry in the spaced-repetition `carryover_queue` table,
 * tracking missed exam questions that carry forward into subsequent chapter
 * exams until answered correctly.
 */
export class CarryoverItemModel {
  private _id: number | null = null;
  private _questionId: number = 1;
  private _originChapterNumber: number = 1;
  private _status: CarryoverStatus = "active";
  private _updatedAt: Date | null = null;

  /**
   * Initializes a `CarryoverItemModel`.
   */
  constructor(params: CarryoverItemModelInit) {
    this.id = params.id ?? null;
    this.questionId = params.questionId;
    this.originChapterNumber = params.originChapterNumber;
    this.status = params.status ?? "active";
    this.updatedAt = params.updatedAt ?? null;
  }

  get id(): number | null {
    return this._id;
  }

  set id(value: number | null) {
    if (value !== null && (!Number.isInteger(value) || value <= 0)) {
      throw new Error(
        "CarryoverItemModel id must be null or a positive integer."
      );
    }
    this._id = value;
  }

  get questionId(): number {
    return this._questionId;
  }

  set questionId(value: number) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(
        "CarryoverItemModel questionId must be a positive integer."
      );
    }
    this._questionId = value;
  }

  get originChapterNumber(): number {
    return this._originChapterNumber;
  }

  set originChapterNumber(value: number) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(
        "CarryoverItemModel originChapterNumber must be an integer >= 1."
      );
    }
    this._originChapterNumber = value;
  }

  get status(): CarryoverStatus {
    return this._status;
  }

  set status(value: CarryoverStatus) {
    if (value !== "active" && value !== "retired") {
      throw new Error(`Invalid CarryoverStatus: ${String(value)}`);
    }
    this._status = value;
  }

  get updatedAt(): Date | null {
    return this._updatedAt;
  }

  set updatedAt(value: Date | null) {
    this._updatedAt = value;
  }

  /**
   * Sets the carry-over item status to `"active"`.
   */
  activate(): void {
    this._status = "active";
  }

  /**
   * Sets the carry-over item status to `"retired"` and returns `true` if the
   * item transitioned from `"active"` to `"retired"`.
   */
  retire(): boolean {
    const wasActive = this._status === "active";
    this._status = "retired";
    return wasActive;
  }

  /**
   * Returns `"Previous question from Chapter#<originChapterNumber>"`.
   */
  formatBadgeText(): string {
    return `Previous question from Chapter#${this._originChapterNumber}`;
  }
}
