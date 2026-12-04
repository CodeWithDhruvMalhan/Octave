"use client";

/** Paper to CBT: upload a question paper, confirm what was read, set up the test. */
import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buildQuestions, cutQuestions, MAX_PAGES, readPaper } from '@/lib/exam/import';
import { newId, PRESETS, type Paper } from '@/lib/exam/types';
import { baseName, formatBytes, isImage, isPdf } from '@/lib/exam/files';
import { attemptsOnlyUsing, deletePaper, savePaper } from '@/lib/exam/storage';
import { FileDrop, IconButton, ToolPage } from './ui';
import { moveItem, useJob } from './ui';
import { errorText, toast } from './ui';
import { loadLibrary, useData } from './data';
import { ResumeBanner } from './parts';
import { AiKeyCard } from './AiKeyCard';

const STATUS = { questions: 'Check the questions', answers: 'Check the answers', ready: 'Ready' } as const;

/** The one question asked before reading: does this PDF contain the questions, or only the answers? */
function PaperKind({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="kind">
      <legend>Does this PDF include the questions?</legend>
      <label>
        <input type="radio" name="kind" checked={value} onChange={() => onChange(true)} /> Yes, it has the questions
        <span className="muted"> (answers may be in it too)</span>
      </label>
      <label>
        <input type="radio" name="kind" checked={!value} onChange={() => onChange(false)} /> No, it only has answers or solutions
        <span className="muted"> (I will add the question paper)</span>
      </label>
    </fieldset>
  );
}

export default function PaperHome() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  // Does the uploaded PDF hold the questions? When it is only answers or solutions, the questions come as a second upload.
  const [hasQuestions, setHasQuestions] = useState(true);
  // questions become text unless the student turns that off
  const [aiEveryPage, setAiEveryPage] = useState(true);
  const [questionFiles, setQuestionFiles] = useState<File[]>([]);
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
  const addQuestions = (list: File[]) => {
    const good = list.filter((f) => isPdf(f) || isImage(f));
    if (good.length < list.length) toast('Only PDFs and pictures can be read.', 'error');
    good.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setQuestionFiles((old) => [...old, ...good]);
  };
  const needsQuestions = !hasQuestions && !questionFiles.length;
  const read = () =>
    job.run(async (signal, onProgress) => {
      // questions first, then the answer file: the reader treats the last files as the key
      const ordered = hasQuestions ? files : [...questionFiles, ...files];
      const { images, detection, ai, reader, aiProblem, aiMissed } = await readPaper(ordered, onProgress, signal, { keyFileCount: hasQuestions ? 0 : files.length, aiEveryPage });
      const id = newId();
      const now = Date.now();
      const paper: Paper = {
        id,
        name: baseName(ordered[0]!.name).slice(0, 80),
        created: now,
        updated: now,
        status: 'questions',
        labels: 'letters',
        questions: [],
        config: PRESETS[0]!.config,
      };
      const pages = { paperId: id, images, layout: detection.pages, markers: detection.markers, key: [...detection.key.values()], clean: true };
      // When every question is already text there are no edges to check, so go straight to the answers.
      const asked = detection.markers.filter((m) => m.type === 'question' && detection.pages[m.page]?.role === 'questions');
      let built: Pick<Paper, 'questions' | 'labels'> | null = null;
      if (!detection.guessed && asked.length > 0 && asked.every((m) => m.meta?.text)) {
        const crops = await cutQuestions(images, detection.pages, detection.markers, pages.clean, onProgress);
        if (signal.aborted) return;
        const result = buildQuestions(paper, detection.markers, detection.key, crops);
        if (result.questions.length === asked.length) built = result;
      }
      await savePaper(built ? { ...paper, ...built, status: 'answers' } : paper, pages);
      if (reader === 'text' && !hasQuestions && !detection.key.size) toast('No answers were found in the answer file. You can enter them in the next steps.', 'error');
      if (ai === 'used') toast('An AI service helped to read this paper. Please check the questions and answers.');
      else if (ai === 'unavailable') {
        const why = aiProblem?.includes(' ') ? aiProblem : 'AI reading is not available just now.';
        toast(`${why} Questions are shown as pictures. Add your own AI key to get them as text.`, 'error');
      }
      if (aiMissed) toast(`The AI could not read ${aiMissed} ${aiMissed === 1 ? 'page' : 'pages'}, so those questions may be pictures.`, 'error');
      if (detection.guessed) toast('Question numbers could not be read, so starts were guessed. Please check them.', 'error');
      router.push(routes.paper(id, built ? 'answers' : 'questions'));
    });

  const papers = library.data?.papers;
  return (
    <ToolPage title="Paper to CBT" blurb="Turn a question paper into a timed, computer style test. AI writes out each question as text and picks its type; only diagrams stay as pictures.">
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
          <PaperKind value={hasQuestions} onChange={setHasQuestions} />
          {!hasQuestions && (
            <div className="stack">
              <h2>Question paper</h2>
              {questionFiles.length ? (
                <ol className="files">
                  {questionFiles.map((f, i) => (
                    <li key={`${f.name}-${i}`}>
                      <span className="meta">
                        <strong>{f.name}</strong>
                        <span className="muted">{formatBytes(f.size)}</span>
                      </span>
                      <IconButton icon="close" label={`Remove ${f.name}`} onClick={() => setQuestionFiles(questionFiles.filter((_, k) => k !== i))} />
                    </li>
                  ))}
                </ol>
              ) : null}
              <FileDrop compact={questionFiles.length > 0} title={questionFiles.length ? 'Add more pages' : 'Choose the question paper'} hint="The PDF or photos that contain the questions." onFiles={addQuestions} />
            </div>
          )}
          <h2>{hasQuestions ? 'Pages in order' : 'Answer key or solutions'}</h2>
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
            <button type="button" className="xbtn primary big" onClick={read} disabled={needsQuestions}>
              Read question paper
            </button>
            <FileDrop compact title="Add more pages" onFiles={add} />
          </div>
        </section>
      ) : (
        <>
          <section className="xcard">
            <PaperKind value={hasQuestions} onChange={setHasQuestions} />
          </section>
          <FileDrop
            title={hasQuestions ? 'Choose a question paper' : 'Choose the answers or solutions'}
            hint={hasQuestions ? `A PDF, or photos of each page. Include the answer key pages to get marks. Up to ${MAX_PAGES} pages.` : 'You will add the question paper next.'}
            onFiles={add}
          />
          <ul className="tips">
            <li>Photograph pages upright, flat and in good light.</li>
            <li>Questions should be numbered, in one or two columns.</li>
            <li>You can correct anything that is read wrongly before the test.</li>
          </ul>
        </>
      )}

      {!job.busy && <AiKeyCard everyPage={aiEveryPage} onEveryPage={setAiEveryPage} />}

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
