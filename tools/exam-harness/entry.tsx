/** Shows the real upload screen; after the import it draws every saved question. */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PaperHome from '@/components/exam/PaperHome';
import { QuestionView } from '@/components/exam/parts';
import { listPapers } from '@/lib/exam/storage';
import type { Paper } from '@/lib/exam/types';

const inkInTopRows = async (blob: Blob) => {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const data = ctx.getImageData(0, 0, bitmap.width, 3).data;
  let ink = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i]! < 120) ink++;
  return ink;
};

function App() {
  const [pushed, setPushed] = useState('');
  const [paper, setPaper] = useState<Paper>();
  useEffect(() => void ((window as any).navigate = setPushed), []);
  useEffect(() => {
    if (!pushed) return;
    void listPapers().then(async (all) => {
      const found = all[0]!;
      setPaper(found);
      (window as any).result = {
        pushed,
        status: found.status,
        questions: await Promise.all(
          found.questions.map(async (q) => ({ num: q.num, type: q.type, options: q.options, text: q.text ?? '', choices: q.choices ?? [], figures: (q.figures ?? []).map((f) => [f.width, f.height]), topInk: await inkInTopRows(q.image) })),
        ),
      };
    });
  }, [pushed]);
  if (!paper) return <div className="xs"><PaperHome /></div>;
  return (
    <div className="xs" style={{ maxWidth: 760, margin: '0 auto', padding: 16 }}>
      {paper.questions.map((q) => (
        <section key={q.id} className="xcard" style={{ marginBottom: 12 }}>
          <strong>Question {q.num}: {q.type}{q.type === 'numeric' ? '' : `, ${q.options} options`}</strong>
          <QuestionView question={q} labels={paper.labels} alt={`Question ${q.num}`} />
        </section>
      ))}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
