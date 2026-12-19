import { asc, eq } from "drizzle-orm";
import type { DatabaseManager, DbExecutor } from "@/db/DatabaseManager";
import { courses } from "@/db/schema";
import { CourseModel } from "@/models";

/**
 * Async PostgreSQL data access repository for the `courses` table.
 */
export class CourseRepository {
  private _dbManager: DatabaseManager;

  /**
   * Initializes the repository with an injected `DatabaseManager`.
   */
  constructor(dbManager: DatabaseManager) {
    this._dbManager = dbManager;
  }

  public get dbManager(): DatabaseManager {
    return this._dbManager;
  }

  public set dbManager(value: DatabaseManager) {
    this._dbManager = value;
  }

  /**
   * Fetches all courses sorted by `display_order`, then `id`.
   */
  public async findAllOrdered(tx?: DbExecutor): Promise<CourseModel[]> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const rows = await client
      .select()
      .from(courses)
      .orderBy(asc(courses.displayOrder), asc(courses.id));

    return rows.map((row) => CourseModel.fromRow(row));
  }

  /**
   * Finds a single course by its unique `slug`.
   */
  public async findBySlug(
    slug: string,
    tx?: DbExecutor
  ): Promise<CourseModel | null> {
    const client: DbExecutor = tx ?? this._dbManager.db;
    const [row] = await client
      .select()
      .from(courses)
      .where(eq(courses.slug, slug))
      .limit(1);

    return row ? CourseModel.fromRow(row) : null;
  }
}
