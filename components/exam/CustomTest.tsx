"use client";

/** Custom test: pick questions from saved papers and past mistakes, or retake a test. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buildPool, filterPool, pickQuestions, type Filter, type Which } from '@/lib/exam/custom';
import { summarize } from '@/lib/exam/score';
import { MISTAKES, PRESETS, type Attempt, type ExamConfig, type Mistake, type Paper, type Ref } from '@/lib/exam/types';
import { Segmented, Select, ToolPage } from './ui';
import { loadLibrary, questionsFor, startTest, useData } from './data';
import { Num, ResumeBanner, SetupFields } from './parts';

export default function CustomTest({ retake, whole }: { retake?: string; whole: boolean }) {
  const { data, error } = useData(loadLibrary, 'custom');

  if (!data) {
    return (
      <ToolPage title="Custom test" blurb="Make a test from your saved papers.">
        <p role="status">{error ?? 'Opening your papers…'}</p>
      </ToolPage>
    );
  }
  const attempt = data.attempts.find((a) => a.id === retake && a.submittedAt !== null);
  if (attempt) return <Retake attempt={attempt} papers={data.papers} all={whole} />;
  return <Builder papers={data.papers} attempts={data.attempts} />;
}

const SETUP_KEY = 'studyforge-exam-custom';

function savedSetup(): ExamConfig {
  const fallback = { ...PRESETS[0]!.config, minutes: 30 };
  try {
    return JSON.parse(localStorage.getItem(SETUP_KEY) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

const needs = (refs: Ref[], papers: Paper[]) => {
  const q = questionsFor(refs, papers);
  return { numeric: q.some((x) => x?.type === 'numeric'), multiple: q.some((x) => x?.type === 'multiple') };
};

function Retake({ attempt, papers, all }: { attempt: Attempt; papers: Paper[]; all: boolean }) {
  const questions = questionsFor(attempt.refs, papers);
  const s = summarize(attempt, questions);
  const refs = attempt.refs.filter((_, i) => {
    if (!questions[i]) return false;
    const o = s.items[i]!.outcome;
    return all || o === 'wrong' || o === 'partial' || !attempt.responses[i]!.value.length;
  });
  const share = refs.length / attempt.refs.length;
  const router = useRouter();
  const begin = async (name: string) => {
    const id = await startTest(name, 'custom', refs, config);
    if (id) router.push(routes.test(id));
  };
  const [config, setConfig] = useState<ExamConfig>({ ...attempt.config, readingMinutes: all ? attempt.config.readingMinutes : 0, minutes: Math.max(1, Math.ceil(attempt.config.minutes * share)) });
  const title = `${attempt.title.replace(/^(Again|Practice): /, '')}`;

  return (
    <ToolPage title={all ? 'Take the test again' : 'Practise your mistakes'} blurb={`${refs.length} ${refs.length === 1 ? 'question' : 'questions'} from ${title}.`}>
      <div className="setup">
        {refs.length ? (
          <>
            <SetupFields config={config} onChange={setConfig} {...needs(refs, papers)} />
            <button type="button" className="xbtn primary big" onClick={() => begin(`${all ? 'Again' : 'Practice'}: ${title}`)}>
              {config.readingMinutes ? 'Begin reading time' : 'Start test'}
            </button>
          </>
        ) : (
          <p>There is nothing to practise from this test.</p>
        )}
        <Link href={routes.result(attempt.id)}>Back to the result</Link>
      </div>
    </ToolPage>
  );
}

const WHICH: { value: Which; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'wrong', label: 'Got wrong' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'new', label: 'Never tried' },
];

function Builder({ papers, attempts }: { papers: Paper[]; attempts: Attempt[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>({ papers: [], sections: [], which: 'all', tag: '' });
  const [count, setCount] = useState(20);
  const [order, setOrder] = useState<'random' | 'paper'>('random');
  const [config, setConfig] = useState<ExamConfig>(savedSetup);

  const ready = papers.filter((p) => p.status === 'ready' && p.questions.length);
  const pool = buildPool(papers, attempts);
  // forget choices that point at deleted papers
  const chosenPapers = filter.papers.filter((id) => ready.some((p) => p.id === id));
  const inPapers = filterPool(pool, { papers: chosenPapers, sections: [], which: 'all', tag: '' });
  const sections = [...new Set(inPapers.map((i) => i.section))].filter(Boolean);
  const clean = { ...filter, papers: chosenPapers, sections: filter.sections.filter((s) => sections.includes(s)) };
  const matching = filterPool(pool, clean);
  const size = Math.min(count, matching.length);
  const tagged = (Object.keys(MISTAKES) as Mistake[]).filter((t) => pool.some((i) => i.tag === t));
  const refs = matching.map(({ paperId, qid }) => ({ paperId, qid }));

  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const change = (c: ExamConfig) => {
    setConfig(c);
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify(c));
    } catch {}
  };

  return (
    <ToolPage title="Custom test" blurb="Mix questions from your saved papers, or practise the ones you got wrong.">
      <ResumeBanner />
      {!ready.length ? (
        <div className="empty">
          <p>
            Prepare at least one question paper first. <Link href={routes.papers}>Add a question paper</Link>
          </p>
        </div>
      ) : (
        <div className="setup">
          <section className="xcard">
            <h2>Questions</h2>
            <fieldset className="choices">
              <legend>From these papers (none ticked means all)</legend>
              {ready.map((p) => (
                <label key={p.id}>
                  <input type="checkbox" checked={chosenPapers.includes(p.id)} onChange={() => setFilter({ ...filter, papers: flip(chosenPapers, p.id) })} />
                  <span>
                    <strong>{p.name}</strong>
                    <span className="muted">{p.questions.length} questions</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {sections.length > 0 && (
              <fieldset className="field">
                <legend>Sections (none chosen means all)</legend>
                <div className="row">
                  {sections.map((s) => (
                    <button key={s} type="button" className="xbtn small xchip" aria-pressed={clean.sections.includes(s)} onClick={() => setFilter({ ...filter, sections: flip(clean.sections, s) })}>
                      {s}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <Segmented label="Which questions" value={filter.which} options={WHICH} onChange={(which) => setFilter({ ...filter, which })} />
            {tagged.length > 0 && (
              <Select<Mistake | ''>
                label="Only questions tagged"
                value={filter.tag}
                onChange={(tag) => setFilter({ ...filter, tag })}
                options={[{ value: '', label: 'Any tag or none' }, ...tagged.map((t) => ({ value: t, label: MISTAKES[t] }))]}
              />
            )}
            <div className="pair">
              <Num label="How many questions" value={count} min={1} max={500} onChange={setCount} />
              <Segmented
                label="Order"
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'random' as const, label: 'Shuffled' },
                  { value: 'paper' as const, label: 'As in paper' },
                ]}
              />
            </div>
            <p role="status">
              <strong>{matching.length ? `${size} of ${matching.length} matching questions will be used.` : 'No questions match these choices.'}</strong>
            </p>
          </section>
          <SetupFields config={config} onChange={change} {...needs(refs, papers)} />
          <button
            type="button"
            className="xbtn primary big"
            disabled={!size}
            onClick={async () => {
              const picked = pickQuestions(matching, size, order === 'random').map(({ paperId, qid }) => ({ paperId, qid }));
              const id = await startTest('Custom test', 'custom', picked, config);
              if (id) router.push(routes.test(id));
            }}
          >
            {config.readingMinutes ? 'Begin reading time' : `Start test with ${size} questions`}
          </button>
        </div>
      )}
    </ToolPage>
  );
}
