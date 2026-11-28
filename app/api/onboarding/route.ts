import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isStudyClass, isStudyExam } from "@/lib/student-profile";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return Response.json({ error: "Invalid profile details." }, { status: 400 });
  }

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  if (
    name.length < 1 ||
    name.length > 80 ||
    !isStudyClass(payload.studyClass) ||
    !isStudyExam(payload.exam)
  ) {
    return Response.json({ error: "Enter a name and choose a class and exam." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;

    const userUpdate = await client.query(
      'update "user" set name = $1, "updatedAt" = now() where id = $2',
      [name, session.user.id],
    );
    if (userUpdate.rowCount !== 1) {
      throw new Error("The signed-in user could not be found.");
    }

    await client.query(
      `insert into student_profile (user_id, study_class, exam)
       values ($1, $2, $3)
       on conflict (user_id) do update
         set study_class = excluded.study_class,
             exam = excluded.exam,
             updated_at = now()`,
      [session.user.id, payload.studyClass, payload.exam],
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return Response.json({ ok: true });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Failed to roll back onboarding profile update:", rollbackError);
      }
    }
    console.error("Failed to save onboarding profile:", error);
    return Response.json({ error: "Could not save your profile. Please try again." }, { status: 500 });
  } finally {
    client?.release();
  }
}
