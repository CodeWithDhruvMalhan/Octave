"use client";

/** Confirm the answer key that was read, or type it in. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { applyAnswer, parseTypedKey } from '@/lib/exam/keys';
import type { Paper, PaperPages, QType, Question } from '@/lib/exam/types';
import { getPages, getPaper, savePaper } from '@/lib/exam/storage';
import { Segmented, Select } from './ui';
import { errorText, toast } from './ui';
import { useAutosave } from './data';
import { KeyEditor, Num, QuestionView, useBlobUrl } from './parts';
import { Steps } from './Steps';

export default function Answers({ id }: { id: string }) {
  const router = useRouter();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [pages, setPages] = useState<PaperPages | null>(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState<'all' | 'check'>('all');
  const [typed, setTyped] = useState('');
  const [viewing, setViewing] = useState<Question | null>(null);
  const latest = useRef<Paper | null>(null);
  const autosave = useAutosave<Paper>(savePaper);

  useEffect(() => {
    Promise.all([getPaper(id), getPages(id)]).then(
      ([p, pg]) => {
        if (!p) return setError('This paper no longer exists.');
        latest.current = p;
        setPaper(p);
        setPages(pg ?? null);
      },
      (err) => setError(errorText(err)),
    );
  }, [id]);

  if (!paper) {
    return (
      <div className="page">
        <p role="status">{error || 'Opening paper…'}</p>
        <Link href={routes.papers}>All papers</Link>
      </div>
    );
  }

  const update = (patch: Partial<Paper>) => {
    const next = { ...latest.current!, ...patch };
    latest.current = next;
    setPaper(next);
    autosave.queue(next);
  };
  const setQuestions = (change: (q: Question, index: number) => Question) => update({ questions: latest.current!.questions.map(change) });
  const edit = (qid: string, next: Question) => setQuestions((q) => (q.id === qid ? { ...next, unsure: false } : q));

  const total = paper.questions.length;
  const missing = paper.questions.filter((q) => !q.answer.length).length;
  const unsure = paper.questions.filter((q) => q.answer.length && q.unsure).length;
  const list = paper.questions.map((q, i) => ({ q, i })).filter(({ q }) => show === 'all' || !q.answer.length || q.unsure);
  const keyPages = pages?.images.filter((_, i) => pages.layout[i]!.role === 'key') ?? [];

  const applyTyped = () => {
    const map = parseTypedKey(typed, latest.current!.questions[0]?.num ?? 1);
    const used = new Set<number>();
    setQuestions((q) => {
      const raw = map.get(q.num);
      // when numbers repeat, typed answers go to the first one
      if (!raw || used.has(q.num)) return q;
      used.add(q.num);
      return { ...applyAnswer(q, raw, paper.labels === 'numbers'), unsure: false };
    });
    if (used.size) {
      toast(`Filled ${used.size} ${used.size === 1 ? 'answer' : 'answers'}`);
      setTyped('');
    } else toast('No answers matched. Write them like 1-B 2-D 3-A.', 'error');
  };

  const finish = async () => {
    update({ status: 'ready' });
    await autosave.flush();
    router.push(routes.paper(id, 'start'));
  };

  return (
    <div className="page answers">
      <Steps paper={paper} at="answers" />
      <header className="page-head">
        <h1>Check the answers</h1>
        <p>
          {total - missing
            ? `${total - missing} of ${total} questions have an answer. Compare them with your paper, because a scan can be read wrongly without being flagged.`
            : 'No answer key was found. Type the answers below, or continue without them and take the test unmarked.'}
        </p>
      </header>

      <label className="field name-field">
        <span>Paper name</span>
        <input type="text" maxLength={80} value={paper.name} onChange={(e) => update({ name: e.target.value })} />
      </label>

      {keyPages.length > 0 && (
        <details className="xcard key-pages" open={unsure + missing > 0}>
          <summary>Answer key as scanned</summary>
          <div>
            {keyPages.map((image, i) => (
              <KeyPage key={i} image={image} number={i + 1} />
            ))}
          </div>
        </details>
      )}

      <details className="xcard">
        <summary>Type or paste answers</summary>
        <label className="field">
          <span>Pairs like 1-B 2-AC 3-12.5, or letters in order like BDACB</span>
          <textarea rows={3} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <button type="button" className="xbtn" onClick={applyTyped} disabled={!typed.trim()}>
          Fill answers
        </button>
      </details>

      <details className="xcard">
        <summary>Sections, question types and option labels</summary>
        <Segmented
          label="The paper labels options as"
          value={paper.labels}
          onChange={(labels) => update({ labels })}
          options={[
            { value: 'letters' as const, label: 'A B C D' },
            { value: 'numbers' as const, label: '1 2 3 4' },
          ]}
        />
        <Bulk total={total} onApply={(from, to, change) => setQuestions((q, i) => (i + 1 >= from && i + 1 <= to ? change(q) : q))} />
      </details>

      <div className="filters">
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: 'all' as const, label: `All ${total}` },
            { value: 'check' as const, label: `To check ${missing + unsure}` },
          ]}
        />
        {unsure > 0 && (
          <button type="button" className="xbtn small" onClick={() => setQuestions((q) => ({ ...q, unsure: false }))}>
            I have checked every flagged answer
          </button>
        )}
      </div>

      <ol className="key-list">
        {list.map(({ q, i }) => (
          <li key={q.id} className={q.unsure && q.answer.length ? 'unsure' : !q.answer.length ? 'none' : ''}>
            <button type="button" className="key-thumb" onClick={() => setViewing(q)} aria-label={`See question ${q.num}`}>
              <Thumb image={q.image} />
            </button>
            <div>
              <strong>
                {i + 1}. <span className="muted">printed as {q.num}</span>
                {q.section && <span className="muted">, {q.section}</span>}
              </strong>
              <KeyEditor question={q} labels={paper.labels} name={`question ${i + 1}`} onChange={(next) => edit(q.id, next)} />
              {q.unsure && q.answer.length > 0 && (
                <p className="flag">
                  Hard to read. Please check.{' '}
                  <button type="button" className="xbtn small" onClick={() => edit(q.id, q)}>
                    It is correct
                  </button>
                </p>
              )}
              {!q.answer.length && <p className="flag">No answer, so this question will not be marked.</p>}
            </div>
          </li>
        ))}
      </ol>
      {!list.length && <p className="muted">Nothing left to check.</p>}

      <div className="sticky-actions">
        <span>{missing + unsure ? `${missing + unsure} still to check` : 'All answers set'}</span>
        <button type="button" className="xbtn primary big" onClick={finish}>
          Continue to test setup
        </button>
      </div>

      {viewing && (
        <div className="modal" role="dialog" aria-modal="true" aria-label={`Question ${viewing.num}`} onKeyDown={(e) => e.key === 'Escape' && setViewing(null)}>
          <div className="wide">
            <QuestionView key={viewing.id} question={viewing} labels={paper.labels} alt={`Question ${viewing.num}`} />
            <button type="button" className="xbtn" autoFocus onClick={() => setViewing(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Thumb({ image }: { image: Blob }) {
  const url = useBlobUrl(image);
  return url ? <img src={url} alt="" loading="lazy" /> : null;
}

function KeyPage({ image, number }: { image: Blob; number: number }) {
  const url = useBlobUrl(image);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Answer key page ${number}`} />
    </a>
  ) : null;
}

function Bulk({ total, onApply }: { total: number; onApply: (from: number, to: number, change: (q: Question) => Question) => void }) {
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(total);
  const [section, setSection] = useState('');
  const [type, setType] = useState<QType | 'keep'>('keep');
  const [options, setOptions] = useState<'keep' | '4' | '5'>('keep');

  const apply = () => {
    if (from > to) return toast('The first question must come before the last.', 'error');
    onApply(from, to, (q) => {
      let next = { ...q };
      if (section.trim()) next.section = section.trim();
      if (type !== 'keep' && type !== q.type) {
        const keep = type !== 'numeric' && q.type !== 'numeric';
        next = { ...next, type, answer: keep ? (type === 'single' ? q.answer.slice(0, 1) : q.answer) : [] };
      }
      if (options !== 'keep') next.options = options === '5' ? 5 : 4;
      return next;
    });
    toast(`Updated questions ${from} to ${to}`);
    setSection('');
  };

  return (
    <fieldset className="bulk">
      <legend>Change several questions at once, counted in order</legend>
      <div className="pair">
        <Num label="From question" value={from} min={1} max={total} onChange={setFrom} />
        <Num label="To question" value={to} min={1} max={total} onChange={setTo} />
        <label className="field">
          <span>Section name</span>
          <input type="text" maxLength={30} placeholder="e.g. Physics" value={section} onChange={(e) => setSection(e.target.value)} />
        </label>
        <Select<QType | 'keep'>
          label="Question type"
          value={type}
          onChange={setType}
          options={[
            { value: 'keep', label: 'No change' },
            { value: 'single', label: 'One option' },
            { value: 'multiple', label: 'Several options' },
            { value: 'numeric', label: 'Number' },
          ]}
        />
        <Select<'keep' | '4' | '5'>
          label="Options"
          value={options}
          onChange={setOptions}
          options={[
            { value: 'keep', label: 'No change' },
            { value: '4', label: '4 options' },
            { value: '5', label: '5 options' },
          ]}
        />
      </div>
      <button type="button" className="xbtn" onClick={apply}>
        Apply to these questions
      </button>
    </fieldset>
  );
}
