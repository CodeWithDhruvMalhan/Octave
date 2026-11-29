"use client";

/** Paper to CBT: upload a question paper, confirm what was read, set up the test. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MAX_PAGES, readPaper } from '@/lib/exam/import';
import { newId, PRESETS, type Paper } from '@/lib/exam/types';
import { baseName, formatBytes, isImage, isPdf } from '@/lib/exam/files';
import { attemptsOnlyUsing, deletePaper, savePaper } from '@/lib/exam/storage';
import { FileDrop, IconButton, ToolPage } from './ui';
import { moveItem, useJob } from './ui';
import { errorText, toast } from './ui';
import { loadLibrary, useData } from './data';
import { ResumeBanner } from './parts';

const STATUS = { questions: 'Check the questions', answers: 'Check the answers', ready: 'Ready' } as const;

export default function PaperHome() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const job = useJob();
  const library = useData(loadLibrary, 'papers');

  const add = (list: File[]) => {
    const good = list.filter((f) => isPdf(f) || isImage(f));
    if (good.length < list.length) toast('Only PDFs and pictures can be read.', 'error');
    // camera files are named by time, so name order is usually page order
    good.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setFiles((old) => [...old, ...good]);
  };
  const read = () =>
    job.run(async (signal, onProgress) => {
      const { images, detection, ai } = await readPaper(files, onProgress, signal);
      const id = newId();
      const now = Date.now();
      const paper: Paper = {
        id,
        name: baseName(files[0]!.name).slice(0, 80),
        created: now,
        updated: now,
        status: 'questions',
        labels: 'letters',
        questions: [],
        config: PRESETS[0]!.config,
      };
      await savePaper(paper, { paperId: id, images, layout: detection.pages, markers: detection.markers, key: [...detection.key.values()], clean: true });
      if (ai === 'used') toast('Some pages were hard to read on this device, so an AI service helped. Please check the questions and answers.');
      else if (ai === 'unavailable' && !detection.guessed) toast('Some questions or answers may be missing. Please check them.', 'error');
      if (detection.guessed) toast('Question numbers could not be read, so starts were guessed. Please check them.', 'error');
      router.push(routes.paper(id, 'questions'));
    });

  const papers = library.data?.papers;
  return (
    <ToolPage title="Paper to CBT" blurb="Turn a question paper into a timed, computer style test. It is read on this device. Only if a paper is hard to read, its page pictures are sent to an AI service to help.">
      <ResumeBanner />

      {job.busy ? (
        <div className="progress xcard" role="status">
          <progress max={job.progress?.total || 1} value={job.progress?.total ? job.progress.done : undefined} />
          <span>{job.progress ? `Reading page ${Math.min(job.progress.done + 1, job.progress.total)} of ${job.progress.total}` : 'Opening your paper…'}</span>
          <button type="button" className="xbtn" onClick={job.cancel}>
            Cancel
          </button>
          <p className="muted">Keep this screen open. Each page takes a few seconds, and longer on older phones.</p>
        </div>
      ) : files.length ? (
        <section className="xcard">
          <h2>Pages in order</h2>
          <ol className="files">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span className="meta">
                  <strong>{f.name}</strong>
                  <span className="muted">{formatBytes(f.size)}</span>
                </span>
                <IconButton icon="up" label={`Move ${f.name} up`} onClick={() => setFiles(moveItem(files, i, i - 1))} disabled={i === 0} />
                <IconButton icon="down" label={`Move ${f.name} down`} onClick={() => setFiles(moveItem(files, i, i + 1))} disabled={i === files.length - 1} />
                <IconButton icon="close" label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))} />
              </li>
            ))}
          </ol>
          <div className="row">
            <button type="button" className="xbtn primary big" onClick={read}>
              Read question paper
            </button>
            <FileDrop compact title="Add more pages" onFiles={add} />
          </div>
        </section>
      ) : (
        <>
          <FileDrop title="Choose a question paper" hint={`A PDF, or photos of each page. Include the answer key pages to get marks. Up to ${MAX_PAGES} pages.`} onFiles={add} />
          <ul className="tips">
            <li>Photograph pages upright, flat and in good light.</li>
            <li>Questions should be numbered, in one or two columns.</li>
            <li>You can correct anything that is read wrongly before the test.</li>
          </ul>
        </>
      )}

      <section>
        <h2 className="sub">Your papers</h2>
        {library.error && <p role="alert">{library.error}</p>}
        {papers && !papers.length && <p className="muted">Papers you add are saved here, ready to take again.</p>}
        <ul className="shelf papers">
          {papers?.map((p) => {
            const results = attemptsOnlyUsing(library.data!.attempts, p.id).length;
            return (
              <li key={p.id}>
                <div className="meta">
                  <strong>{p.name}</strong>
                  <span className="muted">
                    {p.questions.length ? `${p.questions.length} questions. ` : ''}
                    {STATUS[p.status]}
                  </span>
                </div>
                <span className="actions">
                  <Link className="xbtn small primary" href={routes.paper(p.id, p.status === 'ready' ? 'start' : p.status)}>
                    {p.status === 'ready' ? 'Start test' : 'Continue'}
                  </Link>
                  {confirming === p.id ? (
                    <button
                      type="button"
                      className="xbtn small danger"
                      autoFocus
                      onBlur={() => setConfirming(null)}
                      onClick={() => deletePaper(p.id).then(library.reload, (e) => toast(errorText(e), 'error'))}
                    >
                      Delete paper{results ? ` and ${results} ${results === 1 ? 'result' : 'results'}` : ''}
                    </button>
                  ) : (
                    <IconButton icon="trash" label={`Delete ${p.name}`} onClick={() => setConfirming(p.id)} />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </ToolPage>
  );
}
