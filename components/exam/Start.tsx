"use client";

import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ExamConfig } from '@/lib/exam/types';
import { getPaper, savePaper } from '@/lib/exam/storage';
import { errorText, toast } from './ui';
import { startTest, useData } from './data';
import { ResumeBanner, SetupFields } from './parts';
import { Steps } from './Steps';

export default function Start({ id }: { id: string }) {
  const router = useRouter();
  const { data: paper, error } = useData(async () => (await getPaper(id)) ?? null, id);
  const [changed, setChanged] = useState<ExamConfig | null>(null);
  const [busy, setBusy] = useState(false);

  if (!paper) {
    return (
      <div className="page">
        <p role="status">{error ?? (paper === null ? 'This paper no longer exists.' : 'Opening paper…')}</p>
        <Link href={routes.papers}>All papers</Link>
      </div>
    );
  }
  const config = changed ?? paper.config;
  const known = paper.questions.filter((q) => q.answer.length).length;
  const total = paper.questions.length;

  const start = async () => {
    setBusy(true);
    try {
      await savePaper({ ...paper, config });
      const attemptId = await startTest(paper.name, 'paper', paper.questions.map((q) => ({ paperId: paper.id, qid: q.id })), config);
      if (attemptId) router.push(routes.test(attemptId));
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(false);
  };

  return (
    <div className="page setup">
      <Steps paper={paper} at="start" />
      <header className="page-head">
        <h1>{paper.name}</h1>
        <p>
          {total} questions.{' '}
          {known === total
            ? 'Marks will be calculated for all of them.'
            : known
              ? `${known} have an answer, so only those get marks.`
              : 'No answers yet, so the test will not be marked. You can add them now or after the test.'}
        </p>
      </header>
      <ResumeBanner />
      {paper.status !== 'ready' ? (
        <p>
          <Link className="xbtn primary" href={routes.paper(id, paper.status)}>
            Finish preparing this paper
          </Link>
        </p>
      ) : (
        <>
          <SetupFields config={config} onChange={setChanged} numeric={paper.questions.some((q) => q.type === 'numeric')} multiple={paper.questions.some((q) => q.type === 'multiple')} />
          <button type="button" className="xbtn primary big" disabled={busy || !total} onClick={start}>
            {config.readingMinutes ? 'Begin reading time' : 'Start test'}
          </button>
        </>
      )}
    </div>
  );
}
