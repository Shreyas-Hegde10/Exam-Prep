import * as schema from "./schema";
import {
  DatabaseManager,
  type DbClient,
  type DbTransaction,
  type DbExecutor,
} from "./DatabaseManager";

const manager = DatabaseManager.getInstance();
const db = manager.db;
const sqlClient = manager.sqlClient;

export { db, sqlClient, schema, DatabaseManager };
export type { DbClient, DbTransaction, DbExecutor };
