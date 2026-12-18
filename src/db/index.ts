import postgres, { type Sql } from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

type DbClient = PostgresJsDatabase<typeof schema>;
type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
type DbExecutor = DbClient | DbTransaction;

interface DbSingleton {
  sqlClient: Sql;
  db: DbClient;
  connectionUrl: string;
}

const globalForDb = globalThis as typeof globalThis & {
  __studyPgDbSingleton?: DbSingleton;
};

function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL environment variable is not configured. Set it to your Supabase Transaction Pooler URI."
    );
  }
  return url;
}

function createDatabaseConnection(connectionUrl: string): DbSingleton {
  // Disable prepared statements for Supavisor Transaction Pooler (port 6543)
  // while keeping full parameterized-query SQL injection safety.
  const sqlClient = postgres(connectionUrl, {
    prepare: false,
    max: process.env.NODE_ENV === "production" ? 5 : 5,
    idle_timeout: 20,
    connect_timeout: 15,
  });

  const db = drizzle(sqlClient, { schema });
  return { sqlClient, db, connectionUrl };
}

function getDatabaseSingleton(): DbSingleton {
  const connectionUrl = resolveDatabaseUrl();
  const existing = globalForDb.__studyPgDbSingleton;

  if (existing && existing.connectionUrl === connectionUrl) {
    return existing;
  }

  if (existing) {
    void existing.sqlClient.end({ timeout: 5 });
  }

  const created = createDatabaseConnection(connectionUrl);
  globalForDb.__studyPgDbSingleton = created;
  return created;
}

const { db, sqlClient } = getDatabaseSingleton();

export { db, sqlClient, schema };
export type { DbClient, DbTransaction, DbExecutor };
