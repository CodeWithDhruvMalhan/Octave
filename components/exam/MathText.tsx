"use client";

/** Draws parsed question text, with maths as MathML. Everything is built as elements, never as raw HTML. */
import { createElement, type ReactNode } from 'react';
import type { MNode, Rich as Parts } from '@/lib/exam/maths';

function draw(node: MNode, key: number): ReactNode {
  if ('v' in node) return createElement(node.t, { key }, node.v);
  if ('rows' in node) {
    return createElement('mtable', { key }, node.rows.map((cells, r) => createElement('mtr', { key: r }, cells.map((c, i) => createElement('mtd', { key: i }, draw(c, 0))))));
  }
  return createElement(node.t, { key }, node.c.map(draw));
}

export function Rich({ parts }: { parts: Parts }) {
  return (
    <span className="rich">
      {parts.map((p, i) => (typeof p === 'string' ? p : createElement('math', { key: i, display: p.display ? 'block' : 'inline' }, p.math.map(draw))))}
    </span>
  );
}
