"use client";

import { useEffect, useState } from 'react';
import { loadSetup, PROVIDERS, saveSetup, type AiSetup, type ProviderId } from '@/lib/exam/ai/providers';

/**
 * Lets a student use their own AI key. It stays in this browser and goes only to the chosen AI company,
 * so the site pays nothing however many students use it.
 */
export function AiKeyCard({ everyPage, onEveryPage }: { everyPage: boolean; onEveryPage: (on: boolean) => void }) {
  const [saved, setSaved] = useState<AiSetup | null>(null);
  const [provider, setProvider] = useState<ProviderId>('gemini');
  const [key, setKey] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const s = loadSetup();
    setSaved(s);
    if (s) setProvider(s.provider);
  }, []);

  const info = PROVIDERS.find((p) => p.id === provider)!;
  const save = () => {
    const setup = { provider, key: key.trim() };
    if (setup.key.length < 10) return;
    saveSetup(setup);
    setSaved(setup);
    onEveryPage(true);
    setKey('');
    setOpen(false);
  };
  const remove = () => {
    saveSetup(null);
    setSaved(null);
    onEveryPage(false);
  };

  return (
    <section className="xcard aikey">
      <h2>AI reading (optional, your own key)</h2>
      {saved ? (
        <>
          <p>
            Using your <strong>{PROVIDERS.find((p) => p.id === saved.provider)!.name}</strong> key. It is saved only in this browser.
          </p>
          <label className="check">
            <input type="checkbox" checked={everyPage} onChange={(e) => onEveryPage(e.target.checked)} /> Turn questions into text with AI
            <span className="muted"> (only diagrams stay as pictures; uses your AI quota)</span>
          </label>
          <div className="row">
            <button type="button" className="xbtn small" onClick={() => setOpen(!open)}>
              Change key
            </button>
            <button type="button" className="xbtn small danger" onClick={remove}>
              Remove key
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">Without a key, questions are shown as pictures of the paper. To turn them into text, with maths such as ∫ and √, add a free Gemini key. Nothing is sent to Octave&apos;s server.</p>
          <button type="button" className="xbtn small" onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Add my AI key'}
          </button>
        </>
      )}
      {open && (
        <div className="stack">
          <label className="field">
            <span>AI provider</span>
            <select value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)}>
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {p.hint}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>API key</span>
            <input type="password" autoComplete="off" spellCheck={false} value={key} placeholder="Paste your key" onChange={(e) => setKey(e.target.value)} />
          </label>
          <small className="muted">
            Get a key from{' '}
            <a href={info.keyUrl} target="_blank" rel="noreferrer">
              {new URL(info.keyUrl).host}
            </a>
            . Anyone using this device could see it, so do not save it on a shared computer.
          </small>
          <button type="button" className="xbtn primary small" disabled={key.trim().length < 10} onClick={save}>
            Save key
          </button>
        </div>
      )}
    </section>
  );
}
