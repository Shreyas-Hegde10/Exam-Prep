import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

if (!process.env.DIRECT_URL && !process.env.DATABASE_URL) {
  for (const fileName of [".env.local", ".env"]) {
    const envPath = path.resolve(process.cwd(), fileName);
    if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envPath);
    }
  }
}

const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!dbUrl) {
  throw new Error(
    "Missing DIRECT_URL or DATABASE_URL environment variable for Drizzle Kit."
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: dbUrl,
  },
});
