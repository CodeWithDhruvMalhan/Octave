/**
 * The running exam. The clock follows real time, so closing the app does not
 * pause it. Pure functions: pass the current time in, get a new attempt back.
 */
import type { Attempt, ExamConfig, Ref, Response } from './types';

export type Phase = 'reading' | 'writing' | 'over' | 'done';

export function newAttempt(o: { id: string; title: string; kind: Attempt['kind']; refs: Ref[]; config: ExamConfig }, now: number): Attempt {
  const writingAt = now + o.config.readingMinutes * 60_000;
  return {
    ...o,
    startedAt: now,
    writingAt,
    endsAt: writingAt + o.config.minutes * 60_000,
    submittedAt: null,
    since: now,
    current: 0,
    responses: o.refs.map((_, i) => ({ value: [], marked: false, visited: i === 0 && writingAt === now, ms: 0 })),
    notes: {},
  };
}

export function phase(a: Attempt, now: number): Phase {
  if (a.submittedAt !== null) return 'done';
  if (now >= a.endsAt) return 'over';
  return now < a.writingAt ? 'reading' : 'writing';
}

/** Time left in the current phase. */
export const timeLeft = (a: Attempt, now: number) => Math.max(0, (now < a.writingAt ? a.writingAt : a.endsAt) - now);

const change = (a: Attempt, index: number, patch: Partial<Response>): Attempt => ({
  ...a,
  responses: a.responses.map((r, i) => (i === index ? { ...r, ...patch } : r)),
});

/** Adds the time since the last step to the current question. Reading time is not counted. */
export function spend(a: Attempt, now: number): Attempt {
  if (a.submittedAt !== null) return a;
  const from = Math.max(a.since, a.writingAt);
  const to = Math.min(now, a.endsAt);
  const r = a.responses[a.current]!;
  if (to < from || now < a.writingAt) return { ...a, since: now };
  return { ...change(a, a.current, { ms: r.ms + (to - from), visited: true }), since: now };
}

/** Ends reading time early. */
export function startWriting(a: Attempt, now: number): Attempt {
  if (phase(a, now) !== 'reading') return a;
  return change({ ...a, writingAt: now, endsAt: now + a.config.minutes * 60_000, since: now }, a.current, { visited: true });
}

export function openQuestion(a: Attempt, index: number, now: number): Attempt {
  if (index < 0 || index >= a.responses.length || a.submittedAt !== null) return a;
  const next = { ...spend(a, now), current: index };
  return phase(a, now) === 'writing' ? change(next, index, { visited: true }) : next;
}

/** Answers are accepted only while the exam clock runs. */
export function setValue(a: Attempt, value: string[], now: number): Attempt {
  return phase(a, now) === 'writing' ? change(spend(a, now), a.current, { value }) : a;
}

export function toggleMark(a: Attempt, now: number): Attempt {
  const p = phase(a, now);
  if (p === 'done' || p === 'over') return a;
  return change(a, a.current, { marked: !a.responses[a.current]!.marked });
}

/** Call after reloading, so time away is not charged to one question. */
export const resume = (a: Attempt, now: number): Attempt => ({ ...a, since: now });

export function submit(a: Attempt, now: number): Attempt {
  if (a.submittedAt !== null) return a;
  const end = Math.min(now, a.endsAt);
  return { ...spend(a, end), submittedAt: end };
}
