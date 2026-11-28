import Link from 'next/link';
import { routes } from '@/lib/exam/routes';
import type { Paper } from '@/lib/exam/types';

const STEPS = [
  ['questions', 'Questions'],
  ['answers', 'Answers'],
  ['start', 'Test setup'],
] as const;

/** The three steps of preparing a paper. Finished steps can be reopened. */
export function Steps({ paper, at }: { paper: Paper; at: (typeof STEPS)[number][0] }) {
  const reached = { questions: 0, answers: 1, ready: 2 }[paper.status];
  return (
    <nav className="xsteps" aria-label="Steps">
      <Link href={routes.papers}>All papers</Link>
      <ol>
        {STEPS.map(([id, name], i) => (
          <li key={id}>
            {i <= reached ? (
              <Link href={routes.paper(paper.id, id)} aria-current={at === id ? 'step' : undefined}>
                {name}
              </Link>
            ) : (
              <span>{name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
