import { sql } from "drizzle-orm";
import postgres, { type Sql } from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export type DbClient = PostgresJsDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
export type DbExecutor = DbClient | DbTransaction;

export interface DatabaseManagerOptions {
  connectionUrl?: string;
  maxConnections?: number;
  idleTimeoutSec?: number;
}

const DEFAULT_MAX_CONNECTIONS = 5;
const DEFAULT_IDLE_TIMEOUT_SEC = 20;
const CONNECT_TIMEOUT_SEC = 15;
const END_TIMEOUT_SEC = 5;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const globalForDb = globalThis as typeof globalThis & {
  __studyDatabaseManager?: DatabaseManager;
};

/**
 * Manages the Supabase PostgreSQL (`postgres.js`) connection pool, Drizzle ORM
 * (`PostgresJsDatabase<typeof schema>`) client binding, Supavisor Transaction
 * Pooler settings (`prepare: false`, small pool `max: 5`, `idle_timeout: 20`),
 * and async transactional execution. Schema DDL is managed externally by
 * `drizzle-kit` using `DIRECT_URL` (Session Pooler).
 */
export class DatabaseManager {
  private _connectionUrl: string;
  private _maxConnections: number;
  private _idleTimeoutSec: number;
  private _sqlClient: Sql | null = null;
  private _db: DbClient | null = null;

  /**
   * Resolves `connectionUrl` from parameter or `DATABASE_URL` env var and stores pool configuration.
   */
  constructor(options?: DatabaseManagerOptions) {
    this._connectionUrl = DatabaseManager.resolveConnectionUrl(
      options?.connectionUrl
    );
    this._maxConnections = DatabaseManager.validateMaxConnections(
      options?.maxConnections ?? DEFAULT_MAX_CONNECTIONS
    );
    this._idleTimeoutSec = DatabaseManager.validateIdleTimeoutSec(
      options?.idleTimeoutSec ?? DEFAULT_IDLE_TIMEOUT_SEC
    );
  }

  public get connectionUrl(): string {
    return this._connectionUrl;
  }

  public set connectionUrl(value: string) {
    const trimmed = DatabaseManager.resolveConnectionUrl(value);
    if (this._connectionUrl !== trimmed) {
      if (this._sqlClient) {
        void this._sqlClient.end({ timeout: END_TIMEOUT_SEC });
      }
      this._sqlClient = null;
      this._db = null;
      this._connectionUrl = trimmed;
    }
  }

  public get maxConnections(): number {
    return this._maxConnections;
  }

  public set maxConnections(value: number) {
    this._maxConnections = DatabaseManager.validateMaxConnections(value);
  }

  public get idleTimeoutSec(): number {
    return this._idleTimeoutSec;
  }

  public set idleTimeoutSec(value: number) {
    this._idleTimeoutSec = DatabaseManager.validateIdleTimeoutSec(value);
  }

  /**
   * Underlying `postgres.js` pool; created lazily if not yet connected.
   */
  public get sqlClient(): Sql {
    if (!this._sqlClient) {
      this.connect();
    }
    return this._sqlClient!;
  }

  /**
   * Typed Drizzle ORM client bound to the active `postgres.js` pool; created lazily if null.
   */
  public get db(): DbClient {
    if (!this._db) {
      this.connect();
    }
    return this._db!;
  }

  /**
   * Returns the process-wide `globalThis`-cached `DatabaseManager` singleton
   * (preventing connection leaks across Next.js HMR dev reloads). Replaces any
   * stale instance from an older class definition after hot reloads.
   */
  public static getInstance(): DatabaseManager {
    const existing = globalForDb.__studyDatabaseManager;
    if (existing instanceof DatabaseManager) {
      return existing;
    }

    const stale = existing as { close?: () => Promise<void> } | undefined;
    if (stale && typeof stale.close === "function") {
      void stale.close();
    }

    const created = new DatabaseManager();
    globalForDb.__studyDatabaseManager = created;
    return created;
  }

  /**
   * Initializes the `postgres.js` connection pool with Supavisor Transaction
   * Pooler settings (`prepare: false`) and wraps it with Drizzle ORM.
   */
  public connect(): void {
    // Disable prepared statements for Supavisor Transaction Pooler (port 6543)
    // while keeping full parameterized-query SQL injection safety.
    const sqlClient = postgres(this._connectionUrl, {
      prepare: false,
      max: this._maxConnections,
      idle_timeout: this._idleTimeoutSec,
      connect_timeout: CONNECT_TIMEOUT_SEC,
    });

    this._sqlClient = sqlClient;
    this._db = drizzle(sqlClient, { schema });
  }

  /**
   * Executes an asynchronous PostgreSQL transaction against the active Drizzle client.
   */
  public async runInTransaction<T>(
    fn: (tx: DbTransaction) => Promise<T>
  ): Promise<T> {
    return this.db.transaction(fn);
  }

  /**
   * Executes an asynchronous PostgreSQL transaction scoped to an authenticated
   * Supabase user by switching to the `authenticated` role and binding
   * `request.jwt.claim.sub` / `request.jwt.claim.role` transaction-locally so
   * Row-Level Security (RLS) policies enforce per-user isolation.
   */
  public async runAsUser<T>(
    userId: string,
    fn: (tx: DbTransaction) => Promise<T>
  ): Promise<T> {
    if (!UUID_REGEX.test(userId)) {
      throw new Error("Invalid userId UUID format.");
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE authenticated`);
      await tx.execute(
        sql`SELECT set_config('request.jwt.claim.sub', ${userId}, true), set_config('request.jwt.claim.role', 'authenticated', true)`
      );
      return fn(tx);
    });
  }

  /**
   * Gracefully drains and closes the underlying `postgres.js` connection pool.
   */
  public async close(): Promise<void> {
    if (this._sqlClient) {
      const client = this._sqlClient;
      this._sqlClient = null;
      this._db = null;
      await client.end({ timeout: END_TIMEOUT_SEC });
    }
  }

  private static resolveConnectionUrl(raw?: string): string {
    const url = (raw ?? process.env.DATABASE_URL)?.trim();
    if (!url) {
      throw new Error(
        "DATABASE_URL environment variable is not configured. Set it to your Supabase Transaction Pooler URI."
      );
    }
    return url;
  }

  private static validateMaxConnections(value: number): number {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error("maxConnections must be a positive integer.");
    }
    return value;
  }

  private static validateIdleTimeoutSec(value: number): number {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error("idleTimeoutSec must be a non-negative finite number.");
    }
    return value;
  }
}
