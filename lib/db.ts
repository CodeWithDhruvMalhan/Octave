import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";

function getDatabaseUrl() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  return connectionString;
}

declare global {
  var pgPool: Pool | undefined;
}

export const pool =
  globalThis.pgPool ??
  (globalThis.pgPool = new Pool({ connectionString: getDatabaseUrl(), max: 5 }));

export function getDatabase() {
  return neon(getDatabaseUrl());
}
