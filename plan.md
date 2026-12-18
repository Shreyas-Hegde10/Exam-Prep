# Object-Oriented Refactoring Plan (`plan.md`)

## 1. Overview & Architectural Goals

This document outlines a full refactoring of the **COMPSCI 2GA3 Study App** into a modular, Object-Oriented Programming (OOP) architecture.

### Design Principles
- **Encapsulation**: Every class stores its state in `private` fields and exposes controlled access through explicit TypeScript `get` and `set` accessors (with runtime validation where appropriate).
- **Single Responsibility & Layering**: Clear separation between **Domain Models**, **Infrastructure**, **AI/Grading Engine**, **Repositories (Data Access)**, **Domain Services (Business Logic)**, **Seed Pipeline**, and **Client Controllers / API Client**.
- **Dependency Inversion**: Services and repositories accept their dependencies via constructor injection (with default wiring provided by a lightweight container/factory), making every class independently unit-testable.
- **Next.js & React Boundary Note**:
  - Next.js App Router requires `route.ts` files to export `GET`/`POST` functions and React components (`page.tsx`, `*Workspace.tsx`) to remain React components.
  - Under this plan, **all API routes become thin 5–10 line adapters** that delegate directly to Service classes, and **all React components become thin declarative UI shells** that delegate API calls, queue/session logic, and formatting to Client Controller / API Client classes.

### High-Level Architecture

```mermaid
flowchart TD
    UI["React UI Shells (page.tsx, *Workspace.tsx)"] --> Controllers["Client Controllers & StudyApiClient"]
    Controllers --> Routes["Thin Next.js API Routes (src/app/api/**)"]
    Routes --> Http["HttpContextHelper"]
    Routes --> Services["Domain Services (Chapter, Flashcard, ChapterExam, CumulativeExam)"]
    Services --> Grader["SemanticGrader & GeminiEmbeddingClient"]
    Services --> Repos["Repositories (Chapter, Microconcept, Exam)"]
    Repos --> DbMgr["DatabaseManager (SQLite + Drizzle)"]
    Services --> Models["Domain Models (Chapter, Microconcept, ExamQuestion, etc.)"]
    Repos --> Models
    Seed["DatabaseSeeder & SeedValidator"] --> Grader
    Seed --> DbMgr
```

### Proposed Directory Layout

```text
app/
├── src/
│   ├── models/
│   │   ├── MediaItemModel.ts
│   │   ├── ChapterModel.ts
│   │   ├── MicroconceptModel.ts
│   │   ├── ExamQuestionModel.ts
│   │   ├── ExamAttemptModel.ts
│   │   ├── CarryoverItemModel.ts
│   │   ├── GradeResultModel.ts
│   │   └── ExamScoreBreakdownModel.ts
│   ├── db/
│   │   ├── schema.ts                  (Drizzle table definitions — retained)
│   │   └── DatabaseManager.ts         (Replaces functional singleton in db/index.ts)
│   ├── lib/
│   │   ├── types.ts                   (DTO interfaces & Zod schemas — retained)
│   │   └── http/
│   │       └── HttpContextHelper.ts   (Replaces HTTP helpers in lib/grading.ts)
│   ├── services/
│   │   ├── ai/
│   │   │   ├── EmbeddingServiceError.ts
│   │   │   ├── MissingReferenceEmbeddingError.ts
│   │   │   ├── EmbeddingVector.ts
│   │   │   ├── GeminiEmbeddingClient.ts
│   │   │   └── SemanticGrader.ts
│   │   ├── ChapterService.ts
│   │   ├── FlashcardService.ts
│   │   ├── ChapterExamService.ts
│   │   ├── CumulativeExamService.ts
│   │   └── ServiceContainer.ts
│   ├── repositories/
│   │   ├── ChapterRepository.ts
│   │   ├── MicroconceptRepository.ts
│   │   └── ExamRepository.ts
│   └── client/
│       ├── StudyApiClient.ts
│       ├── StudySessionController.ts
│       ├── ExamSessionController.ts
│       ├── CumulativeExamController.ts
│       └── MarkdownContentHelper.ts
└── scripts/
    └── seed/
        ├── SeedValidator.ts
        └── DatabaseSeeder.ts
```

---

## 2. Layer 1 — Domain Models (`src/models/`)

Domain models represent core entities and value objects with encapsulated private fields, getters, setters, domain behavior, and DTO serialization.

---

### 2.1 `MediaItemModel`
- **File**: `src/models/MediaItemModel.ts`
- **Docstring**:
  > Represents a single visual media attachment (e.g., lecture slide diagram or circuit figure) associated with a microconcept or exam question. Encapsulates its source path, alt text, and optional caption, and provides safe JSON parsing from database strings.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_src` | `string` | `get src(): string` | `set src(value: string)` | Trims value; throws `Error` if empty. |
| `_alt` | `string` | `get alt(): string` | `set alt(value: string)` | Defaults to `""` when undefined. |
| `_caption` | `string \| undefined` | `get caption(): string \| undefined` | `set caption(value: string \| undefined)` | Optional descriptive caption. |

#### Methods
- **`constructor(src: string, alt?: string, caption?: string)`**
  - **Functionality**: Initializes a validated `MediaItemModel` instance.
  - **Parameters**: `src: string`, `alt?: string` (default `""`), `caption?: string`.
  - **Output**: `MediaItemModel`.
- **`getDisplayLabel(): string`**
  - **Functionality**: Returns the best human-readable label for accessibility/lightbox headers (prefers trimmed `caption`, falls back to trimmed `alt`, then `"Slide diagram"`).
  - **Parameters**: None.
  - **Output**: `string`.
- **`toDTO(): MediaItem`**
  - **Functionality**: Serializes the model into a plain `MediaItem` DTO for JSON API responses.
  - **Parameters**: None.
  - **Output**: `MediaItem`.
- **`static parseJsonList(raw: string | null | undefined): MediaItemModel[]`**
  - **Functionality**: Safely parses a SQLite `media_json` column string and validates each entry against `mediaItemSchema`, ignoring malformed entries instead of throwing.
  - **Parameters**: `raw: string | null | undefined`.
  - **Output**: `MediaItemModel[]`.

---

### 2.2 `ChapterModel`
- **File**: `src/models/ChapterModel.ts`
- **Docstring**:
  > Represents a course chapter in the COMPSCI 2GA3 syllabus along with its progression flags (unlock status, flashcard mastery, exam completion) and optional aggregate dashboard statistics.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_id` | `number` | `get id(): number` | `set id(value: number)` | Positive integer DB primary key. |
| `_chapterNumber` | `number` | `get chapterNumber(): number` | `set chapterNumber(value: number)` | Positive integer (`>= 1`). |
| `_title` | `string` | `get title(): string` | `set title(value: string)` | Non-empty chapter title. |
| `_isUnlocked` | `boolean` | `get isUnlocked(): boolean` | `set isUnlocked(value: boolean)` | Whether the chapter is accessible. |
| `_flashcardsMastered` | `boolean` | `get flashcardsMastered(): boolean` | `set flashcardsMastered(value: boolean)` | Whether all flashcards in this chapter are mastered. |
| `_examCompleted` | `boolean` | `get examCompleted(): boolean` | `set examCompleted(value: boolean)` | Whether the chapter sample exam has been completed. |
| `_totalFlashcards` | `number` | `get totalFlashcards(): number` | `set totalFlashcards(value: number)` | Non-negative integer (default `0`). |
| `_masteredFlashcards` | `number` | `get masteredFlashcards(): number` | `set masteredFlashcards(value: number)` | Non-negative integer (default `0`). |
| `_totalExamQuestions` | `number` | `get totalExamQuestions(): number` | `set totalExamQuestions(value: number)` | Non-negative integer (default `0`). |
| `_examScorePercent` | `number \| null` | `get examScorePercent(): number \| null` | `set examScorePercent(value: number \| null)` | Percentage `0–100` or `null` if not completed. |

#### Methods
- **`constructor(params: ChapterModelInit)`**
  - **Functionality**: Constructs a `ChapterModel` from structured chapter data, normalizing SQLite `0`/`1` flags if needed.
  - **Parameters**: `params: ChapterModelInit` (`id`, `chapterNumber`, `title`, `isUnlocked`, `flashcardsMastered`, `examCompleted`, optional stats).
  - **Output**: `ChapterModel`.
- **`canStartExam(): boolean`**
  - **Functionality**: Returns `true` if the chapter is unlocked and either flashcards are mastered or the exam was already completed.
  - **Parameters**: None.
  - **Output**: `boolean`.
- **`getExamStatusDisplay(): { label: string; toneClass: string }`**
  - **Functionality**: Computes the syllabus badge label (`"Completed - XX%"`, `"Ready"`, or `"Locked"`) and Tailwind tone classes.
  - **Parameters**: None.
  - **Output**: `{ label: string; toneClass: string }`.
- **`toMetaDTO(): ChapterMeta`**
  - **Functionality**: Serializes core chapter metadata for workspace API responses.
  - **Parameters**: None.
  - **Output**: `ChapterMeta`.
- **`toSummaryDTO(): ChapterSummary`**
  - **Functionality**: Serializes full chapter metadata + flashcard/exam statistics for `GET /api/chapters`.
  - **Parameters**: None.
  - **Output**: `ChapterSummary`.
- **`static fromRow(row: Chapter): ChapterModel`**
  - **Functionality**: Maps a Drizzle `chapters` table row (`0`/`1` integers) into a `ChapterModel`.
  - **Parameters**: `row: Chapter`.
  - **Output**: `ChapterModel`.

---

### 2.3 `MicroconceptModel`
- **File**: `src/models/MicroconceptModel.ts`
- **Docstring**:
  > Represents an individual flashcard/microconcept belonging to a chapter, combining instructional content (explanation, examples, media), recall prompt, reference embedding, worked solution, and learner progress state.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_id` | `number` | `get id(): number` | `set id(value: number)` | Positive integer DB ID. |
| `_chapterId` | `number` | `get chapterId(): number` | `set chapterId(value: number)` | Foreign key to `chapters.id`. |
| `_conceptTitle` | `string` | `get conceptTitle(): string` | `set conceptTitle(value: string)` | Parent concept group heading. |
| `_slideRange` | `string \| null` | `get slideRange(): string \| null` | `set slideRange(value: string \| null)` | Optional lecture slide reference. |
| `_orderIndex` | `number` | `get orderIndex(): number` | `set orderIndex(value: number)` | Zero-based ordering within chapter. |
| `_slug` | `string` | `get slug(): string` | `set slug(value: string)` | Unique identifier slug. |
| `_title` | `string` | `get title(): string` | `set title(value: string)` | Microconcept title. |
| `_explanationMarkdown` | `string` | `get explanationMarkdown(): string` | `set explanationMarkdown(value: string)` | Markdown/KaTeX explanation body. |
| `_examplesMarkdown` | `string` | `get examplesMarkdown(): string` | `set examplesMarkdown(value: string)` | Markdown/KaTeX worked examples. |
| `_media` | `MediaItemModel[]` | `get media(): MediaItemModel[]` | `set media(value: MediaItemModel[])` | Attached slide diagrams. |
| `_prompt` | `string` | `get prompt(): string` | `set prompt(value: string)` | Active-recall question prompt. |
| `_acceptedAnswer` | `string` | `get acceptedAnswer(): string` | `set acceptedAnswer(value: string)` | Canonical reference answer (server-only). |
| `_acceptedEmbedding` | `Buffer \| null` | `get acceptedEmbedding(): Buffer \| null` | `set acceptedEmbedding(value: Buffer \| null)` | Precomputed Float32 embedding BLOB. |
| `_workedSolutionMarkdown` | `string` | `get workedSolutionMarkdown(): string` | `set workedSolutionMarkdown(value: string)` | Detailed solution shown after attempt/reveal. |
| `_status` | `FlashcardStatus` | `get status(): FlashcardStatus` | `set status(value: FlashcardStatus)` | `"unseen" \| "wrong" \| "mastered"`. |
| `_attemptsCount` | `number` | `get attemptsCount(): number` | `set attemptsCount(value: number)` | Non-negative integer attempt counter. |
| `_lastUserAnswer` | `string \| null` | `get lastUserAnswer(): string \| null` | `set lastUserAnswer(value: string \| null)` | Most recent user response. |
| `_lastSimilarityScore` | `number \| null` | `get lastSimilarityScore(): number \| null` | `set lastSimilarityScore(value: number \| null)` | Most recent cosine similarity score. |

#### Methods
- **`constructor(params: MicroconceptModelInit)`**
  - **Functionality**: Initializes all microconcept content and progress fields.
  - **Parameters**: `params: MicroconceptModelInit`.
  - **Output**: `MicroconceptModel`.
- **`recordAttempt(userAnswer: string, score: number, isCorrect: boolean): FlashcardStatus`**
  - **Functionality**: Increments `attemptsCount`, stores `lastUserAnswer` and `lastSimilarityScore`, updates `status` to `"mastered"` or `"wrong"`, and returns the new status.
  - **Parameters**: `userAnswer: string`, `score: number`, `isCorrect: boolean`.
  - **Output**: `FlashcardStatus`.
- **`isMastered(): boolean`**
  - **Functionality**: Returns `true` if `_status === "mastered"`.
  - **Parameters**: None.
  - **Output**: `boolean`.
- **`toFlashcardItemDTO(): FlashcardItem`**
  - **Functionality**: Serializes public-safe fields (omitting `acceptedAnswer` and `acceptedEmbedding`) into a `FlashcardItem` DTO.
  - **Parameters**: None.
  - **Output**: `FlashcardItem`.

---

### 2.4 `ExamQuestionModel`
- **File**: `src/models/ExamQuestionModel.ts`
- **Docstring**:
  > Represents a sample exam question, supporting both chapter-level exam delivery (with carry-over badge metadata) and cumulative final exam delivery (with chapter title and 90-minute topic section classification).

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_id` | `number` | `get id(): number` | `set id(value: number)` | Positive integer DB ID. |
| `_chapterId` | `number` | `get chapterId(): number` | `set chapterId(value: number)` | Foreign key to `chapters.id`. |
| `_orderIndex` | `number` | `get orderIndex(): number` | `set orderIndex(value: number)` | Ordering within chapter exam. |
| `_slug` | `string` | `get slug(): string` | `set slug(value: string)` | Unique question slug. |
| `_promptMarkdown` | `string` | `get promptMarkdown(): string` | `set promptMarkdown(value: string)` | Question prompt in Markdown/KaTeX. |
| `_media` | `MediaItemModel[]` | `get media(): MediaItemModel[]` | `set media(value: MediaItemModel[])` | Attached figures/diagrams. |
| `_acceptedAnswer` | `string` | `get acceptedAnswer(): string` | `set acceptedAnswer(value: string)` | Canonical reference answer (server-only). |
| `_acceptedEmbedding` | `Buffer \| null` | `get acceptedEmbedding(): Buffer \| null` | `set acceptedEmbedding(value: Buffer \| null)` | Precomputed embedding BLOB. |
| `_workedSolutionMarkdown` | `string` | `get workedSolutionMarkdown(): string` | `set workedSolutionMarkdown(value: string)` | Step-by-step worked solution. |
| `_originChapterNumber` | `number` | `get originChapterNumber(): number` | `set originChapterNumber(value: number)` | Chapter number where the question originates. |
| `_isCarryover` | `boolean` | `get isCarryover(): boolean` | `set isCarryover(value: boolean)` | `true` when injected from a previous chapter's carry-over queue. |
| `_chapterTitle` | `string` | `get chapterTitle(): string` | `set chapterTitle(value: string)` | Chapter title (used in cumulative mode). |
| `_topicSection` | `string` | `get topicSection(): string` | `set topicSection(value: string)` | Topic weight section label (e.g., `"CPU (20 min)"`). |

#### Methods
- **`constructor(params: ExamQuestionModelInit)`**
  - **Functionality**: Initializes an `ExamQuestionModel`.
  - **Parameters**: `params: ExamQuestionModelInit`.
  - **Output**: `ExamQuestionModel`.
- **`getCarryoverBadgeText(): string | null`**
  - **Functionality**: Returns `"Previous question from Chapter#<originChapterNumber>"` when `_isCarryover` is `true`, otherwise `null`.
  - **Parameters**: None.
  - **Output**: `string | null`.
- **`extractHeading(): string`**
  - **Functionality**: Extracts a clean single-line heading from the first line of `_promptMarkdown` (stripping bold `**` markers), falling back to `_slug`.
  - **Parameters**: None.
  - **Output**: `string`.
- **`toExamQuestionDTO(): ExamQuestionItem`**
  - **Functionality**: Serializes into a chapter exam DTO (excluding reference answer/embedding).
  - **Parameters**: None.
  - **Output**: `ExamQuestionItem`.
- **`toCumulativeExamQuestionDTO(): CumulativeExamQuestionItem`**
  - **Functionality**: Serializes into a cumulative final exam DTO.
  - **Parameters**: None.
  - **Output**: `CumulativeExamQuestionItem`.

---

### 2.5 `ExamAttemptModel`
- **File**: `src/models/ExamAttemptModel.ts`
- **Docstring**:
  > Represents a single graded submission for an exam question (chapter exam or cumulative exam sentinel `0`).

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_id` | `number \| null` | `get id(): number \| null` | `set id(value: number \| null)` | DB primary key (`null` before insert). |
| `_examChapterNumber` | `number` | `get examChapterNumber(): number` | `set examChapterNumber(value: number)` | Chapter number (`0` for cumulative exam). |
| `_questionId` | `number` | `get questionId(): number` | `set questionId(value: number)` | Referenced `exam_questions.id`. |
| `_userAnswer` | `string` | `get userAnswer(): string` | `set userAnswer(value: string)` | Raw text submitted by the user. |
| `_similarityScore` | `number` | `get similarityScore(): number` | `set similarityScore(value: number)` | Cosine similarity in `[-1, 1]`. |
| `_isCorrect` | `boolean` | `get isCorrect(): boolean` | `set isCorrect(value: boolean)` | Whether `similarityScore >= threshold`. |
| `_originChapterNumber` | `number` | `get originChapterNumber(): number` | `set originChapterNumber(value: number)` | Origin chapter of the question (for breakdown splitting). |
| `_createdAt` | `string \| null` | `get createdAt(): string \| null` | `set createdAt(value: string \| null)` | SQLite timestamp string. |

#### Methods
- **`constructor(params: ExamAttemptModelInit)`**
  - **Functionality**: Initializes an `ExamAttemptModel`.
  - **Parameters**: `params: ExamAttemptModelInit`.
  - **Output**: `ExamAttemptModel`.
- **`isCarryoverAttempt(): boolean`**
  - **Functionality**: Returns `true` when `_originChapterNumber < _examChapterNumber`.
  - **Parameters**: None.
  - **Output**: `boolean`.

---

### 2.6 `CarryoverItemModel`
- **File**: `src/models/CarryoverItemModel.ts`
- **Docstring**:
  > Represents an entry in the spaced-repetition `carryover_queue` table, tracking missed exam questions that carry forward into subsequent chapter exams until answered correctly.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_id` | `number \| null` | `get id(): number \| null` | `set id(value: number \| null)` | DB primary key. |
| `_questionId` | `number` | `get questionId(): number` | `set questionId(value: number)` | Unique FK to `exam_questions.id`. |
| `_originChapterNumber` | `number` | `get originChapterNumber(): number` | `set originChapterNumber(value: number)` | Chapter number where question originated. |
| `_status` | `CarryoverStatus` | `get status(): CarryoverStatus` | `set status(value: CarryoverStatus)` | `"active" \| "retired"`. |
| `_updatedAt` | `string \| null` | `get updatedAt(): string \| null` | `set updatedAt(value: string \| null)` | Last updated timestamp. |

#### Methods
- **`constructor(params: CarryoverItemModelInit)`**
  - **Functionality**: Initializes a `CarryoverItemModel`.
  - **Parameters**: `params: CarryoverItemModelInit`.
  - **Output**: `CarryoverItemModel`.
- **`activate(): void`**
  - **Functionality**: Sets `_status` to `"active"`.
  - **Parameters**: None.
  - **Output**: `void`.
- **`retire(): boolean`**
  - **Functionality**: Sets `_status` to `"retired"` and returns `true` if the item transitioned from `"active"` to `"retired"`.
  - **Parameters**: None.
  - **Output**: `boolean`.
- **`formatBadgeText(): string`**
  - **Functionality**: Returns `"Previous question from Chapter#<originChapterNumber>"`.
  - **Parameters**: None.
  - **Output**: `string`.

---

### 2.7 `GradeResultModel`
- **File**: `src/models/GradeResultModel.ts`
- **Docstring**:
  > Immutable-style value object encapsulating the semantic grading verdict for a single user submission.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_isCorrect` | `boolean` | `get isCorrect(): boolean` | `set isCorrect(value: boolean)` | Pass/fail verdict. |
| `_score` | `number` | `get score(): number` | `set score(value: number)` | Similarity score in `[-1, 1]`. |
| `_threshold` | `number` | `get threshold(): number` | `set threshold(value: number)` | Applied similarity threshold. |
| `_workedSolutionMarkdown` | `string` | `get workedSolutionMarkdown(): string` | `set workedSolutionMarkdown(value: string)` | Reference worked solution markdown. |

#### Methods
- **`constructor(isCorrect: boolean, score: number, threshold: number, workedSolutionMarkdown: string)`**
  - **Functionality**: Initializes a `GradeResultModel`.
  - **Parameters**: `isCorrect: boolean`, `score: number`, `threshold: number`, `workedSolutionMarkdown: string`.
  - **Output**: `GradeResultModel`.
- **`toCumulativeResponseDTO(): GradeCumulativeResponse`**
  - **Functionality**: Serializes directly to `GradeCumulativeResponse`.
  - **Parameters**: None.
  - **Output**: `GradeCumulativeResponse`.

---

### 2.8 `ExamScoreBreakdownModel`
- **File**: `src/models/ExamScoreBreakdownModel.ts`
- **Docstring**:
  > Value object that calculates and stores exam accuracy statistics (`total`, `correct`, `incorrect`, `scorePercent`) from a collection of `ExamAttemptModel` records.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_total` | `number` | `get total(): number` | `set total(value: number)` | Non-negative integer. |
| `_correct` | `number` | `get correct(): number` | `set correct(value: number)` | Non-negative integer. |
| `_incorrect` | `number` | `get incorrect(): number` | `set incorrect(value: number)` | Non-negative integer. |
| `_scorePercent` | `number` | `get scorePercent(): number` | `set scorePercent(value: number)` | Rounded integer `0–100`. |

#### Methods
- **`constructor(total: number, correct: number, incorrect: number, scorePercent: number)`**
  - **Functionality**: Initializes breakdown counters.
  - **Parameters**: `total: number`, `correct: number`, `incorrect: number`, `scorePercent: number`.
  - **Output**: `ExamScoreBreakdownModel`.
- **`static fromAttempts(attempts: ExamAttemptModel[]): ExamScoreBreakdownModel`**
  - **Functionality**: Computes `total`, `correct`, `incorrect`, and rounded `scorePercent` from deduplicated exam attempts.
  - **Parameters**: `attempts: ExamAttemptModel[]`.
  - **Output**: `ExamScoreBreakdownModel`.
- **`toDTO(): ExamScoreBreakdown`**
  - **Functionality**: Serializes to `ExamScoreBreakdown`.
  - **Parameters**: None.
  - **Output**: `ExamScoreBreakdown`.

---

## 3. Layer 2 — Infrastructure & HTTP Utilities (`src/db/`, `src/lib/http/`)

### 3.1 `DatabaseManager`
- **File**: `src/db/DatabaseManager.ts`
- **Docstring**:
  > Manages the SQLite (`better-sqlite3`) connection lifecycle, WAL/PRAGMA configuration, automatic DDL schema initialization, Drizzle ORM client binding, and transactional execution. Replaces the module-level singleton functions in `src/db/index.ts`.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_dbPath` | `string` | `get dbPath(): string` | `set dbPath(value: string)` | Setting a new path closes any stale connection and reconnects lazily. |
| `_sqlite` | `Database.Database \| null` | `get sqlite(): Database.Database` | *(read-only managed)* | Auto-connects if closed/null. |
| `_db` | `DbClient \| null` | `get db(): DbClient` | *(read-only managed)* | Drizzle client bound to `_sqlite`. |

#### Methods
- **`constructor(dbPath?: string)`**
  - **Functionality**: Resolves `dbPath` from parameter or `SQLITE_DB_PATH` env var (default `./data/study.db`).
  - **Parameters**: `dbPath?: string`.
  - **Output**: `DatabaseManager`.
- **`static getInstance(): DatabaseManager`**
  - **Functionality**: Returns the process-wide `globalThis`-cached `DatabaseManager` singleton (safe across Next.js HMR reloads).
  - **Parameters**: None.
  - **Output**: `DatabaseManager`.
- **`connect(): void`**
  - **Functionality**: Ensures parent directory exists (unless `:memory:`), opens SQLite, configures `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, executes `SCHEMA_DDL`, and initializes Drizzle.
  - **Parameters**: None.
  - **Output**: `void`.
- **`runInTransaction<T>(fn: (tx: DbClient) => T): T`**
  - **Functionality**: Executes a synchronous Drizzle transaction against the active SQLite connection.
  - **Parameters**: `fn: (tx: DbClient) => T`.
  - **Output**: `T`.
- **`close(): void`**
  - **Functionality**: Cleanly closes the SQLite handle if open.
  - **Parameters**: None.
  - **Output**: `void`.
- **`isInMemory(): boolean`**
  - **Functionality**: Returns `true` if `_dbPath` is `":memory:"` or starts with `"file::memory:"`.
  - **Parameters**: None.
  - **Output**: `boolean`.

---

### 3.2 `HttpContextHelper`
- **File**: `src/lib/http/HttpContextHelper.ts`
- **Docstring**:
  > Encapsulates Next.js Route Handler HTTP utilities: dynamic rendering opt-in, route parameter parsing, Zod JSON payload validation, `no-store` JSON responses, and structured error-to-HTTP mapping.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_defaultCacheControl` | `string` | `get defaultCacheControl(): string` | `set defaultCacheControl(value: string)` | Defaults to `"no-store"`. |

#### Methods
- **`constructor(defaultCacheControl = "no-store")`**
  - **Functionality**: Initializes the helper with default cache headers.
  - **Parameters**: `defaultCacheControl?: string`.
  - **Output**: `HttpContextHelper`.
- **`ensureDynamicRequest(): Promise<void>`**
  - **Functionality**: Calls Next.js `connection()` so synchronous SQLite reads are never statically prerendered, safely ignoring out-of-request-scope errors in unit tests.
  - **Parameters**: None.
  - **Output**: `Promise<void>`.
- **`parseChapterNumber(raw: string): number | null`**
  - **Functionality**: Validates and parses a positive safe integer chapter number from a dynamic route segment.
  - **Parameters**: `raw: string`.
  - **Output**: `number | null`.
- **`parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<{ success: true; data: T } | { success: false; response: NextResponse }>`**
  - **Functionality**: Reads request JSON and validates it against a Zod schema, returning a formatted `400` `NextResponse` on failure.
  - **Parameters**: `request: Request`, `schema: z.ZodType<T>`.
  - **Output**: Discriminated union with parsed data or error `NextResponse`.
- **`jsonOk<T>(data: T, status?: number): NextResponse<T>`**
  - **Functionality**: Returns a JSON `NextResponse` with `_defaultCacheControl` header.
  - **Parameters**: `data: T`, `status?: number` (default `200`).
  - **Output**: `NextResponse<T>`.
- **`jsonError(message: string, status: number, details?: unknown): NextResponse`**
  - **Functionality**: Returns a structured `{ error, details? }` JSON `NextResponse` with `_defaultCacheControl`.
  - **Parameters**: `message: string`, `status: number`, `details?: unknown`.
  - **Output**: `NextResponse`.
- **`handleGradingError(error: unknown, context: string): NextResponse`**
  - **Functionality**: Logs the error with low-cardinality context and maps `EmbeddingServiceError` → `503`, `MissingReferenceEmbeddingError` → `500`, and unknown errors → `500`.
  - **Parameters**: `error: unknown`, `context: string`.
  - **Output**: `NextResponse`.

---

## 4. Layer 3 — AI & Grading Engine (`src/services/ai/`)

### 4.1 `EmbeddingServiceError` & `MissingReferenceEmbeddingError`
- **Files**: `src/services/ai/EmbeddingServiceError.ts`, `src/services/ai/MissingReferenceEmbeddingError.ts`
- **Docstring**:
  > Typed domain error classes for Gemini embedding transport failures (`MISSING_API_KEY`, `TIMEOUT`, `API_ERROR`, `INVALID_RESPONSE`) and missing precomputed reference embeddings in SQLite.
- **Attributes**: Private `_code: EmbeddingErrorCode`, `_cause?: unknown` with public `get code()`, `get cause()`.

---

### 4.2 `EmbeddingVector`
- **File**: `src/services/ai/EmbeddingVector.ts`
- **Docstring**:
  > Value object wrapping a `Float32Array` embedding vector. Encapsulates binary SQLite BLOB serialization/deserialization (handling 4-byte alignment) and cosine similarity computation.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_values` | `Float32Array` | `get values(): Float32Array` | `set values(value: Float32Array)` | Validates non-empty `Float32Array`. |
| *(derived)* | `number` | `get dimensions(): number` | *(read-only)* | Returns `_values.length`. |

#### Methods
- **`constructor(values: Float32Array | number[])`**
  - **Functionality**: Stores values as a `Float32Array`.
  - **Parameters**: `values: Float32Array | number[]`.
  - **Output**: `EmbeddingVector`.
- **`toBuffer(): Buffer`**
  - **Functionality**: Serializes `_values` into a Node.js `Buffer` for SQLite BLOB persistence.
  - **Parameters**: None.
  - **Output**: `Buffer`.
- **`cosineSimilarity(other: EmbeddingVector): number`**
  - **Functionality**: Computes cosine similarity clamped to `[-1, 1]`. Throws `Error` on dimension mismatch; returns `0` if either vector has zero norm.
  - **Parameters**: `other: EmbeddingVector`.
  - **Output**: `number`.
- **`static fromBuffer(buf: Buffer | Uint8Array): EmbeddingVector`**
  - **Functionality**: Deserializes a SQLite BLOB into an `EmbeddingVector`, copying to an aligned buffer if `byteOffset % 4 !== 0`.
  - **Parameters**: `buf: Buffer | Uint8Array`.
  - **Output**: `EmbeddingVector`.

---

### 4.3 `GeminiEmbeddingClient`
- **File**: `src/services/ai/GeminiEmbeddingClient.ts`
- **Docstring**:
  > Encapsulates communication with the Google Gemini Embedding API (`@google/genai`), including client caching, configurable model/timeout settings, `AbortController` timeout enforcement, and optional retry with exponential backoff for batch seeding.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_apiKey` | `string \| null` | `get apiKey(): string \| null` | `set apiKey(value: string \| null)` | Invalidates cached SDK client when changed. |
| `_model` | `string` | `get model(): string` | `set model(value: string)` | Defaults to `GEMINI_EMBEDDING_MODEL` or `"gemini-embedding-001"`. |
| `_timeoutMs` | `number` | `get timeoutMs(): number` | `set timeoutMs(value: number)` | Positive finite integer (default `15000`). |
| `_client` | `GoogleGenAI \| null` | *(private)* | *(private)* | Lazily created when `_apiKey` is resolved. |

#### Methods
- **`constructor(options?: { apiKey?: string; model?: string; timeoutMs?: number })`**
  - **Functionality**: Configures API key, model, and timeout (falling back to environment variables and defaults).
  - **Parameters**: Optional config object.
  - **Output**: `GeminiEmbeddingClient`.
- **`embed(text: string): Promise<EmbeddingVector>`**
  - **Functionality**: Sends a single `embedContent` request with abort timeout and returns an `EmbeddingVector`. Throws `EmbeddingServiceError` on missing key, timeout, invalid response, or API failure.
  - **Parameters**: `text: string`.
  - **Output**: `Promise<EmbeddingVector>`.
- **`embedWithRetry(text: string, maxRetries?: number): Promise<EmbeddingVector>`**
  - **Functionality**: Retries transient errors (`429`, `5xx`, timeouts) with exponential backoff (used by `DatabaseSeeder`).
  - **Parameters**: `text: string`, `maxRetries?: number` (default `3`).
  - **Output**: `Promise<EmbeddingVector>`.

---

### 4.4 `SemanticGrader`
- **File**: `src/services/ai/SemanticGrader.ts`
- **Docstring**:
  > Grades free-response student answers against precomputed reference embeddings using cosine similarity and configurable pass thresholds for flashcards and exams.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_embeddingClient` | `GeminiEmbeddingClient` | `get embeddingClient(): GeminiEmbeddingClient` | `set embeddingClient(client: GeminiEmbeddingClient)` | Injected embedding provider. |
| `_flashcardThreshold` | `number` | `get flashcardThreshold(): number` | `set flashcardThreshold(value: number)` | Must be in `[-1, 1]` (default `0.78`). |
| `_examThreshold` | `number` | `get examThreshold(): number` | `set examThreshold(value: number)` | Must be in `[-1, 1]` (default `0.75`). |

#### Methods
- **`constructor(embeddingClient: GeminiEmbeddingClient, flashcardThreshold?: number, examThreshold?: number)`**
  - **Functionality**: Initializes the grader with its embedding client and env-backed thresholds.
  - **Parameters**: `embeddingClient: GeminiEmbeddingClient`, `flashcardThreshold?: number`, `examThreshold?: number`.
  - **Output**: `SemanticGrader`.
- **`isBlankAnswer(answer: string): boolean`**
  - **Functionality**: Returns `true` if `answer.trim().length === 0`.
  - **Parameters**: `answer: string`.
  - **Output**: `boolean`.
- **`gradeAgainstEmbedding(userAnswer: string, acceptedEmbedding: Buffer | Uint8Array | null, threshold: number, workedSolutionMarkdown: string): Promise<GradeResultModel>`**
  - **Functionality**: Short-circuits blank answers (`score = 0, isCorrect = false`) without calling Gemini; throws `MissingReferenceEmbeddingError` if the BLOB is missing; otherwise embeds `userAnswer`, computes cosine similarity, and returns a `GradeResultModel`.
  - **Parameters**: `userAnswer: string`, `acceptedEmbedding: Buffer | Uint8Array | null`, `threshold: number`, `workedSolutionMarkdown: string`.
  - **Output**: `Promise<GradeResultModel>`.
- **`gradeFlashcard(userAnswer: string, acceptedEmbedding: Buffer | Uint8Array | null, workedSolutionMarkdown: string): Promise<GradeResultModel>`**
  - **Functionality**: Convenience wrapper calling `gradeAgainstEmbedding` with `_flashcardThreshold`.
  - **Parameters**: `userAnswer: string`, `acceptedEmbedding: Buffer | Uint8Array | null`, `workedSolutionMarkdown: string`.
  - **Output**: `Promise<GradeResultModel>`.
- **`gradeExam(userAnswer: string, acceptedEmbedding: Buffer | Uint8Array | null, workedSolutionMarkdown: string): Promise<GradeResultModel>`**
  - **Functionality**: Convenience wrapper calling `gradeAgainstEmbedding` with `_examThreshold`.
  - **Parameters**: `userAnswer: string`, `acceptedEmbedding: Buffer | Uint8Array | null`, `workedSolutionMarkdown: string`.
  - **Output**: `Promise<GradeResultModel>`.

---

## 5. Layer 4 — Repositories (`src/repositories/`)

Repositories isolate all Drizzle/SQLite queries from business logic and return Domain Models.

---

### 5.1 `ChapterRepository`
- **File**: `src/repositories/ChapterRepository.ts`
- **Docstring**:
  > Data access repository for the `chapters` table. Provides ordered listing, lookup by chapter number, and progression flag mutations.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager(): DatabaseManager` | `set dbManager(value: DatabaseManager)` | Injected database manager. |

#### Methods
- **`constructor(dbManager: DatabaseManager)`** — Injects `DatabaseManager`.
- **`findAllOrdered(tx?: DbClient): ChapterModel[]`**
  - **Functionality**: Fetches all chapters sorted ascending by `chapter_number`.
  - **Parameters**: Optional transaction client `tx?: DbClient`.
  - **Output**: `ChapterModel[]`.
- **`findByChapterNumber(chapterNumber: number, tx?: DbClient): ChapterModel | null`**
  - **Functionality**: Finds a single chapter by its `chapterNumber`.
  - **Parameters**: `chapterNumber: number`, `tx?: DbClient`.
  - **Output**: `ChapterModel | null`.
- **`markFlashcardsMastered(chapterId: number, tx?: DbClient): void`**
  - **Functionality**: Sets `flashcards_mastered = 1` for the given chapter.
  - **Parameters**: `chapterId: number`, `tx?: DbClient`.
  - **Output**: `void`.
- **`markExamCompleted(chapterId: number, tx?: DbClient): void`**
  - **Functionality**: Sets `exam_completed = 1` for the given chapter.
  - **Parameters**: `chapterId: number`, `tx?: DbClient`.
  - **Output**: `void`.
- **`unlockChapter(chapterId: number, tx?: DbClient): void`**
  - **Functionality**: Sets `is_unlocked = 1` for the given chapter.
  - **Parameters**: `chapterId: number`, `tx?: DbClient`.
  - **Output**: `void`.

---

### 5.2 `MicroconceptRepository`
- **File**: `src/repositories/MicroconceptRepository.ts`
- **Docstring**:
  > Data access repository for `microconcepts` and `flashcard_progress`. Handles chapter card hydration, aggregate mastery counts, and transactional progress upserts.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager(): DatabaseManager` | `set dbManager(value: DatabaseManager)` | Injected database manager. |

#### Methods
- **`constructor(dbManager: DatabaseManager)`** — Injects `DatabaseManager`.
- **`findById(microconceptId: number, tx?: DbClient): MicroconceptModel | null`**
  - **Functionality**: Retrieves a single microconcept with its current `flashcard_progress` and `accepted_embedding`.
  - **Parameters**: `microconceptId: number`, `tx?: DbClient`.
  - **Output**: `MicroconceptModel | null`.
- **`findWithProgressByChapterId(chapterId: number, tx?: DbClient): MicroconceptModel[]`**
  - **Functionality**: Retrieves all microconcepts for a chapter left-joined with `flashcard_progress`, ordered by `order_index, id`.
  - **Parameters**: `chapterId: number`, `tx?: DbClient`.
  - **Output**: `MicroconceptModel[]`.
- **`getChapterFlashcardStats(tx?: DbClient): Map<number, { total: number; mastered: number }>`**
  - **Functionality**: Aggregates total and mastered flashcard counts per `chapterId` for the syllabus view.
  - **Parameters**: `tx?: DbClient`.
  - **Output**: `Map<number, { total: number; mastered: number }>`.
- **`upsertProgress(model: MicroconceptModel, tx?: DbClient): void`**
  - **Functionality**: Inserts or updates `flashcard_progress` from the model's `status`, `attemptsCount`, `lastUserAnswer`, and `lastSimilarityScore`.
  - **Parameters**: `model: MicroconceptModel`, `tx?: DbClient`.
  - **Output**: `void`.
- **`areAllMasteredInChapter(chapterId: number, tx?: DbClient): boolean`**
  - **Functionality**: Checks whether a chapter has at least one microconcept and every microconcept has status `"mastered"`.
  - **Parameters**: `chapterId: number`, `tx?: DbClient`.
  - **Output**: `boolean`.

---

### 5.3 `ExamRepository`
- **File**: `src/repositories/ExamRepository.ts`
- **Docstring**:
  > Data access repository for `exam_questions`, `exam_attempts`, and `carryover_queue`. Encapsulates chapter exam queries, cumulative exam range queries, attempt deduplication, and carry-over queue persistence.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager(): DatabaseManager` | `set dbManager(value: DatabaseManager)` | Injected database manager. |

#### Methods
- **`constructor(dbManager: DatabaseManager)`** — Injects `DatabaseManager`.
- **`findQuestionById(questionId: number, tx?: DbClient): ExamQuestionModel | null`**
  - **Functionality**: Fetches a single exam question joined with its origin chapter number and title (including `accepted_embedding`).
  - **Parameters**: `questionId: number`, `tx?: DbClient`.
  - **Output**: `ExamQuestionModel | null`.
- **`findQuestionsByChapterId(chapterId: number, chapterNumber: number, tx?: DbClient): ExamQuestionModel[]`**
  - **Functionality**: Fetches all native exam questions for a chapter ordered by `order_index, id`.
  - **Parameters**: `chapterId: number`, `chapterNumber: number`, `tx?: DbClient`.
  - **Output**: `ExamQuestionModel[]`.
- **`findQuestionsInChapterRange(minChapter: number, maxChapter: number, tx?: DbClient): ExamQuestionModel[]`**
  - **Functionality**: Fetches all exam questions across a chapter range (e.g., Chapters 1–5 for the cumulative exam).
  - **Parameters**: `minChapter: number`, `maxChapter: number`, `tx?: DbClient`.
  - **Output**: `ExamQuestionModel[]`.
- **`countQuestionsByChapter(tx?: DbClient): Map<number, number>`**
  - **Functionality**: Returns total exam question counts per `chapterId`.
  - **Parameters**: `tx?: DbClient`.
  - **Output**: `Map<number, number>`.
- **`insertAttempt(attempt: ExamAttemptModel, tx?: DbClient): void`**
  - **Functionality**: Inserts a row into `exam_attempts`.
  - **Parameters**: `attempt: ExamAttemptModel`, `tx?: DbClient`.
  - **Output**: `void`.
- **`findLatestAttemptsForChapter(examChapterNumber: number, tx?: DbClient): ExamAttemptModel[]`**
  - **Functionality**: Queries `exam_attempts` for a chapter exam ordered newest-first and deduplicates to the latest attempt per `questionId`.
  - **Parameters**: `examChapterNumber: number`, `tx?: DbClient`.
  - **Output**: `ExamAttemptModel[]`.
- **`findActiveCarryoverBeforeChapter(chapterNumber: number, tx?: DbClient): ExamQuestionModel[]`**
  - **Functionality**: Returns active carry-over questions with `origin_chapter_number < chapterNumber` for exam delivery.
  - **Parameters**: `chapterNumber: number`, `tx?: DbClient`.
  - **Output**: `ExamQuestionModel[]`.
- **`findActiveCarryoverUpToChapter(chapterNumber: number, tx?: DbClient): CarryoverQueuedQuestion[]`**
  - **Functionality**: Returns active carry-over questions with `origin_chapter_number <= chapterNumber` queued for the next chapter.
  - **Parameters**: `chapterNumber: number`, `tx?: DbClient`.
  - **Output**: `CarryoverQueuedQuestion[]`.
- **`findCarryoverByQuestionId(questionId: number, tx?: DbClient): CarryoverItemModel | null`**
  - **Functionality**: Looks up an existing carry-over record for a question.
  - **Parameters**: `questionId: number`, `tx?: DbClient`.
  - **Output**: `CarryoverItemModel | null`.
- **`saveCarryoverItem(item: CarryoverItemModel, tx?: DbClient): void`**
  - **Functionality**: Inserts or updates a `carryover_queue` row.
  - **Parameters**: `item: CarryoverItemModel`, `tx?: DbClient`.
  - **Output**: `void`.

---

## 6. Layer 5 — Domain Services (`src/services/`)

Domain Services coordinate repositories, domain models, and the semantic grader to implement all application use-cases.

---

### 6.1 `ChapterService`
- **File**: `src/services/ChapterService.ts`
- **Docstring**:
  > Orchestrates syllabus dashboard retrieval by combining chapter metadata, flashcard mastery statistics, exam question counts, and completed exam score percentages.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_chapterRepo` | `ChapterRepository` | `get chapterRepo()` | `set chapterRepo(v)` |
| `_microconceptRepo` | `MicroconceptRepository` | `get microconceptRepo()` | `set microconceptRepo(v)` |
| `_examRepo` | `ExamRepository` | `get examRepo()` | `set examRepo(v)` |

#### Methods
- **`constructor(chapterRepo: ChapterRepository, microconceptRepo: MicroconceptRepository, examRepo: ExamRepository)`** — Injects repositories.
- **`getChaptersSummary(): ChaptersResponse`**
  - **Functionality**: Loads all chapters, attaches flashcard stats, exam question counts, and latest exam score percent (when completed), returning `ChaptersResponse`.
  - **Parameters**: None.
  - **Output**: `ChaptersResponse`.

---

### 6.2 `FlashcardService`
- **File**: `src/services/FlashcardService.ts`
- **Docstring**:
  > Manages chapter flashcard study workspaces (determining `main`, `remediation`, or `completed` mode) and semantic flashcard grading with transactional progress and chapter-mastery updates.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager()` | `set dbManager(v)` |
| `_chapterRepo` | `ChapterRepository` | `get chapterRepo()` | `set chapterRepo(v)` |
| `_microconceptRepo` | `MicroconceptRepository` | `get microconceptRepo()` | `set microconceptRepo(v)` |
| `_grader` | `SemanticGrader` | `get grader()` | `set grader(v)` |

#### Methods
- **`constructor(dbManager, chapterRepo, microconceptRepo, grader)`** — Injects dependencies.
- **`getWorkspace(chapterNumber: number): FlashcardWorkspaceResponse | null`**
  - **Functionality**: Loads chapter and its microconcepts, counts `mastered`/`wrong`/`unseen`, computes `FlashcardWorkspaceMode`, and returns `FlashcardWorkspaceResponse` (or `null` if chapter not found).
  - **Parameters**: `chapterNumber: number`.
  - **Output**: `FlashcardWorkspaceResponse | null`.
- **`gradeFlashcard(request: GradeFlashcardRequest): Promise<GradeFlashcardResponse | null>`**
  - **Functionality**: Loads the target `MicroconceptModel`, grades via `_grader.gradeFlashcard()`, updates progress and checks chapter-wide mastery inside `dbManager.runInTransaction()`, and returns `GradeFlashcardResponse` (or `null` if not found).
  - **Parameters**: `request: GradeFlashcardRequest` (`{ microconceptId, userAnswer }`).
  - **Output**: `Promise<GradeFlashcardResponse | null>`.

---

### 6.3 `ChapterExamService`
- **File**: `src/services/ChapterExamService.ts`
- **Docstring**:
  > Manages chapter sample exams: assembling native chapter questions plus active carry-over questions, grading individual answers with spaced-repetition queue updates, and completing exams to unlock the next chapter.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager()` | `set dbManager(v)` |
| `_chapterRepo` | `ChapterRepository` | `get chapterRepo()` | `set chapterRepo(v)` |
| `_examRepo` | `ExamRepository` | `get examRepo()` | `set examRepo(v)` |
| `_grader` | `SemanticGrader` | `get grader()` | `set grader(v)` |

#### Methods
- **`constructor(dbManager, chapterRepo, examRepo, grader)`** — Injects dependencies.
- **`getExamWorkspace(chapterNumber: number): ExamWorkspaceResponse | null`**
  - **Functionality**: Fetches chapter, native questions, and active carry-over questions from earlier chapters, returning `ExamWorkspaceResponse` (or `null` if chapter not found).
  - **Parameters**: `chapterNumber: number`.
  - **Output**: `ExamWorkspaceResponse | null`.
- **`gradeExamQuestion(request: GradeExamRequest): Promise<GradeExamServiceResult>`**
  - **Functionality**: Validates chapter & question ownership (`originChapter <= examChapter`), grades via `_grader.gradeExam()`, and transactionally records the `ExamAttemptModel` and updates `CarryoverItemModel` (`activate()` on wrong, `retire()` on right).
  - **Parameters**: `request: GradeExamRequest` (`{ examChapterNumber, questionId, userAnswer }`).
  - **Output**: `Promise<GradeExamServiceResult>` (discriminated union: `ok` with `GradeExamResponse`, `not_found`, or `invalid_question`).
- **`completeExam(chapterNumber: number): ExamCompleteResponse | null`**
  - **Functionality**: Transactionally computes overall/chapter/carryover `ExamScoreBreakdownModel`s, marks the chapter exam completed, unlocks chapter `N + 1` (if it exists), and returns `ExamCompleteResponse`.
  - **Parameters**: `chapterNumber: number`.
  - **Output**: `ExamCompleteResponse | null`.

---

### 6.4 `CumulativeExamService`
- **File**: `src/services/CumulativeExamService.ts`
- **Docstring**:
  > Manages the Chapters 1–5 cumulative final exam in `"weighted"` (curated 90-minute blueprint) or `"full"` mode, including topic-section classification and sentinel-chapter grading (`examChapterNumber = 0`).

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter | Validation / Notes |
| --- | --- | --- | --- | --- |
| `_examRepo` | `ExamRepository` | `get examRepo()` | `set examRepo(v)` | Injected exam repository. |
| `_grader` | `SemanticGrader` | `get grader()` | `set grader(v)` | Injected semantic grader. |
| `_weightedSlugs` | `readonly string[]` | `get weightedSlugs()` | `set weightedSlugs(v)` | Curated 10-question final blueprint slugs. |
| `_minChapter` | `number` | `get minChapter()` | `set minChapter(v)` | Default `1`. |
| `_maxChapter` | `number` | `get maxChapter()` | `set maxChapter(v)` | Default `5`. |
| `_sentinelChapterNumber` | `number` | `get sentinelChapterNumber()` | `set sentinelChapterNumber(v)` | Default `0`. |

#### Methods
- **`constructor(examRepo: ExamRepository, grader: SemanticGrader)`** — Injects dependencies and sets default blueprint slugs.
- **`resolveTopicSection(chapterNumber: number, slug: string): string`**
  - **Functionality**: Maps a question's chapter and slug to one of the 5 exam blueprint sections (`"CPU (20 min)"`, `"RISC-V Instructions (20 min)"`, `"Arithmetic for Computers (15 min)"`, `"Instruction Pipeline (15 min)"`, `"Memory Hierarchy (20 min)"`).
  - **Parameters**: `chapterNumber: number`, `slug: string`.
  - **Output**: `string`.
- **`getCumulativeExam(mode: CumulativeExamMode): CumulativeExamResponse`**
  - **Functionality**: Fetches Chapters 1–5 questions, assigns topic sections, filters/orders by `_weightedSlugs` when `mode === "weighted"` (falling back to all if custom seeds differ), and returns `CumulativeExamResponse`.
  - **Parameters**: `mode: CumulativeExamMode`.
  - **Output**: `CumulativeExamResponse`.
- **`gradeCumulativeQuestion(request: GradeCumulativeRequest): Promise<GradeCumulativeServiceResult>`**
  - **Functionality**: Validates question is in Chapters `[_minChapter, _maxChapter]`, grades via `_grader.gradeExam()`, inserts an `ExamAttemptModel` with `_sentinelChapterNumber`, and returns `GradeCumulativeResponse`.
  - **Parameters**: `request: GradeCumulativeRequest` (`{ questionId, userAnswer }`).
  - **Output**: `Promise<GradeCumulativeServiceResult>`.

---

### 6.5 `ServiceContainer`
- **File**: `src/services/ServiceContainer.ts`
- **Docstring**:
  > Composition root that wires together the singleton `DatabaseManager`, `GeminiEmbeddingClient`, `SemanticGrader`, `HttpContextHelper`, Repositories, and Domain Services. Exposes getters/setters for each wired instance so API routes stay minimal and tests can substitute mocks.

#### Attributes & Getters/Setters
- `dbManager: DatabaseManager`
- `httpHelper: HttpContextHelper`
- `embeddingClient: GeminiEmbeddingClient`
- `grader: SemanticGrader`
- `chapterRepo: ChapterRepository`
- `microconceptRepo: MicroconceptRepository`
- `examRepo: ExamRepository`
- `chapterService: ChapterService`
- `flashcardService: FlashcardService`
- `chapterExamService: ChapterExamService`
- `cumulativeExamService: CumulativeExamService`

#### Methods
- **`static getInstance(): ServiceContainer`** — Returns the shared composition root instance.
- **`static resetInstance(): void`** — Resets the singleton (useful for isolated tests).

---

## 7. Layer 6 — Seed Pipeline (`scripts/seed/`)

### 7.1 `SeedValidator`
- **File**: `scripts/seed/SeedValidator.ts`
- **Docstring**:
  > Discovers, reads, and validates `seed/chapters/chapter-*.json` and `seed/exams/exam-*.json` files against Zod schemas, enforcing filename-to-JSON consistency and global slug uniqueness.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_seedDir` | `string` | `get seedDir(): string` | `set seedDir(value: string)` |

#### Methods
- **`constructor(seedDir?: string)`** — Resolves default `seed/` directory.
- **`loadAndValidate(): { chapters: ChapterSeed[]; exams: ExamSeed[] }`**
  - **Functionality**: Discovers numbered chapter & exam JSON files, validates every file against Zod schemas, verifies no duplicate chapter numbers or slugs, and ensures every exam references a valid chapter.
  - **Parameters**: None.
  - **Output**: `{ chapters: ChapterSeed[]; exams: ExamSeed[] }`.

---

### 7.2 `DatabaseSeeder`
- **File**: `scripts/seed/DatabaseSeeder.ts`
- **Docstring**:
  > Coordinates environment loading, concurrent retryable Gemini embedding generation, and idempotent transactional seeding of chapters, microconcepts, and exam questions into SQLite.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_dbManager` | `DatabaseManager` | `get dbManager()` | `set dbManager(v)` |
| `_validator` | `SeedValidator` | `get validator()` | `set validator(v)` |
| `_embeddingClient` | `GeminiEmbeddingClient` | `get embeddingClient()` | `set embeddingClient(v)` |
| `_concurrency` | `number` | `get concurrency(): number` | `set concurrency(v: number)` |
| `_maxRetries` | `number` | `get maxRetries(): number` | `set maxRetries(v: number)` |

#### Methods
- **`constructor(dbManager, validator, embeddingClient, concurrency = 4, maxRetries = 3)`** — Configures the seeder.
- **`loadEnvFiles(baseDirs: string[]): void`**
  - **Functionality**: Loads `.env.local` and `.env` across provided base directories without duplicates.
  - **Parameters**: `baseDirs: string[]`.
  - **Output**: `void`.
- **`run(): Promise<SeedSummary>`**
  - **Functionality**: Executes validation, generates/caches embeddings with bounded concurrency, and upserts all seed records transactionally while preserving existing learner progress.
  - **Parameters**: None.
  - **Output**: `Promise<SeedSummary>`.

---

## 8. Layer 7 — Client-Side Layer (`src/client/`)

These classes run in the browser (`"use client"` boundary) so React components remain concise UI shells.

---

### 8.1 `StudyApiClient`
- **File**: `src/client/StudyApiClient.ts`
- **Docstring**:
  > Typed browser HTTP client for all `/api/*` endpoints, standardizing `cache: "no-store"`, `AbortSignal` support, and human-readable error extraction (including 503 grading outage messages).

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_baseUrl` | `string` | `get baseUrl(): string` | `set baseUrl(value: string)` |

#### Methods
- **`constructor(baseUrl = "")`** — Initializes base URL (empty string for same-origin Next.js routes).
- **`getChapters(signal?: AbortSignal): Promise<ChapterSummary[]>`** — Calls `GET /api/chapters`.
- **`getChapterFlashcards(chapterNumber: number, signal?: AbortSignal): Promise<FlashcardWorkspaceResponse>`** — Calls `GET /api/chapters/[n]/flashcards`.
- **`gradeFlashcard(payload: GradeFlashcardRequest): Promise<GradeFlashcardResponse>`** — Calls `POST /api/grade/flashcard`.
- **`getChapterExam(chapterNumber: number, signal?: AbortSignal): Promise<ExamWorkspaceResponse>`** — Calls `GET /api/chapters/[n]/exam`.
- **`gradeExamQuestion(payload: GradeExamRequest): Promise<GradeExamResponse>`** — Calls `POST /api/grade/exam`.
- **`completeChapterExam(chapterNumber: number): Promise<ExamCompleteResponse>`** — Calls `POST /api/chapters/[n]/exam/complete`.
- **`getCumulativeExam(mode: CumulativeExamMode, signal?: AbortSignal): Promise<CumulativeExamResponse>`** — Calls `GET /api/exam/cumulative?mode=...`.
- **`gradeCumulativeQuestion(payload: GradeCumulativeRequest): Promise<GradeCumulativeResponse>`** — Calls `POST /api/grade/cumulative`.
- **`readApiErrorMessage(response: Response, fallbackMessage: string): Promise<string>`** — Parses `{ error }` / `{ message }` JSON or returns a friendly 503/HTTP fallback.

---

### 8.2 `StudySessionController`
- **File**: `src/client/StudySessionController.ts`
- **Docstring**:
  > Encapsulates client-side state and queue transitions for `StudyWorkspace` (main pass, remediation pass, completed state, active card index, `study`/`recall` step, and grade updates).

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_chapter` | `ChapterMeta \| null` | `get chapter()` | `set chapter(v)` |
| `_mode` | `FlashcardWorkspaceMode` | `get mode()` | `set mode(v)` |
| `_queue` | `FlashcardItem[]` | `get queue()` | `set queue(v)` |
| `_currentIndex` | `number` | `get currentIndex()` | `set currentIndex(v)` |
| `_step` | `"study" \| "recall"` | `get step()` | `set step(v)` |
| `_answerText` | `string` | `get answerText()` | `set answerText(v)` |
| `_gradeResult` | `GradeFlashcardResponse \| null` | `get gradeResult()` | `set gradeResult(v)` |

#### Methods
- **`loadFromWorkspace(data: FlashcardWorkspaceResponse): void`** — Builds the ordered queue (`main`, `remediation`, or `completed`) and sets initial index to the first unseen/wrong card.
- **`getCurrentCard(): FlashcardItem | null`** — Returns `_queue[_currentIndex] ?? null`.
- **`applyGradeResult(result: GradeFlashcardResponse): void`** — Updates the active card's status/score in `_queue` and stores `_gradeResult`.
- **`advance(): boolean`** — Advances to the next card or transitions from `main` → `remediation` → `completed`; returns `true` if a next card is active.
- **`clone(): StudySessionController`** — Returns a shallow clone for immutable React state updates.

---

### 8.3 `ExamSessionController`
- **File**: `src/client/ExamSessionController.ts`
- **Docstring**:
  > Encapsulates client-side progression and answer state for `ExamWorkspace`, including chapter/carry-over question tracking, access gating checks, and completion summary state.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_chapter` | `ChapterMeta \| null` | `get chapter()` | `set chapter(v)` |
| `_questions` | `ExamQuestionItem[]` | `get questions()` | `set questions(v)` |
| `_chapterQuestionCount` | `number` | `get chapterQuestionCount()` | `set chapterQuestionCount(v)` |
| `_carryoverCount` | `number` | `get carryoverCount()` | `set carryoverCount(v)` |
| `_currentIndex` | `number` | `get currentIndex()` | `set currentIndex(v)` |
| `_answerText` | `string` | `get answerText()` | `set answerText(v)` |
| `_gradeResult` | `GradeExamResponse \| null` | `get gradeResult()` | `set gradeResult(v)` |
| `_summary` | `ExamCompleteResponse \| null` | `get summary()` | `set summary(v)` |

#### Methods
- **`loadFromWorkspace(data: ExamWorkspaceResponse): { allowed: true } | { allowed: false; reason: "locked" | "unmastered" }`** — Hydrates questions and checks chapter unlock / flashcard mastery preconditions.
- **`getCurrentQuestion(): ExamQuestionItem | null`** — Returns active question.
- **`isLastQuestion(): boolean`** — Returns `true` when on the final question.
- **`advance(): boolean`** — Moves to the next question and clears per-question draft/grade state.
- **`clone(): ExamSessionController`** — Returns a shallow clone for React state synchronization.

---

### 8.4 `CumulativeExamController`
- **File**: `src/client/CumulativeExamController.ts`
- **Docstring**:
  > Encapsulates client-side state for `CumulativeExamWorkspace`, including `weighted`/`full` mode, Fisher-Yates shuffling, per-question attempt tracking, missed-only retry filtering, and section breakdown computation.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_mode` | `CumulativeExamMode` | `get mode()` | `set mode(v)` |
| `_questions` | `CumulativeExamQuestionItem[]` | `get questions()` | `set questions(v)` |
| `_currentIndex` | `number` | `get currentIndex()` | `set currentIndex(v)` |
| `_attempts` | `Map<number, QuestionAttemptState>` | `get attempts()` | `set attempts(v)` |
| `_isMissedOnlyPass` | `boolean` | `get isMissedOnlyPass()` | `set isMissedOnlyPass(v)` |
| `_showSummary` | `boolean` | `get showSummary()` | `set showSummary(v)` |

#### Methods
- **`resetWithQuestions(questions: CumulativeExamQuestionItem[], missedOnly?: boolean): void`** — Resets session state with a new question list.
- **`shuffleQuestions(): void`** — Applies an unbiased Fisher-Yates shuffle to `_questions` and resets index to `0`.
- **`getMissedQuestions(): CumulativeExamQuestionItem[]`** — Returns all questions whose latest recorded attempt was incorrect.
- **`recordAttempt(questionId: number, answerText: string, result: GradeCumulativeResponse): void`** — Records a graded attempt in `_attempts`.
- **`clone(): CumulativeExamController`** — Returns a shallow clone for React state updates.

---

### 8.5 `MarkdownContentHelper`
- **File**: `src/client/MarkdownContentHelper.ts`
- **Docstring**:
  > Encapsulates presentation helpers used by `RichContent` and workspace views: code-block language label resolution, external link detection, route parameter parsing, and similarity score formatting.

#### Attributes (Private Fields + Getters / Setters)
| Private Field | Type | Getter | Setter |
| --- | --- | --- | --- |
| `_languageLabels` | `Record<string, string>` | `get languageLabels()` | `set languageLabels(v)` |

#### Methods
- **`constructor(customLabels?: Record<string, string>)`** — Merges default RISC-V/C/Verilog/Python language labels with any overrides.
- **`extractCodeLanguage(children: ReactNode): string | null`** — Inspects a React `<code className="language-...">` element and returns its human-readable badge label.
- **`isExternalHref(href?: string): boolean`** — Returns `true` for `http://` or `https://` links.
- **`formatSimilarityLabel(score: number | null): string | null`** — Formats `"Last similarity: 0.84 (84%)"` or returns `null`.
- **`parseChapterNumberParam(raw: string | string[] | undefined): number | null`** — Safely parses Next.js client `useParams()` chapter segment.

---

## 9. Phased Implementation & Verification Roadmap

1. **Phase 1 — Domain Models & Infrastructure**: Implement `src/models/*`, `src/db/DatabaseManager.ts`, and `src/lib/http/HttpContextHelper.ts`. Keep backward-compatible re-exports in `src/db/index.ts` during transition.
2. **Phase 2 — AI & Grading Engine**: Implement `src/services/ai/*` (`EmbeddingVector`, `GeminiEmbeddingClient`, `SemanticGrader`, error classes).
3. **Phase 3 — Repositories & Domain Services**: Implement `src/repositories/*`, `src/services/*`, and `src/services/ServiceContainer.ts`.
4. **Phase 4 — Refactor API Routes & Seed Script**: Convert all 8 files in `src/app/api/**` to thin adapters delegating to `ServiceContainer`, and refactor `scripts/seed.ts` to use `SeedValidator` and `DatabaseSeeder`.
5. **Phase 5 — Client Layer & UI Integration**: Implement `src/client/*` and update `src/app/page.tsx`, `StudyWorkspace.tsx`, `ExamWorkspace.tsx`, `CumulativeExamWorkspace.tsx`, `RichContent.tsx`, and `WorkspaceFeedback.tsx` to use the new classes.
6. **Phase 6 — Verification**: Run `npm run lint`, `npx tsc --noEmit`, `npm run build`, and smoke-test all endpoints and UI flows to confirm zero regressions.
