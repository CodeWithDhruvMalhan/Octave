"use client";

/** Past tests, and the review of one test. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useState } from 'react';
import { summarize } from '@/lib/exam/score';
import { deleteAttempt } from '@/lib/exam/storage';
import { IconButton, ToolPage } from './ui';
import { errorText, toast } from './ui';
import { loadLibrary, questionsFor, useData } from './data';
import { duration, ResumeBanner } from './parts';

export default function ResultsList() {
  const { data, error, reload } = useData(loadLibrary, 'results');
  const [confirming, setConfirming] = useState<string | null>(null);
  const done = data?.attempts.filter((a) => a.submittedAt !== null);

  return (
    <ToolPage title="Test results" blurb="Open a test to see what went right and wrong.">
      <ResumeBanner />
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Opening results…</p>}
      {done && !done.length && (
        <div className="empty">
          <p>
            No finished tests yet. <Link href={routes.papers}>Add a question paper</Link> to take your first one.
          </p>
        </div>
      )}
      <ul className="shelf papers">
        {done?.map((a) => {
          const s = summarize(a, questionsFor(a.refs, data!.papers));
          return (
            <li key={a.id}>
              <div className="meta">
                <strong>{a.title}</strong>
                <span className="muted">
                  {new Date(a.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. {s.attempted} of {s.total} answered in {duration(s.ms)}.
                </span>
              </div>
              <span className="score-chip">{s.max ? `${s.score} / ${s.max}` : 'Not marked'}</span>
              <span className="actions">
                <Link className="xbtn small primary" href={routes.result(a.id)}>
                  Review
                </Link>
                {confirming === a.id ? (
                  <button type="button" className="xbtn small danger" autoFocus onBlur={() => setConfirming(null)} onClick={() => deleteAttempt(a.id).then(reload, (e) => toast(errorText(e), 'error'))}>
                    Delete result
                  </button>
                ) : (
                  <IconButton icon="trash" label={`Delete the result of ${a.title}`} onClick={() => setConfirming(a.id)} />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </ToolPage>
  );
}
