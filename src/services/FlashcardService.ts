import type { DatabaseManager } from "@/db/DatabaseManager";
import type {
  FlashcardWorkspaceMode,
  FlashcardWorkspaceResponse,
  GradeFlashcardRequest,
  GradeFlashcardResponse,
} from "@/lib/types";
import { GradeResultModel, McqQuestionHelper } from "@/models";
import type {
  ChapterRepository,
  CourseRepository,
  MicroconceptRepository,
} from "@/repositories";
import type { SemanticGrader } from "@/services/ai";

/**
 * Manages chapter flashcard study workspaces (determining `main`,
 * `remediation`, or `completed` mode) and semantic flashcard grading with async
 * transactional progress and chapter-mastery updates.
 */
export class FlashcardService {
  private _dbManager: DatabaseManager;
  private _courseRepo: CourseRepository;
  private _chapterRepo: ChapterRepository;
  private _microconceptRepo: MicroconceptRepository;
  private _grader: SemanticGrader;

  /**
   * Initializes the service with its database manager, repositories, and semantic grader.
   */
  constructor(
    dbManager: DatabaseManager,
    courseRepo: CourseRepository,
    chapterRepo: ChapterRepository,
    microconceptRepo: MicroconceptRepository,
    grader: SemanticGrader
  ) {
    this._dbManager = dbManager;
    this._courseRepo = courseRepo;
    this._chapterRepo = chapterRepo;
    this._microconceptRepo = microconceptRepo;
    this._grader = grader;
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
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

  public get grader(): SemanticGrader {
    return this._grader;
  }

  public set grader(value: SemanticGrader) {
    this._grader = value;
  }

  /**
   * Loads a chapter and its microconcepts inside `runAsUser(userId, ...)`,
   * counts `mastered`/`wrong`/`unseen`, computes `FlashcardWorkspaceMode`, and
   * returns `FlashcardWorkspaceResponse` (or `null` if the chapter is not found).
   */
  public async getWorkspace(
    chapterNumber: number,
    userId: string,
    courseSlug = "2ga3"
  ): Promise<FlashcardWorkspaceResponse | null> {
    return this._dbManager.runAsUser(userId, async (tx) => {
      const course = await this._courseRepo.findBySlug(courseSlug, tx);
      if (!course) {
        return null;
      }

      const chapter = await this._chapterRepo.findByCourseAndChapterNumber(
        course,
        chapterNumber,
        userId,
        tx
      );
      if (!chapter) {
        return null;
      }

      const microconcepts =
        await this._microconceptRepo.findWithProgressByChapterId(
          chapter.id,
          userId,
          tx
        );

      let masteredCount = 0;
      let wrongCount = 0;
      let unseenCount = 0;

      const items = microconcepts.map((card) => {
        if (card.status === "mastered") {
          masteredCount += 1;
        } else if (card.status === "wrong") {
          wrongCount += 1;
        } else {
          unseenCount += 1;
        }
        return card.toFlashcardItemDTO();
      });

      let mode: FlashcardWorkspaceMode;
      if (unseenCount > 0) {
        mode = "main";
      } else if (wrongCount > 0) {
        mode = "remediation";
      } else {
        mode = "completed";
      }

      return {
        chapter: chapter.toMetaDTO(),
        mode,
        totalCount: items.length,
        masteredCount,
        wrongCount,
        unseenCount,
        microconcepts: items,
      };
    });
  }

  /**
   * Loads the target `MicroconceptModel` inside `runAsUser(userId, ...)`,
   * grades via `grader.gradeFlashcard()` outside any DB transaction, updates
   * progress and checks chapter-wide mastery inside a second
   * `runAsUser(userId, ...)` transaction, and returns `GradeFlashcardResponse`
   * (or `null` if not found).
   */
  public async gradeFlashcard(
    request: GradeFlashcardRequest,
    userId: string
  ): Promise<GradeFlashcardResponse | null> {
    const microconcept = await this._dbManager.runAsUser(userId, (tx) =>
      this._microconceptRepo.findById(request.microconceptId, userId, tx)
    );
    if (!microconcept) {
      return null;
    }

    const isMcq = microconcept.questionType === "mcq";
    let gradeResult: GradeResultModel;
    let recordedAnswer: string;
    let correctOptionIndices: number[] | undefined;

    if (isMcq) {
      const selectedIndices = request.selectedOptionIndices ?? [];
      const outcome = microconcept.gradeMcqSelection(selectedIndices);
      gradeResult = new GradeResultModel(
        outcome.isCorrect,
        outcome.score,
        outcome.threshold,
        microconcept.workedSolutionMarkdown
      );
      recordedAnswer = McqQuestionHelper.formatSelectedAnswerSummary(
        selectedIndices,
        microconcept.mcqOptions,
        request.userAnswer
      );
      correctOptionIndices = [...microconcept.mcqCorrectIndices];
    } else {
      gradeResult = await this._grader.gradeFlashcard(
        request.userAnswer,
        microconcept.acceptedEmbedding,
        microconcept.workedSolutionMarkdown
      );
      recordedAnswer = request.userAnswer;
    }

    const allMastered = await this._dbManager.runAsUser(userId, async (tx) => {
      const current =
        (await this._microconceptRepo.findById(microconcept.id, userId, tx)) ??
        microconcept;

      current.recordAttempt(
        recordedAnswer,
        gradeResult.score,
        gradeResult.isCorrect
      );
      await this._microconceptRepo.upsertProgress(current, userId, tx);

      const masteredAll = await this._microconceptRepo.areAllMasteredInChapter(
        current.chapterId,
        userId,
        tx
      );
      if (masteredAll) {
        await this._chapterRepo.markFlashcardsMastered(
          current.chapterId,
          userId,
          tx
        );
      }

      microconcept.status = current.status;
      return masteredAll;
    });

    return {
      isCorrect: gradeResult.isCorrect,
      score: gradeResult.score,
      threshold: gradeResult.threshold,
      workedSolutionMarkdown: gradeResult.workedSolutionMarkdown,
      status: microconcept.status,
      allMastered,
      ...(correctOptionIndices !== undefined ? { correctOptionIndices } : {}),
    };
  }
}
