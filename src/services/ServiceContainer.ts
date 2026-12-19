import { DatabaseManager } from "@/db/DatabaseManager";
import { AuthService } from "@/lib/auth";
import { HttpContextHelper } from "@/lib/http/HttpContextHelper";
import {
  ChapterRepository,
  CourseRepository,
  ExamRepository,
  MicroconceptRepository,
} from "@/repositories";
import { GeminiEmbeddingClient, SemanticGrader } from "@/services/ai";
import { ChapterExamService } from "./ChapterExamService";
import { ChapterService } from "./ChapterService";
import { CumulativeExamService } from "./CumulativeExamService";
import { FlashcardService } from "./FlashcardService";

let containerInstance: ServiceContainer | null = null;

/**
 * Composition root that wires together the singleton `DatabaseManager`,
 * `AuthService`, `GeminiEmbeddingClient`, `SemanticGrader`, `HttpContextHelper`,
 * Repositories, and Domain Services. Exposes getters and setters for each wired
 * instance so API routes stay minimal and tests can substitute mocks.
 */
export class ServiceContainer {
  private _dbManager: DatabaseManager;
  private _authService: AuthService;
  private _httpHelper: HttpContextHelper;
  private _embeddingClient: GeminiEmbeddingClient;
  private _grader: SemanticGrader;
  private _courseRepo: CourseRepository;
  private _chapterRepo: ChapterRepository;
  private _microconceptRepo: MicroconceptRepository;
  private _examRepo: ExamRepository;
  private _chapterService: ChapterService;
  private _flashcardService: FlashcardService;
  private _chapterExamService: ChapterExamService;
  private _cumulativeExamService: CumulativeExamService;

  /**
   * Constructs a fully wired `ServiceContainer` using default production dependencies.
   */
  constructor() {
    this._dbManager = DatabaseManager.getInstance();
    this._authService = new AuthService();
    this._httpHelper = new HttpContextHelper();
    this._embeddingClient = new GeminiEmbeddingClient();
    this._grader = new SemanticGrader(this._embeddingClient);

    this._courseRepo = new CourseRepository(this._dbManager);
    this._chapterRepo = new ChapterRepository(this._dbManager);
    this._microconceptRepo = new MicroconceptRepository(this._dbManager);
    this._examRepo = new ExamRepository(this._dbManager);

    this._chapterService = new ChapterService(
      this._dbManager,
      this._courseRepo,
      this._chapterRepo,
      this._microconceptRepo,
      this._examRepo
    );
    this._flashcardService = new FlashcardService(
      this._dbManager,
      this._courseRepo,
      this._chapterRepo,
      this._microconceptRepo,
      this._grader
    );
    this._chapterExamService = new ChapterExamService(
      this._dbManager,
      this._courseRepo,
      this._chapterRepo,
      this._examRepo,
      this._grader
    );
    this._cumulativeExamService = new CumulativeExamService(
      this._dbManager,
      this._courseRepo,
      this._examRepo,
      this._grader
    );
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
  }

  public get authService(): AuthService {
    return this._authService;
  }

  public set authService(value: AuthService) {
    this._authService = value;
  }

  public get httpHelper(): HttpContextHelper {
    return this._httpHelper;
  }

  public set httpHelper(value: HttpContextHelper) {
    this._httpHelper = value;
  }

  public get embeddingClient(): GeminiEmbeddingClient {
    return this._embeddingClient;
  }

  public set embeddingClient(value: GeminiEmbeddingClient) {
    this._embeddingClient = value;
  }

  public get grader(): SemanticGrader {
    return this._grader;
  }

  public set grader(value: SemanticGrader) {
    this._grader = value;
  }

  public get courseRepo(): CourseRepository {
    return this._courseRepo;
  }

  public set courseRepo(value: CourseRepository) {
    this._courseRepo = value;
  }

  public get chapterRepo(): ChapterRepository {
    return this._chapterRepo;
  }

  public set chapterRepo(value: ChapterRepository) {
    this._chapterRepo = value;
  }

  public get microconceptRepo(): MicroconceptRepository {
    return this._microconceptRepo;
  }

  public set microconceptRepo(value: MicroconceptRepository) {
    this._microconceptRepo = value;
  }

  public get examRepo(): ExamRepository {
    return this._examRepo;
  }

  public set examRepo(value: ExamRepository) {
    this._examRepo = value;
  }

  public get chapterService(): ChapterService {
    return this._chapterService;
  }

  public set chapterService(value: ChapterService) {
    this._chapterService = value;
  }

  public get flashcardService(): FlashcardService {
    return this._flashcardService;
  }

  public set flashcardService(value: FlashcardService) {
    this._flashcardService = value;
  }

  public get chapterExamService(): ChapterExamService {
    return this._chapterExamService;
  }

  public set chapterExamService(value: ChapterExamService) {
    this._chapterExamService = value;
  }

  public get cumulativeExamService(): CumulativeExamService {
    return this._cumulativeExamService;
  }

  public set cumulativeExamService(value: CumulativeExamService) {
    this._cumulativeExamService = value;
  }

  /**
   * Returns the module-scoped composition root instance. Unlike
   * `DatabaseManager`, this is intentionally not cached on `globalThis` so
   * Next.js HMR reloads rebuild fresh service/helper instances while reusing
   * the shared database pool.
   */
  public static getInstance(): ServiceContainer {
    if (!containerInstance) {
      containerInstance = new ServiceContainer();
    }
    return containerInstance;
  }

  /**
   * Resets the singleton instance (useful for isolated tests).
   */
  public static resetInstance(): void {
    containerInstance = null;
  }
}
