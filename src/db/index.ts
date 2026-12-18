import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  drizzle,
  type BetterSQLite3Database,
} from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

type DbClient = BetterSQLite3Database<typeof schema>;

interface DbSingleton {
  sqlite: Database.Database;
  db: DbClient;
  dbPath: string;
}

const globalForDb = globalThis as typeof globalThis & {
  __studyDbSingleton?: DbSingleton;
};

const SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS chapters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chapter_number INTEGER UNIQUE NOT NULL,
    title TEXT NOT NULL,
    is_unlocked INTEGER NOT NULL DEFAULT 0,
    flashcards_mastered INTEGER NOT NULL DEFAULT 0,
    exam_completed INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS microconcepts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chapter_id INTEGER NOT NULL REFERENCES chapters(id),
    concept_title TEXT NOT NULL,
    slide_range TEXT,
    order_index INTEGER NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    explanation_markdown TEXT NOT NULL,
    examples_markdown TEXT NOT NULL,
    media_json TEXT NOT NULL DEFAULT '[]',
    prompt TEXT NOT NULL,
    accepted_answer TEXT NOT NULL,
    accepted_embedding BLOB,
    worked_solution_markdown TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS flashcard_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    microconcept_id INTEGER UNIQUE NOT NULL REFERENCES microconcepts(id),
    status TEXT NOT NULL DEFAULT 'unseen',
    attempts_count INTEGER NOT NULL DEFAULT 0,
    last_user_answer TEXT,
    last_similarity_score REAL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS exam_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chapter_id INTEGER NOT NULL REFERENCES chapters(id),
    order_index INTEGER NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    prompt_markdown TEXT NOT NULL,
    media_json TEXT NOT NULL DEFAULT '[]',
    accepted_answer TEXT NOT NULL,
    accepted_embedding BLOB,
    worked_solution_markdown TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exam_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exam_chapter_number INTEGER NOT NULL,
    question_id INTEGER NOT NULL REFERENCES exam_questions(id),
    user_answer TEXT NOT NULL,
    similarity_score REAL NOT NULL,
    is_correct INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS carryover_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER UNIQUE NOT NULL REFERENCES exam_questions(id),
    origin_chapter_number INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

function isInMemoryPath(dbPath: string): boolean {
  return dbPath === ":memory:" || dbPath.startsWith("file::memory:");
}

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim() || "./data/study.db";
  return isInMemoryPath(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

function createDatabaseConnection(dbPath: string): DbSingleton {
  if (!isInMemoryPath(dbPath)) {
    const parentDir = path.dirname(dbPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  const sqlite = new Database(dbPath);
  if (!isInMemoryPath(dbPath)) {
    sqlite.pragma("journal_mode = WAL");
  }
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.exec(SCHEMA_DDL);

  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath };
}

function getDatabaseSingleton(): DbSingleton {
  const dbPath = resolveDbPath();
  const existing = globalForDb.__studyDbSingleton;

  if (existing && existing.dbPath === dbPath && existing.sqlite.open) {
    return existing;
  }
  if (existing?.sqlite.open) {
    existing.sqlite.close();
  }

  const created = createDatabaseConnection(dbPath);
  globalForDb.__studyDbSingleton = created;
  return created;
}

const { db, sqlite } = getDatabaseSingleton();

export { db, sqlite, schema };
export type { DbClient };
