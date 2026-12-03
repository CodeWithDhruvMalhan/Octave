"use client";

/** The computer based test itself. Opened as #/exam?id=… */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { parseNumber } from '@/lib/exam/keys';
import { openQuestion, phase, resume, setValue, spend, startWriting, submit, timeLeft, toggleMark } from '@/lib/exam/session';
import { LETTERS, type Attempt, type Paper, type Question, type Response } from '@/lib/exam/types';
import { getAttempt, listPapers, saveAttempt } from '@/lib/exam/storage';
import { IconButton } from './ui';
import { Icon } from './ui';
import { errorText, toast } from './ui';
import { questionsFor } from './data';
import { clock, optionName, QuestionImage } from './parts';

interface Loaded {
  attempt: Attempt;
  questions: (Question | undefined)[];
  labels: Paper['labels'][];
}

const status = (r: Response) => (r.marked ? (r.value.length ? 'marked answered' : 'marked') : r.value.length ? 'answered' : r.visited ? 'missed' : 'unseen');

const STATUS_NAMES: [string, string][] = [
  ['answered', 'Answered'],
  ['missed', 'Not answered'],
  ['unseen', 'Not visited'],
  ['marked', 'Marked for review'],
  ['marked answered', 'Answered and marked'],
];

export default function Runner({ id }: { id: string }) {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [asking, setAsking] = useState(false);
  const [palette, setPalette] = useState(false);
  // how long the open question has been on screen, for the optional "you are stuck" alert
  const stay = useRef({ index: -1, since: Date.now() });
  const [stuck, setStuck] = useState(false);
  const live = useRef<Attempt | null>(null);
  const questionTop = useRef<HTMLDivElement>(null);

  const keep = (attempt: Attempt) => {
    live.current = attempt;
    setData((d) => d && { ...d, attempt });
    saveAttempt(attempt).catch((err) => toast(errorText(err), 'error'));
  };
  const apply = (step: (a: Attempt, now: number) => Attempt) => {
    const a = live.current;
    if (!a) return;
    const t = Date.now();
    setNow(t);
    const next = step(a, t);
    if (next !== a) keep(next);
  };
  const finish = async (timeUp: boolean) => {
    const a = live.current;
    if (!a) return;
    live.current = null;
    try {
      await saveAttempt(submit(a, Date.now()));
      toast(timeUp ? 'Time is up. Your test was submitted.' : 'Test submitted');
      router.replace(routes.result(a.id));
    } catch (err) {
      live.current = a;
      toast(errorText(err), 'error');
    }
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [attempt, papers] = await Promise.all([getAttempt(id), listPapers()]);
        if (!alive) return;
        if (!attempt) return setError('This test no longer exists.');
        if (attempt.submittedAt !== null) return router.replace(routes.result(id));
        live.current = resume(attempt, Date.now());
        const labels = attempt.refs.map((r) => papers.find((p) => p.id === r.paperId)?.labels ?? 'letters');
        setNow(Date.now());
        setData({ attempt: live.current, questions: questionsFor(attempt.refs, papers), labels });
      } catch (err) {
        if (alive) setError(errorText(err));
      }
    })();
    let lock: { release(): Promise<void> } | undefined;
    // keep the screen on during the test
    const wake = () => {
      const api = (navigator as { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (!document.hidden) api?.request('screen').then((l) => (alive ? (lock = l) : void l.release()), () => undefined);
    };
    const visibility = () => {
      apply(spend);
      wake();
    };
    wake();
    document.addEventListener('visibilitychange', visibility);
    document.body.classList.add('exam-open');
    return () => {
      alive = false;
      // leaving the screen saves the time spent so far
      if (live.current) saveAttempt(spend(live.current, Date.now())).catch(() => undefined);
      live.current = null;
      void lock?.release().catch(() => undefined);
      document.removeEventListener('visibilitychange', visibility);
      document.body.classList.remove('exam-open');
    };
  }, [id]);

  useEffect(() => {
    let last = '';
    let saved = Date.now();
    const timer = setInterval(() => {
      const a = live.current;
      if (!a) return;
      const t = Date.now();
      setNow(t);
      const p = phase(a, t);
      if (p === 'over') return void finish(true);
      const limit = (a.config.stayAlertMinutes ?? 0) * 60_000;
      if (stay.current.index !== a.current || p !== 'writing') {
        stay.current = { index: a.current, since: t };
        setStuck(false);
      } else if (limit > 0 && t - stay.current.since >= limit) setStuck(true);
      if ((last === 'reading' && p === 'writing') || t - saved > 15_000) {
        saved = t;
        apply(spend);
      }
      last = p;
    }, 250);
    return () => clearInterval(timer);
  }, []);

  const current = data?.attempt.current ?? 0;
  useEffect(() => {
    // braces matter: newer browsers return a promise from scrollTo
    questionTop.current?.scrollTo(0, 0);
  }, [current]);

  const question = data?.questions[current];
  const choose = (letter: string) => {
    const a = live.current;
    if (!a || !question || question.type === 'numeric') return;
    const value = a.responses[a.current]!.value;
    const has = value.includes(letter);
    const next = question.type === 'multiple' ? (has ? value.filter((v) => v !== letter) : [...value, letter].sort()) : has ? [] : [letter];
    apply((x, t) => setValue(x, next, t));
  };
  const open = (index: number) => {
    apply((a, t) => openQuestion(a, index, t));
    setPalette(false);
  };

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || asking || (e.target as HTMLElement).closest('input, textarea, select, .q-scroll')) return;
      const a = live.current;
      if (!a || !question) return;
      if (e.key === 'ArrowRight') open(a.current + 1);
      else if (e.key === 'ArrowLeft') open(a.current - 1);
      else {
        const i = /^[1-5]$/.test(e.key) ? Number(e.key) - 1 : LETTERS.indexOf(e.key.toUpperCase() as 'A');
        if (i >= 0 && i < question.options) choose(LETTERS[i]!);
      }
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });

  if (error || !data) {
    return (
      <div className="exam plain">
        <p role="status">{error || 'Opening your test…'}</p>
        {error && (
          <Link className="xbtn" href={routes.results}>
            See all tests
          </Link>
        )}
      </div>
    );
  }

  const { attempt, questions, labels } = data;
  const reading = now < attempt.writingAt;
  const left = timeLeft(attempt, now);
  const response = attempt.responses[current]!;
  const count = attempt.responses.length;
  const sections = [...new Set(questions.map((q) => q?.section ?? ''))].filter(Boolean);
  const total = (name: string) => attempt.responses.filter((r) => status(r) === name).length;
  const { marking } = attempt.config;
  const penalty = question?.type === 'numeric' ? marking.numericWrong : marking.wrong;

  return (
    <div className="exam">
      <header className="exam-bar">
        <IconButton icon="left" label="Leave the test screen. The clock keeps running." onClick={() => router.push(routes.papers)} />
        <h1>{attempt.title}</h1>
        <div className={`exam-clock${reading ? ' reading' : left < 5 * 60_000 ? ' low' : ''}`} role="timer">
          <small>{reading ? 'Reading time' : 'Time left'}</small>
          <strong>{clock(left)}</strong>
        </div>
        {reading ? (
          <button type="button" className="xbtn small start" onClick={() => apply(startWriting)}>
            Start answering
          </button>
        ) : (
          <button type="button" className="xbtn small start" onClick={() => setAsking(true)}>
            Submit test
          </button>
        )}
      </header>

      <div className="exam-body">
        <div className="exam-question" ref={questionTop}>
          {stuck && !reading && (
            <div className="notice stuck" role="alert">
              <p>
                You have spent {attempt.config.stayAlertMinutes} minutes on this question. Mark it for review and move on, then come back if time is left.
              </p>
              <div className="row">
                <button
                  type="button"
                  className="xbtn small primary"
                  onClick={() => {
                    if (!response.marked) apply((a, t) => toggleMark(a, t));
                    open(Math.min(count - 1, current + 1));
                  }}
                >
                  Mark for review and go to next
                </button>
                <button
                  type="button"
                  className="xbtn small"
                  onClick={() => {
                    stay.current = { index: current, since: Date.now() };
                    setStuck(false);
                  }}
                >
                  Keep working
                </button>
              </div>
            </div>
          )}
          {reading && <p className="notice">Reading time: look through the questions. Answers unlock when it ends, or when you choose Start answering.</p>}
          {sections.length > 1 && (
            <nav className="segmented" aria-label="Sections">
              {sections.map((s) => (
                <button key={s} type="button" aria-pressed={question?.section === s} onClick={() => open(questions.findIndex((q) => q?.section === s))}>
                  {s}
                </button>
              ))}
            </nav>
          )}
          <div className="exam-q-head">
            <h2>
              Question {current + 1} of {count}
            </h2>
            {question && (
              <span className="muted">
                +{marking.correct}
                {penalty ? ` / −${penalty}` : ''}
              </span>
            )}
          </div>
          {question ? (
            <>
              <QuestionImage key={`${current}`} image={question.image} width={question.width} alt={question.text ? `Question ${current + 1}: ${question.text}` : `Question ${current + 1}, shown as printed on the paper`} />
              <div className="answer">
                {question.type === 'numeric' ? (
                  <NumericAnswer key={current} value={response.value[0] ?? ''} disabled={reading} onChange={(v) => apply((a, t) => setValue(a, v, t))} />
                ) : (
                  <fieldset disabled={reading}>
                    <legend>{question.type === 'multiple' ? 'Choose every correct option' : 'Choose one option'}</legend>
                    <div className="options-row">
                      {LETTERS.slice(0, question.options).map((l) => (
                        <button key={l} type="button" className={question.type === 'multiple' ? 'square' : ''} aria-pressed={response.value.includes(l)} onClick={() => choose(l)}>
                          {optionName(l, labels[current]!)}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>
            </>
          ) : (
            <p>This question was removed from its paper.</p>
          )}
        </div>

        <aside className={`palette${palette ? ' open' : ''}`} aria-label="All questions">
          <div className="palette-head">
            <h2>All questions</h2>
            <IconButton icon="close" label="Close" onClick={() => setPalette(false)} />
          </div>
          <ul className="legend">
            {STATUS_NAMES.map(([key, name]) => (
              <li key={key}>
                <span className={`dot ${key}`}>{total(key)}</span>
                {name}
              </li>
            ))}
          </ul>
          <ol className="numbers">
            {attempt.responses.map((r, i) => (
              <li key={i}>
                <button
                  type="button"
                  className={`dot ${status(r)}`}
                  aria-current={i === current ? 'true' : undefined}
                  aria-label={`Question ${i + 1}, ${STATUS_NAMES.find(([k]) => k === status(r))![1]}`}
                  onClick={() => open(i)}
                >
                  {i + 1}
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <footer className="exam-foot">
        <button type="button" className="xbtn" onClick={() => open(current - 1)} disabled={current === 0} aria-label="Previous question">
          <Icon name="left" size={18} />
          <span className="wide-only">Previous</span>
        </button>
        <button type="button" className="xbtn" aria-pressed={response.marked} onClick={() => apply(toggleMark)}>
          <Icon name="flag" size={18} />
          {response.marked ? 'Marked' : 'Mark'}
        </button>
        <button type="button" className="xbtn" onClick={() => apply((a, t) => setValue(a, [], t))} disabled={reading || !response.value.length}>
          Clear
        </button>
        <button type="button" className="xbtn narrow-only" aria-expanded={palette} onClick={() => setPalette(!palette)}>
          <Icon name="grid" size={18} />
          <span className="sr">All questions</span>
        </button>
        <button type="button" className="xbtn primary next" onClick={() => (current < count - 1 ? open(current + 1) : setPalette(true))}>
          {current < count - 1 ? 'Next' : 'Review all'}
          <Icon name="right" size={18} />
        </button>
      </footer>

      {asking && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="submit-title" onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
          <div>
            <h2 id="submit-title">Submit this test?</h2>
            <p>You cannot change answers after submitting. {clock(left)} is left.</p>
            <ul className="legend">
              {STATUS_NAMES.map(([key, name]) => (
                <li key={key}>
                  <span className={`dot ${key}`}>{total(key)}</span>
                  {name}
                </li>
              ))}
            </ul>
            <div className="row">
              <button type="button" className="xbtn" autoFocus onClick={() => setAsking(false)}>
                Keep working
              </button>
              <button type="button" className="xbtn primary" onClick={() => void finish(false)}>
                Submit test
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NumericAnswer({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value);
  // "Clear" empties the box
  useEffect(() => {
    if (!value && parseNumber(text) !== null) setText('');
  }, [value]);
  const update = (next: string) => {
    if (!/^-?\d*\.?\d*$/.test(next)) return;
    setText(next);
    onChange(parseNumber(next) === null ? [] : [next]);
  };
  return (
    <div className="numeric-answer">
      <label className="field">
        <span>Type your answer</span>
        <input type="text" inputMode="decimal" autoComplete="off" maxLength={14} disabled={disabled} value={text} onChange={(e) => update(e.target.value.replace(',', '.'))} />
      </label>
      <button type="button" className="xbtn" disabled={disabled} onClick={() => update(text.startsWith('-') ? text.slice(1) : `-${text}`)} aria-label="Change plus or minus">
        ±
      </button>
    </div>
  );
}
