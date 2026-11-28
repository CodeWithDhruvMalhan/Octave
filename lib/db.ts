import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";

function getDatabaseUrl() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  return connectionString;
}

function getPoolConnectionString() {
  const connectionString = new URL(getDatabaseUrl());
  const sslMode = connectionString.searchParams.get("sslmode")?.toLowerCase();

  if (sslMode && ["prefer", "require", "verify-ca"].includes(sslMode)) {
    connectionString.searchParams.set("sslmode", "verify-full");
  }

  return connectionString.toString();
}

declare global {
  var pgPool: Pool | undefined;
}

export const pool =
  globalThis.pgPool ??
  (globalThis.pgPool = new Pool({ connectionString: getPoolConnectionString(), max: 5 }));

export function getDatabase() {
  return neon(getDatabaseUrl());
}
