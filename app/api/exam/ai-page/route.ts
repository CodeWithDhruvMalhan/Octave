/**
 * Reads one page of a paper with an AI vision model. The browser only calls this when its own reader is
 * unsure, one page per request, so requests are small, can run in parallel and can be retried on their own.
 */
import { getSession } from "@/lib/session";
import { getAccess } from "@/lib/subscription";
import { AI_ROLES, parseAiPage } from "@/lib/exam/ai/parse";
import { PROMPT } from "@/lib/exam/ai/prompt";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
/** about 2.2 MB of picture */
const MAX_BASE64 = 3_000_000;
/** pages per user per minute and per day, counted by each server instance */
const PER_MINUTE = Number(process.env.EXAM_AI_PAGES_PER_MINUTE) || 90;
const PER_DAY = Number(process.env.EXAM_AI_PAGES_PER_DAY) || 600;

const usage = new Map<string, { minute: number[]; day: number; dayStart: number }>();

/** Returns seconds to wait, or 0 when the page may go ahead. */
function throttle(user: string, now = Date.now()): number {
  const u = usage.get(user) ?? { minute: [], day: 0, dayStart: now };
  if (now - u.dayStart > 86_400_000) Object.assign(u, { day: 0, dayStart: now });
  u.minute = u.minute.filter((t) => now - t < 60_000);
  usage.set(user, u);
  if (usage.size > 5000) for (const [k, v] of usage) if (now - v.dayStart > 86_400_000) usage.delete(k);
  if (u.day >= PER_DAY) return 3600;
  if (u.minute.length >= PER_MINUTE) return Math.max(1, Math.ceil((60_000 - (now - u.minute[0]!)) / 1000));
  u.minute.push(now);
  u.day++;
  return 0;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  const access = await getAccess(session.user.id, session.user.createdAt);
  if (access.state === "expired") return Response.json({ error: "Your trial has ended." }, { status: 402 });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return Response.json({ error: "AI reading is not set up.", code: "not_configured" }, { status: 503 });

  let image: unknown;
  try {
    image = ((await request.json()) as { image?: unknown }).image;
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof image !== "string" || image.length < 100 || image.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(image)) {
    return Response.json({ error: "Send one page picture as base64 JPEG." }, { status: 400 });
  }

  const wait = throttle(session.user.id);
  if (wait) return Response.json({ error: "Too many pages. Try again shortly.", code: "rate_limited" }, { status: 429, headers: { "Retry-After": String(wait) } });

  let upstream: Response;
  try {
    upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: PROMPT }, { inlineData: { mimeType: "image/jpeg", data: image } }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              role: { type: "STRING", enum: AI_ROLES },
              questions: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    num: { type: "INTEGER" },
                    box_2d: { type: "ARRAY", items: { type: "INTEGER" } },
                    type: { type: "STRING", enum: ["single", "multiple", "numeric"] },
                    options: { type: "INTEGER" },
                    section: { type: "STRING" },
                    text: { type: "STRING" },
                    choices: { type: "ARRAY", items: { type: "STRING" } },
                    figures: { type: "ARRAY", items: { type: "OBJECT", properties: { box_2d: { type: "ARRAY", items: { type: "INTEGER" } } }, required: ["box_2d"] } },
                    complete: { type: "BOOLEAN" },
                    answer: { type: "STRING" },
                  },
                  required: ["num", "box_2d"],
                },
              },
              continued: {
                type: "OBJECT",
                properties: {
                  text: { type: "STRING" },
                  choices: { type: "ARRAY", items: { type: "STRING" } },
                  figures: { type: "ARRAY", items: { type: "OBJECT", properties: { box_2d: { type: "ARRAY", items: { type: "INTEGER" } } }, required: ["box_2d"] } },
                },
              },
              key: {
                type: "ARRAY",
                items: { type: "OBJECT", properties: { num: { type: "INTEGER" }, answer: { type: "STRING" } }, required: ["num", "answer"] },
              },
            },
            required: ["role", "questions", "key"],
          },
        },
      }),
    });
  } catch {
    return Response.json({ error: "The AI service did not answer in time.", code: "busy" }, { status: 503, headers: { "Retry-After": "3" } });
  }

  if (!upstream.ok) {
    // 429 and 5xx are the provider being busy and are worth retrying; the rest is a setup problem
    const busy = upstream.status === 429 || upstream.status >= 500;
    console.error("exam ai-page upstream", upstream.status);
    return Response.json(
      busy ? { error: "The AI service is busy.", code: "busy" } : { error: "AI reading is not set up correctly.", code: "not_configured" },
      busy ? { status: 503, headers: { "Retry-After": upstream.headers.get("retry-after") || "4" } } : { status: 503 },
    );
  }

  const body = (await upstream.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  const page = parseAiPage((body?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join(""));
  if (!page) return Response.json({ error: "The page could not be read.", code: "unreadable" }, { status: 502 });
  return Response.json(page);
}
