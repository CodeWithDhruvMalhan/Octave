"use client";

import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useEffect, useRef, useState } from 'react';
import { summarize, type Outcome } from '@/lib/exam/score';
import { MISTAKES, type Attempt, type Mistake, type Note, type Paper, type Question } from '@/lib/exam/types';
import { getAttempt, listPapers, saveAttempt, savePaper } from '@/lib/exam/storage';
import { IconButton, Segmented } from './ui';
import { errorText, toast } from './ui';
import { loadAttempts, questionsFor, useAutosave } from './data';
import { answerText, duration, KeyEditor, QuestionImage } from './parts';

const OUTCOMES: Record<Outcome, string> = { correct: 'Correct', partial: 'Partly correct', wrong: 'Wrong', skipped: 'Skipped', ungraded: 'Not marked' };

type Show = 'all' | 'wrong' | 'skipped' | 'correct' | 'marked';

export default function Review({ id }: { id: string }) {
  const [data, setData] = useState<{ attempt: Attempt; papers: Paper[] } | null>(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [at, setAt] = useState(0);
  const latest = useRef<Attempt | null>(null);
  const viewer = useRef<HTMLElement>(null);
  const notes = useAutosave<Attempt>(saveAttempt);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await notes.flush();
        await loadAttempts();
        const [attempt, papers] = await Promise.all([getAttempt(id), listPapers()]);
        if (!alive) return;
        if (!attempt) return setError('This result no longer exists.');
        latest.current = attempt;
        setData({ attempt, papers });
      } catch (err) {
        if (alive) setError(errorText(err));
      }
    })();
    return () => void (alive = false);
  }, [id]);

  if (!data || data.attempt.submittedAt === null) {
    return (
      <div className="page">
        <p role="status">{error || (data ? 'This test is still running.' : 'Opening result…')}</p>
        {data && (
          <p>
            <Link className="xbtn primary" href={routes.test(id)}>
              Resume test
            </Link>
          </p>
        )}
        <Link href={routes.results}>All results</Link>
      </div>
    );
  }

  const { attempt, papers } = data;
  const questions = questionsFor(attempt.refs, papers);
  const s = summarize(attempt, questions);
  const outcome = (i: number): Outcome => (s.items[i]!.outcome === 'ungraded' && !attempt.responses[i]!.value.length ? 'skipped' : s.items[i]!.outcome);
  const matches: Record<Show, (i: number) => boolean> = {
    all: () => true,
    wrong: (i) => outcome(i) === 'wrong' || outcome(i) === 'partial',
    skipped: (i) => outcome(i) === 'skipped',
    correct: (i) => outcome(i) === 'correct',
    marked: (i) => attempt.responses[i]!.marked,
  };
  const indexes = attempt.refs.map((_, i) => i);
  const list = indexes.filter(matches[show]);
  // keep the open question in view even if an edit moves it out of the filter
  const current = at < attempt.refs.length ? at : 0;
  const position = list.indexOf(current);
  const question = questions[current];
  const response = attempt.responses[current]!;
  const grade = s.items[current]!;
  const paper = papers.find((p) => p.id === attempt.refs[current]!.paperId);
  const note = attempt.notes[current] ?? {};
  const retry = indexes.filter((i) => questions[i] && (matches.wrong(i) || matches.skipped(i))).length;
  const slowest = Math.max(1, ...attempt.responses.map((r) => r.ms));

  const open = (i: number, scroll = false) => {
    setAt(i);
    if (scroll) viewer.current?.scrollIntoView({ block: 'start' });
  };
  const filter = (next: Show) => {
    setShow(next);
    const first = indexes.find(matches[next]);
    if (first !== undefined && !matches[next](current)) setAt(first);
  };
  const step = (by: number) => {
    const next = position >= 0 ? list[position + by] : by > 0 ? list.find((i) => i > current) : [...list].reverse().find((i) => i < current);
    if (next !== undefined) setAt(next);
  };
  const annotate = (patch: Note) => {
    const next = { ...latest.current!, notes: { ...latest.current!.notes, [current]: { ...latest.current!.notes[current], ...patch } } };
    latest.current = next;
    setData({ attempt: next, papers });
    notes.queue(next);
  };
  const fixKey = async (next: Question) => {
    if (!paper) return;
    const changed = { ...paper, questions: paper.questions.map((q) => (q.id === next.id ? { ...next, unsure: false } : q)) };
    setData({ attempt: latest.current!, papers: papers.map((p) => (p.id === changed.id ? changed : p)) });
    try {
      await savePaper(changed);
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  const tags = (Object.keys(MISTAKES) as Mistake[]).map((tag) => ({ tag, list: indexes.filter((i) => attempt.notes[i]?.tag === tag) })).filter((t) => t.list.length);

  return (
    <div className="page review">
      <nav className="xsteps">
        <Link href={routes.results}>All results</Link>
      </nav>
      <header className="page-head">
        <h1>{attempt.title}</h1>
        <p>{new Date(attempt.startedAt).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</p>
      </header>

      <section className="scorecard">
        <div className="score">
          {s.max ? (
            <>
              <strong>{s.score}</strong>
              <span>out of {s.max}</span>
            </>
          ) : (
            <>
              <strong>{s.attempted}</strong>
              <span>of {s.total} answered</span>
            </>
          )}
        </div>
        <dl>
          {s.max > 0 && (
            <>
              <div>
                <dt>Correct</dt>
                <dd>{s.correct}</dd>
              </div>
              {s.partial > 0 && (
                <div>
                  <dt>Partly correct</dt>
                  <dd>{s.partial}</dd>
                </div>
              )}
              <div>
                <dt>Wrong</dt>
                <dd>{s.wrong}</dd>
              </div>
              <div>
                <dt>Accuracy</dt>
                <dd>{s.accuracy === null ? 'None' : `${s.accuracy}%`}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Skipped</dt>
            <dd>{indexes.filter(matches.skipped).length}</dd>
          </div>
          <div>
            <dt>Time used</dt>
            <dd>{duration(attempt.submittedAt! - attempt.writingAt > 0 ? attempt.submittedAt! - attempt.writingAt : 0)}</dd>
          </div>
        </dl>
      </section>
      {s.ungraded > 0 && (
        <p className="notice">
          {s.ungraded} {s.ungraded === 1 ? 'question has' : 'questions have'} no answer key, so {s.ungraded === 1 ? 'it is' : 'they are'} not marked. Add the correct answer under any question below and the score updates.
        </p>
      )}

      {s.sections.length > 1 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Section</th>
                <th>Marks</th>
                <th>Correct</th>
                <th>Wrong</th>
                <th>Skipped</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {s.sections.map((x) => (
                <tr key={x.name}>
                  <th>{x.name || 'Other'}</th>
                  <td>{x.max ? `${x.score} / ${x.max}` : '–'}</td>
                  <td>{x.correct + x.partial}</td>
                  <td>{x.wrong}</td>
                  <td>{x.skipped}</td>
                  <td>{duration(x.ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tags.length > 0 && (
        <section>
          <h2>Why marks were lost</h2>
          <ul className="tag-summary">
            {tags.map((t) => (
              <li key={t.tag}>
                <button type="button" className="xbtn small" onClick={() => (setShow('all'), open(t.list[0]!, true))}>
                  {MISTAKES[t.tag]}: {t.list.length}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row">
        {retry > 0 && (
          <Link className="xbtn primary" href={routes.retake(attempt.id)}>
            Practise {retry} wrong and skipped
          </Link>
        )}
        <Link className="xbtn" href={routes.retake(attempt.id, true)}>
          Take the whole test again
        </Link>
      </div>

      <section className="review-questions" ref={viewer}>
        <h2>Question by question</h2>
        <Segmented
          label="Show"
          value={show}
          onChange={filter}
          options={(['all', 'wrong', 'skipped', 'correct', 'marked'] as const).map((value) => ({
            value,
            label: `${{ all: 'All', wrong: 'Wrong', skipped: 'Skipped', correct: 'Correct', marked: 'Marked' }[value]} ${indexes.filter(matches[value]).length}`,
          }))}
        />
        <ol className="numbers">
          {list.map((i) => (
            <li key={i}>
              <button type="button" className={`dot ${outcome(i)}`} aria-current={i === current ? 'true' : undefined} aria-label={`Question ${i + 1}, ${OUTCOMES[outcome(i)]}`} onClick={() => open(i)}>
                {i + 1}
              </button>
            </li>
          ))}
        </ol>

        {!list.length ? (
          <p className="muted">No questions in this group.</p>
        ) : (
          <article className="review-one">
            <div className="exam-q-head">
              <h3>
                Question {current + 1}
                {question?.section ? `, ${question.section}` : ''}
              </h3>
              <span className={`verdict ${outcome(current)}`}>
                {OUTCOMES[outcome(current)]}
                {grade.max ? ` (${grade.marks > 0 ? '+' : ''}${grade.marks})` : ''}
              </span>
            </div>
            {question && paper ? (
              <>
                <QuestionImage key={current} image={question.image} width={question.width} alt={`Question ${current + 1}`} />
                <dl className="compare">
                  <div className={outcome(current)}>
                    <dt>Your answer</dt>
                    <dd>{answerText(question, response.value, paper.labels, 'Not answered')}</dd>
                  </div>
                  <div>
                    <dt>Correct answer</dt>
                    <dd>{answerText(question, question.answer, paper.labels, 'Not given')}</dd>
                  </div>
                  <div>
                    <dt>Time spent</dt>
                    <dd>
                      {duration(response.ms)}
                      <span className="time-bar">
                        <span style={{ width: `${(response.ms / slowest) * 100}%` }} />
                      </span>
                    </dd>
                  </div>
                </dl>
                <fieldset className="field">
                  <legend>{outcome(current) === 'correct' ? 'Add a tag' : 'What happened?'}</legend>
                  <div className="row">
                    {(Object.keys(MISTAKES) as Mistake[]).map((tag) => (
                      <button key={tag} type="button" className="xbtn small xchip" aria-pressed={note.tag === tag} onClick={() => annotate({ tag: note.tag === tag ? undefined : tag })}>
                        {MISTAKES[tag]}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="field">
                  <span>Note to yourself</span>
                  <textarea key={current} rows={2} maxLength={600} value={note.note ?? ''} placeholder="What will you do differently next time?" onChange={(e) => annotate({ note: e.target.value })} />
                </label>
                <details className="xfine" key={`key-${current}`} open={!question.answer.length}>
                  <summary>{question.answer.length ? 'The correct answer is wrong? Change it' : 'Add the correct answer'}</summary>
                  <KeyEditor question={question} labels={paper.labels} name={`question ${current + 1}`} onChange={fixKey} />
                </details>
              </>
            ) : (
              <p>This question was removed from its paper.</p>
            )}
            <div className="pager">
              <IconButton icon="left" label="Previous question" onClick={() => step(-1)} disabled={position === 0} />
              <span>{position >= 0 ? `${position + 1} of ${list.length}` : `${list.length} in this group`}</span>
              <IconButton icon="right" label="Next question" onClick={() => step(1)} disabled={position === list.length - 1} />
            </div>
          </article>
        )}
      </section>
    </div>
  );
}
