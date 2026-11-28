import { getDatabase } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await getDatabase()`SELECT 1`;
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Neon database health check failed:", error);
    return Response.json({ error: "Database connection failed" }, { status: 503 });
  }
}
