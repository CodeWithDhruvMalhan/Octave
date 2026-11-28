import { pool } from "./db";
import { TRIAL_HOURS } from "./auth-shared";

export type Access =
  | { state: "subscribed"; plan: string; until: Date | null }
  | { state: "trial"; endsAt: Date }
  | { state: "expired" };

// Looks in the database, so it gives the same answer on every login and every device.
export async function getAccess(userId: string, createdAt: Date | string): Promise<Access> {
  try {
    const { rows } = await pool.query(
      `select plan, current_period_end
         from subscription
        where user_id = $1
          and status = 'active'
          and (current_period_end is null or current_period_end > now())
        order by current_period_end desc nulls first
        limit 1`,
      [userId],
    );
    if (rows[0]) {
      return { state: "subscribed", plan: rows[0].plan, until: rows[0].current_period_end };
    }
  } catch (e) {
    // 42P01 = the subscription table has not been created yet
    if ((e as { code?: string }).code !== "42P01") throw e;
  }

  const endsAt = new Date(new Date(createdAt).getTime() + TRIAL_HOURS * 3600 * 1000);
  return endsAt.getTime() > Date.now() ? { state: "trial", endsAt } : { state: "expired" };
}
