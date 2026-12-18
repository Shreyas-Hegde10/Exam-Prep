import type {
  ChapterSummary,
  ChaptersResponse,
  CumulativeExamMode,
  CumulativeExamResponse,
  ExamCompleteResponse,
  ExamWorkspaceResponse,
  FlashcardWorkspaceResponse,
  GradeCumulativeRequest,
  GradeCumulativeResponse,
  GradeExamRequest,
  GradeExamResponse,
  GradeFlashcardRequest,
  GradeFlashcardResponse,
} from "@/lib/types";

/**
 * Typed HTTP error thrown by {@link StudyApiClient} when an API request returns
 * a non-OK response, exposing the HTTP status code so callers can handle
 * specific cases such as 403, 404, or 503 cleanly.
 */
export class ApiHttpError extends Error {
  private _status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this._status = status;
  }

  /**
   * HTTP response status code returned by the server.
   */
  public get status(): number {
    return this._status;
  }

  public set status(value: number) {
    if (!Number.isInteger(value) || value < 100 || value > 599) {
      throw new Error(`Invalid HTTP status code: ${value}`);
    }
    this._status = value;
  }
}

/**
 * Typed browser HTTP client for all `/api/*` endpoints, standardizing
 * `cache: "no-store"`, `AbortSignal` support, and human-readable error
 * extraction (including 503 grading outage messages).
 */
export class StudyApiClient {
  private _baseUrl: string;

  /**
   * Creates a new `StudyApiClient`.
   * @param baseUrl Optional API base URL (empty string for same-origin Next.js routes).
   */
  constructor(baseUrl = "") {
    this._baseUrl = "";
    this.baseUrl = baseUrl;
  }

  /**
   * Base URL prepended to every API endpoint path (without trailing slash).
   */
  public get baseUrl(): string {
    return this._baseUrl;
  }

  public set baseUrl(value: string) {
    this._baseUrl = value.trim().replace(/\/+$/, "");
  }

  /**
   * Fetches the ordered syllabus chapter summaries (`GET /api/chapters`).
   */
  public async getChapters(signal?: AbortSignal): Promise<ChapterSummary[]> {
    const data = await this.getJson<ChaptersResponse>(
      "/api/chapters",
      "Failed to load chapters",
      signal
    );
    return Array.isArray(data.chapters) ? data.chapters : [];
  }

  /**
   * Fetches the flashcard study workspace for a chapter (`GET /api/chapters/[n]/flashcards`).
   */
  public async getChapterFlashcards(
    chapterNumber: number,
    signal?: AbortSignal
  ): Promise<FlashcardWorkspaceResponse> {
    return this.getJson<FlashcardWorkspaceResponse>(
      `/api/chapters/${chapterNumber}/flashcards`,
      "Failed to load chapter flashcards",
      signal
    );
  }

  /**
   * Submits a flashcard recall answer for semantic grading (`POST /api/grade/flashcard`).
   */
  public async gradeFlashcard(
    payload: GradeFlashcardRequest
  ): Promise<GradeFlashcardResponse> {
    return this.postJson<GradeFlashcardRequest, GradeFlashcardResponse>(
      "/api/grade/flashcard",
      payload,
      "Unable to grade your answer"
    );
  }

  /**
   * Fetches the chapter sample exam workspace (`GET /api/chapters/[n]/exam`).
   */
  public async getChapterExam(
    chapterNumber: number,
    signal?: AbortSignal
  ): Promise<ExamWorkspaceResponse> {
    return this.getJson<ExamWorkspaceResponse>(
      `/api/chapters/${chapterNumber}/exam`,
      "Failed to load chapter exam",
      signal
    );
  }

  /**
   * Submits a chapter exam answer for semantic grading (`POST /api/grade/exam`).
   */
  public async gradeExamQuestion(
    payload: GradeExamRequest
  ): Promise<GradeExamResponse> {
    return this.postJson<GradeExamRequest, GradeExamResponse>(
      "/api/grade/exam",
      payload,
      "Unable to grade your exam answer"
    );
  }

  /**
   * Marks a chapter exam as complete and retrieves the score breakdown (`POST /api/chapters/[n]/exam/complete`).
   */
  public async completeChapterExam(
    chapterNumber: number
  ): Promise<ExamCompleteResponse> {
    const response = await fetch(
      this.buildUrl(`/api/chapters/${chapterNumber}/exam/complete`),
      {
        method: "POST",
        cache: "no-store",
      }
    );

    if (!response.ok) {
      this.handleUnauthorized(response.status);
      const message = await this.readApiErrorMessage(
        response,
        "Failed to complete chapter exam"
      );
      throw new ApiHttpError(message, response.status);
    }

    return (await response.json()) as ExamCompleteResponse;
  }

  /**
   * Fetches the cumulative final exam questions (`GET /api/exam/cumulative?mode=...`).
   */
  public async getCumulativeExam(
    mode: CumulativeExamMode,
    signal?: AbortSignal
  ): Promise<CumulativeExamResponse> {
    const query = encodeURIComponent(mode);
    return this.getJson<CumulativeExamResponse>(
      `/api/exam/cumulative?mode=${query}`,
      "Failed to load cumulative exam",
      signal
    );
  }

  /**
   * Submits a cumulative exam answer for semantic grading (`POST /api/grade/cumulative`).
   */
  public async gradeCumulativeQuestion(
    payload: GradeCumulativeRequest
  ): Promise<GradeCumulativeResponse> {
    return this.postJson<GradeCumulativeRequest, GradeCumulativeResponse>(
      "/api/grade/cumulative",
      payload,
      "Unable to grade your cumulative exam answer"
    );
  }

  /**
   * Extracts a human-readable error message from a failed API response,
   * parsing `{ error }` or `{ message }` JSON payloads and providing a
   * friendly fallback for HTTP 503 grading outages.
   */
  public async readApiErrorMessage(
    response: Response,
    fallbackMessage: string
  ): Promise<string> {
    try {
      const body = (await response.json()) as {
        error?: string;
        message?: string;
      };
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

  private buildUrl(path: string): string {
    return `${this._baseUrl}${path}`;
  }

  private handleUnauthorized(status: number): void {
    if (
      status === 401 &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.assign("/login");
    }
  }

  private async getJson<TResponse>(
    path: string,
    fallbackError: string,
    signal?: AbortSignal
  ): Promise<TResponse> {
    const response = await fetch(this.buildUrl(path), {
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      this.handleUnauthorized(response.status);
      const message = await this.readApiErrorMessage(response, fallbackError);
      throw new ApiHttpError(message, response.status);
    }

    return (await response.json()) as TResponse;
  }

  private async postJson<TPayload, TResponse>(
    path: string,
    payload: TPayload,
    fallbackError: string
  ): Promise<TResponse> {
    const response = await fetch(this.buildUrl(path), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      cache: "no-store",
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      this.handleUnauthorized(response.status);
      const message = await this.readApiErrorMessage(response, fallbackError);
      throw new ApiHttpError(message, response.status);
    }

    return (await response.json()) as TResponse;
  }
}
