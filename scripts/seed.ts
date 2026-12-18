import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseManager } from "../src/db/DatabaseManager";
import { GeminiEmbeddingClient } from "../src/services/ai/GeminiEmbeddingClient";
import { DatabaseSeeder } from "./seed/DatabaseSeeder";
import { SeedValidator } from "./seed/SeedValidator";

function getAppRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..");
}

async function main(): Promise<void> {
  const skipEmbeddings = process.argv.includes("--skip-embeddings");
  const appRoot = getAppRoot();

  DatabaseSeeder.loadEnvFiles([process.cwd(), appRoot]);

  const validator = new SeedValidator(
    SeedValidator.resolveDefaultSeedDir(appRoot)
  );
  const dbManager = new DatabaseManager();
  const embeddingClient = new GeminiEmbeddingClient();
  const seeder = new DatabaseSeeder(dbManager, validator, embeddingClient);

  await seeder.run(skipEmbeddings);
}

main().catch((error) => {
  const message =
    error instanceof Error ? error.stack || error.message : String(error);
  console.error(`[seed] Error: ${message}`);
  process.exit(1);
});
