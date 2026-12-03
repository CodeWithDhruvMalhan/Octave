/**
 * Reads the LaTeX the AI writes between $ signs into a small tree that is drawn as MathML (built into every
 * current browser, so no library). Anything it does not know makes the whole string fail (null), and the
 * question is then shown as its picture: a symbol is never silently dropped or changed. Pure.
 */
export type MNode =
  | { t: 'mi' | 'mn' | 'mo' | 'mtext'; v: string }
  | { t: 'mrow' | 'msqrt'; c: MNode[] }
  | { t: 'mfrac' | 'mroot' | 'msub' | 'msup' | 'msubsup' | 'munder' | 'mover' | 'munderover'; c: MNode[] }
  | { t: 'mtable'; rows: MNode[][] };

export type Rich = (string | { math: MNode[]; display: boolean })[];

const table = (s: string) => Object.fromEntries(s.trim().split(/\s+/).map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]));
const LETTER = table(`alpha:α beta:β gamma:γ delta:δ epsilon:ϵ varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν xi:ξ pi:π rho:ρ sigma:σ tau:τ upsilon:υ phi:ϕ varphi:φ chi:χ psi:ψ omega:ω
  Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Phi:Φ Psi:Ψ Omega:Ω infty:∞ partial:∂ nabla:∇ hbar:ℏ ell:ℓ emptyset:∅`);
const SYMBOL = table(`int:∫ iint:∬ iiint:∭ oint:∮ sum:∑ prod:∏ times:× div:÷ pm:± mp:∓ cdot:⋅ circ:∘ ast:∗ le:≤ leq:≤ ge:≥ geq:≥ ne:≠ neq:≠ approx:≈ equiv:≡ sim:∼ simeq:≃ cong:≅ propto:∝ ll:≪ gg:≫
  to:→ rightarrow:→ leftarrow:← Rightarrow:⇒ Leftarrow:⇐ Leftrightarrow:⇔ iff:⇔ implies:⟹ leftrightarrow:↔ longrightarrow:⟶ rightleftharpoons:⇌ uparrow:↑ downarrow:↓ mapsto:↦
  in:∈ notin:∉ subset:⊂ subseteq:⊆ supset:⊃ cup:∪ cap:∩ setminus:∖ forall:∀ exists:∃ neg:¬ land:∧ wedge:∧ lor:∨ vee:∨ oplus:⊕ otimes:⊗ perp:⊥ parallel:∥ angle:∠ triangle:△ degree:° prime:′
  therefore:∴ because:∵ ldots:… cdots:⋯ dots:… vdots:⋮ ddots:⋱ lfloor:⌊ rfloor:⌋ lceil:⌈ rceil:⌉ langle:⟨ rangle:⟩ mid:∣ vert:| lvert:| rvert:| Vert:‖ lbrace:{ rbrace:}`);
const FUNCTIONS = new Set('sin cos tan cot sec csc cosec sinh cosh tanh coth arcsin arccos arctan log ln exp lim max min det gcd arg dim ker deg sup inf Pr'.split(' '));
const ACCENT = table(`vec:→ hat:^ bar:¯ overline:¯ dot:˙ ddot:¨ tilde:~ widehat:^ overrightarrow:→`);
const SPACES = new Set([',', ';', ':', ' ', '!', 'quad', 'qquad']);
const SKIP = new Set(['displaystyle', 'textstyle', 'limits', 'nolimits', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr']);
const FENCE: Record<string, [string, string]> = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'], Bmatrix: ['{', '}'], Vmatrix: ['‖', '‖'], cases: ['{', ''], array: ['', ''], aligned: ['', ''] };
/** limits sit above and below these */
const BIG = new Set(['∑', '∏', 'lim', 'max', 'min']);

class Bad extends Error {}

function parseMath(src: string): MNode[] {
  const tokens = src.match(/\\[a-zA-Z]+|\\[\s\S]|\d+(?:\.\d+)?|\s+|[\s\S]/gu) ?? [];
  let i = 0;
  let depth = 0;
  const space = () => {
    while (i < tokens.length && !tokens[i]!.trim()) i++;
  };
  const next = () => {
    space();
    const t = tokens[i++];
    if (t === undefined) throw new Bad();
    return t;
  };
  const expect = (t: string) => {
    if (next() !== t) throw new Bad();
  };
  /** the raw characters of a {...} group, spaces kept */
  const raw = () => {
    expect('{');
    let out = '';
    for (let open = 1; ; ) {
      const t = tokens[i++];
      if (t === undefined) throw new Bad();
      if (t === '{') open++;
      if (t === '}' && --open === 0) return out;
      out += t;
    }
  };
  const row = (c: MNode[]): MNode => (c.length === 1 ? c[0]! : { t: 'mrow', c });
  const until = (end: string[]): MNode[] => {
    const out: MNode[] = [];
    for (space(); i < tokens.length && !end.includes(tokens[i]!); space()) {
      const node = scripted();
      out.push(node);
      // "sin x", not "sinx"
      const head = 'c' in node ? node.c[0] : node;
      if (head && head.t === 'mi' && FUNCTIONS.has(head.v)) out.push({ t: 'mtext', v: '\u2009' });
    }
    return out;
  };
  const group = () => {
    const c = until(['}']);
    expect('}');
    return row(c);
  };
  /** one argument: a group, or a single character or command (so x^12 raises only the 1) */
  const argument = (): MNode => {
    space();
    const t = tokens[i];
    if (t && /^\d{2,}/.test(t)) {
      tokens[i] = t.slice(1);
      return { t: 'mn', v: t[0]! };
    }
    return atom();
  };

  function atom(): MNode {
    if (++depth > 40) throw new Bad();
    const node = read(next());
    depth--;
    return node;
  }

  function read(t: string): MNode {
    if (t === '{') return group();
    if (t === '}' || t === '^' || t === '_' || t === '&' || t === '$' || t === '#' || t === '%') throw new Bad();
    if (/^\d/.test(t)) return { t: 'mn', v: t };
    if (t === "'") return { t: 'mo', v: '′' };
    if (t === '~') return { t: 'mtext', v: ' ' };
    if (!t.startsWith('\\')) return /\p{L}/u.test(t) ? { t: 'mi', v: t } : { t: 'mo', v: t === '-' ? '−' : t };
    const name = t.slice(1);
    if (name in LETTER) return { t: 'mi', v: LETTER[name]! };
    if (name in SYMBOL) return { t: 'mo', v: SYMBOL[name]! };
    if (FUNCTIONS.has(name)) return { t: 'mi', v: name };
    if (name in ACCENT) return { t: 'mover', c: [argument(), { t: 'mo', v: ACCENT[name]! }] };
    if (name === 'underline') return { t: 'munder', c: [argument(), { t: 'mo', v: '_' }] };
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac') return { t: 'mfrac', c: [argument(), argument()] };
    if (name === 'sqrt') {
      space();
      if (tokens[i] !== '[') return { t: 'msqrt', c: [argument()] };
      i++;
      const index = row(until([']']));
      expect(']');
      return { t: 'mroot', c: [argument(), index] };
    }
    if (['text', 'textrm', 'textbf', 'mathrm', 'mbox', 'operatorname', 'mathbf', 'mathit'].includes(name)) {
      const v = raw();
      if (/[\\{}^_$]/.test(v)) throw new Bad();
      return { t: name === 'mathit' ? 'mi' : 'mtext', v };
    }
    if (SPACES.has(name)) return { t: 'mtext', v: name === '!' ? '' : ' ' };
    if (SKIP.has(name)) {
      // \left. and \right. are invisible fences
      if ((name === 'left' || name === 'right') && tokens[i] === '.') i++;
      return { t: 'mrow', c: [] };
    }
    if ('{}%$#&_|'.includes(name)) return { t: 'mo', v: name === '|' ? '‖' : name };
    if (name === 'begin') return environment(raw());
    throw new Bad();
  }

  function environment(name: string): MNode {
    const fence = FENCE[name];
    if (!fence) throw new Bad();
    if (name === 'array') raw();
    const rows: MNode[][] = [[]];
    for (;;) {
      rows[rows.length - 1]!.push(row(until(['&', '\\\\', '\\end', '\\hline'])));
      const t = next();
      if (t === '&') continue;
      if (t === '\\\\') rows.push([]);
      else if (t === '\\end') break;
      else throw new Bad(); // ruled tables are left to the picture
    }
    if (raw() !== name) throw new Bad();
    const [open, close] = fence;
    return { t: 'mrow', c: [...(open ? [{ t: 'mo' as const, v: open }] : []), { t: 'mtable', rows }, ...(close ? [{ t: 'mo' as const, v: close }] : [])] };
  }

  function scripted(): MNode {
    const base = atom();
    let sub: MNode | undefined;
    let sup: MNode | undefined;
    for (space(); tokens[i] === '_' || tokens[i] === '^' || tokens[i] === '\\limits'; space()) {
      const t = tokens[i++];
      if (t === '\\limits') continue;
      if (t === '_' ? sub : sup) throw new Bad();
      if (t === '_') sub = argument();
      else sup = argument();
    }
    const big = 'v' in base && BIG.has(base.v);
    if (sub && sup) return { t: big ? 'munderover' : 'msubsup', c: [base, sub, sup] };
    if (sub) return { t: big ? 'munder' : 'msub', c: [base, sub] };
    if (sup) return { t: big ? 'mover' : 'msup', c: [base, sup] };
    return base;
  }

  return until([]);
}

/** Splits text into plain runs and maths. Null when any of the maths cannot be drawn faithfully. */
export function parseRich(text: string): Rich | null {
  const out: Rich = [];
  const maths = /\$\$([\s\S]+?)\$\$|\$((?:\\[\s\S]|[^$\\])+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
  let from = 0;
  const plain = (s: string) => {
    // LaTeX left outside $ signs would show as raw code
    if (/\\[a-zA-Z]{2,}|(?<!\\)\$|[\^_]\{/.test(s)) throw new Bad();
    if (s) out.push(s.replace(/\\\$/g, '$'));
  };
  try {
    for (const m of text.matchAll(maths)) {
      if (text[m.index - 1] === '\\') continue;
      plain(text.slice(from, m.index));
      out.push({ math: parseMath(m[1] ?? m[2] ?? m[3] ?? m[4]!), display: m[1] !== undefined || m[4] !== undefined });
      from = m.index + m[0].length;
    }
    plain(text.slice(from));
  } catch (error) {
    if (error instanceof Bad) return null;
    throw error;
  }
  return out;
}
