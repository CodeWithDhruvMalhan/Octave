"use client";

/** Pieces used on several Exam Studio screens. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useEffect, useState } from 'react';
import { parseNumericKey } from '@/lib/exam/keys';
import { timeLeft } from '@/lib/exam/session';
import { LETTERS, PRESETS, type ExamConfig, type Key, type Marking, type Paper, type QType, type Question } from '@/lib/exam/types';
import { IconButton, Toggle } from './ui';
import { loadAttempts, useData } from './data';
import { parseRich } from '@/lib/exam/maths';
import { Rich } from './MathText';

export const optionName = (letter: string, labels: Paper['labels']) =>
  labels === 'numbers' ? String(LETTERS.indexOf(letter as 'A') + 1) : letter;

export function answerText(key: Pick<Key, 'type'>, value: string[], labels: Paper['labels'], none: string) {
  if (!value.length) return none;
  if (value[0] === '*') return 'Everyone gets the marks';
  if (key.type === 'numeric') return value.map((v) => v.replace('..', ' to ')).join(' or ');
  return value.map((v) => optionName(v, labels)).join(', ');
}

/** 1:05:09 or 14:59 */
export function clock(ms: number) {
  const s = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

export function duration(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function useBlobUrl(blob: Blob | undefined) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) return setUrl('');
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

const ZOOMS = [1, 1.4, 1.8, 2.4, 3.2];

/** The question as printed, with zoom. Wide diagrams scroll sideways. */
const ZOOM_KEY = 'studyforge-exam-zoom';

function savedZoom() {
  try {
    const saved = Number(localStorage.getItem(ZOOM_KEY));
    return ZOOMS[saved] ? saved : 0;
  } catch {
    return 0;
  }
}

export function QuestionImage({ image, width, alt }: { image: Blob; width: number; alt: string }) {
  const url = useBlobUrl(image);
  const [zoom, setZoomState] = useState(savedZoom);
  // the chosen size stays for the next question, which matters on small screens
  const setZoom = (next: number) => {
    setZoomState(next);
    try {
      localStorage.setItem(ZOOM_KEY, String(next));
    } catch {}
  };
  return (
    <figure className="q-image">
      <div className="q-zoom">
        <IconButton icon="minus" label="Zoom out" onClick={() => setZoom(zoom - 1)} disabled={zoom === 0} />
        <span>{Math.round(ZOOMS[zoom]! * 100)}%</span>
        <IconButton icon="plus" label="Zoom in" onClick={() => setZoom(zoom + 1)} disabled={zoom === ZOOMS.length - 1} />
      </div>
      <div className="q-scroll" tabIndex={0}>
        {url && <img src={url} alt={alt} style={{ width: `${ZOOMS[zoom]! * 100}%`, maxWidth: `${width * ZOOMS[zoom]!}px` }} onDoubleClick={() => setZoom(zoom ? 0 : 2)} />}
      </div>
    </figure>
  );
}

function Figure({ image, width }: { image: Blob; width: number }) {
  const url = useBlobUrl(image);
  return url ? <img src={url} alt="Diagram for this question" style={{ maxWidth: `min(100%, ${width}px)` }} /> : null;
}

/**
 * The question as real text with its diagrams. Falls back to the picture of the printed question when there
 * is no text or its options do not match the type; the student can also switch to the original.
 */
export function QuestionView({ question, labels, alt }: { question: Question; labels: Paper['labels']; alt: string }) {
  const [original, setOriginal] = useState(false);
  const stem = question.text ? parseRich(question.text) : null;
  const choices = (question.choices ?? []).map(parseRich);
  const count = question.type === 'numeric' ? 0 : question.options;
  const usable = stem && choices.length === count;
  const undrawn = [...(stem ?? []), ...choices.flat()].some((p) => typeof p === 'object' && p !== null && 'source' in p);
  const picture = <QuestionImage image={question.image} width={question.width} alt={alt} />;
  if (!usable) return picture;
  return (
    <div className="q-view">
      <button type="button" className="xbtn small" aria-pressed={original} onClick={() => setOriginal(!original)}>
        {original ? 'Show as text' : 'Show original'}
      </button>
      {original ? (
        picture
      ) : (
        <div className="q-text">
          {undrawn && <small className="muted">Part of the maths is shown as typed code. Use “Show original” to see it as printed.</small>}
          <Rich parts={stem} />
          {question.figures?.map((f, i) => <Figure key={i} image={f.image} width={f.width} />)}
          {choices.length > 0 && (
            <ul>
              {choices.map((c, i) => (
                <li key={i}>
                  <strong>({optionName(LETTERS[i]!, labels)})</strong>
                  <Rich parts={c} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** A number box that lets you clear it while typing. */
export function Num({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode={step < 1 ? 'decimal' : 'numeric'}
        min={min}
        max={max}
        step={step < 1 ? 'any' : step}
        value={draft ?? String(value)}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value !== '' && v >= min && v <= max) onChange(step < 1 ? v : Math.round(v));
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

export function SetupFields({ config, onChange, numeric, multiple }: { config: ExamConfig; onChange: (c: ExamConfig) => void; numeric: boolean; multiple: boolean }) {
  const mark = (patch: Partial<Marking>) => onChange({ ...config, marking: { ...config.marking, ...patch } });
  const same = (a: ExamConfig) => a.minutes === config.minutes && JSON.stringify(a.marking) === JSON.stringify(config.marking);
  const reading = config.readingMinutes > 0;
  const stay = config.stayAlertMinutes ?? 0;
  // JEE and NEET share their numbers, so remember which one was chosen
  const [picked, setPicked] = useState('');
  const active = PRESETS.find((p) => p.id === picked && same(p.config)) ?? PRESETS.find((p) => same(p.config));
  return (
    <>
      <section className="xcard">
        <h2>Time</h2>
        <fieldset className="field">
          <legend>Fill in from a common pattern</legend>
          <div className="presets wide">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={active?.id === p.id}
                onClick={() => {
                  setPicked(p.id);
                  onChange({ ...p.config, readingMinutes: config.readingMinutes, stayAlertMinutes: config.stayAlertMinutes });
                }}
              >
                <strong>{p.name}</strong>
                <span>
                  {p.config.minutes} min, +{p.config.marking.correct}
                  {p.config.marking.wrong ? ` and −${p.config.marking.wrong}` : ', no negative marks'}
                </span>
              </button>
            ))}
          </div>
          <small className="muted">Exam patterns change, so check them against your exam notice.</small>
        </fieldset>
        <div className="pair">
          <Num label="Exam time in minutes" value={config.minutes} min={1} max={600} onChange={(minutes) => onChange({ ...config, minutes })} />
        </div>
        <Toggle label="Add reading time before the exam" checked={reading} onChange={(on) => onChange({ ...config, readingMinutes: on ? 15 : 0 })} />
        {reading && (
          <div className="pair">
            <Num label="Reading time in minutes" value={config.readingMinutes} min={1} max={60} onChange={(readingMinutes) => onChange({ ...config, readingMinutes })} />
            <div className="row">
              {[10, 15, 20].map((m) => (
                <button key={m} type="button" className="xbtn small" aria-pressed={config.readingMinutes === m} onClick={() => onChange({ ...config, readingMinutes: m })}>
                  {m} min
                </button>
              ))}
            </div>
          </div>
        )}
        <Toggle label="Alert me if I stay too long on one question" checked={stay > 0} onChange={(on) => onChange({ ...config, stayAlertMinutes: on ? 3 : 0 })} />
        {stay > 0 && (
          <div className="pair">
            <Num label="Alert after (minutes on one question)" value={stay} min={1} max={30} onChange={(stayAlertMinutes) => onChange({ ...config, stayAlertMinutes })} />
            <div className="row">
              {[2, 3, 5].map((m) => (
                <button key={m} type="button" className="xbtn small" aria-pressed={stay === m} onClick={() => onChange({ ...config, stayAlertMinutes: m })}>
                  {m} min
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="muted">
          {reading
            ? `You can read every question for ${config.readingMinutes} minutes with answers locked. You may start answering earlier. The ${config.minutes} minute exam clock starts after that.`
            : 'The exam clock starts as soon as you begin.'}
        </p>
      </section>
      <section className="xcard">
        <h2>Marks</h2>
        <div className="pair">
          <Num label="For a correct answer" value={config.marking.correct} min={0} max={100} step={0.01} onChange={(correct) => mark({ correct })} />
          <Num label="Taken away if wrong" value={config.marking.wrong} min={0} max={100} step={0.01} onChange={(wrong) => mark({ wrong })} />
          {numeric && <Num label="Taken away for a wrong number answer" value={config.marking.numericWrong} min={0} max={100} step={0.01} onChange={(numericWrong) => mark({ numericWrong })} />}
        </div>
        {multiple && <Toggle label="Give part marks (1 per correct option) when no wrong option is chosen" checked={config.marking.partial} onChange={(partial) => mark({ partial })} />}
      </section>
    </>
  );
}

const TYPES: { value: QType; label: string }[] = [
  { value: 'single', label: 'One option' },
  { value: 'multiple', label: 'Several options' },
  { value: 'numeric', label: 'Number' },
];

function NumericKey({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value.join(', ').replaceAll('..', ' to ');
  return (
    <input
      type="text"
      className="numeric-key"
      aria-label={label}
      placeholder="e.g. 2.5 or 2 to 3"
      value={shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onChange(parseNumericKey(draft));
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** Edits the type and correct answer of one question. */
export function KeyEditor<T extends Key>({ question, labels, name, onChange }: { question: T; labels: Paper['labels']; name: string; onChange: (q: T) => void }) {
  const bonus = question.answer[0] === '*';
  const pick = (letter: string) => {
    const has = question.answer.includes(letter);
    const answer =
      question.type === 'multiple'
        ? has ? question.answer.filter((a) => a !== letter) : [...question.answer.filter((a) => a !== '*'), letter].sort()
        : has ? [] : [letter];
    onChange({ ...question, answer });
  };
  return (
    <div className="key-editor">
      <select
        aria-label={`Type of ${name}`}
        value={question.type}
        onChange={(e) => {
          const type = e.target.value as QType;
          const keep = question.type !== 'numeric' && type !== 'numeric';
          const answer = keep ? (type === 'single' ? question.answer.slice(0, 1) : question.answer) : [];
          onChange({ ...question, type, answer });
        }}
      >
        {TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
      {question.type === 'numeric' ? (
        <NumericKey label={`Correct answer of ${name}`} value={bonus ? [] : question.answer} onChange={(answer) => onChange({ ...question, answer })} />
      ) : (
        <span className="bubbles" role="group" aria-label={`Correct answer of ${name}`}>
          {LETTERS.slice(0, question.options).map((l) => (
            <button key={l} type="button" aria-pressed={question.answer.includes(l)} onClick={() => pick(l)}>
              {optionName(l, labels)}
            </button>
          ))}
        </span>
      )}
      <label className="toggle small-toggle">
        <input type="checkbox" checked={bonus} onChange={(e) => onChange({ ...question, answer: e.target.checked ? ['*'] : [] })} />
        <span>Bonus</span>
      </label>
    </div>
  );
}

/** Shown wherever a test is still running. */
export function ResumeBanner() {
  const { data } = useData(loadAttempts, 'resume');
  const running = data?.find((a) => a.submittedAt === null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!running || now >= running.endsAt) return null;
  return (
    <div className="resume">
      <span>
        <strong>{running.title}</strong> is in progress. {now < running.writingAt ? 'Reading time' : 'Time'} left: {clock(timeLeft(running, now))}
      </span>
      <Link className="xbtn primary" href={routes.test(running.id)}>
        Resume test
      </Link>
    </div>
  );
}
