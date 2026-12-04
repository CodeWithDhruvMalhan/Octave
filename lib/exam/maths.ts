/**
 * Reads the LaTeX the AI writes between $ signs into a small tree that is drawn as MathML (built into every
 * current browser, so no library). A formula with anything it does not know is shown as its LaTeX source,
 * on its own: a symbol is never silently dropped or changed, and the rest of the question stays text. Pure.
 */
export type MNode =
  | { t: 'mi' | 'mn' | 'mo' | 'mtext'; v: string }
  | { t: 'mrow' | 'msqrt'; c: MNode[] }
  | { t: 'mfrac' | 'mroot' | 'msub' | 'msup' | 'msubsup' | 'munder' | 'mover' | 'munderover'; c: MNode[] }
  | { t: 'mtable'; rows: MNode[][] };

export type Rich = (string | { math: MNode[]; display: boolean } | { source: string })[];

const table = (s: string) => Object.fromEntries(s.trim().split(/\s+/).map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]));
const LETTER = table(`alpha:α beta:β gamma:γ delta:δ epsilon:ϵ varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν xi:ξ pi:π rho:ρ sigma:σ tau:τ upsilon:υ phi:ϕ varphi:φ varpi:ϖ varrho:ϱ varsigma:ς Upsilon:Υ chi:χ psi:ψ omega:ω
  Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Phi:Φ Psi:Ψ Omega:Ω infty:∞ partial:∂ nabla:∇ hbar:ℏ ell:ℓ emptyset:∅`);
const SYMBOL = table(`int:∫ iint:∬ iiint:∭ oint:∮ sum:∑ prod:∏ times:× div:÷ pm:± mp:∓ cdot:⋅ circ:∘ ast:∗ le:≤ leq:≤ ge:≥ geq:≥ ne:≠ neq:≠ approx:≈ equiv:≡ sim:∼ simeq:≃ cong:≅ propto:∝ ll:≪ gg:≫
  to:→ rightarrow:→ leftarrow:← Rightarrow:⇒ Leftarrow:⇐ Leftrightarrow:⇔ iff:⇔ implies:⟹ leftrightarrow:↔ longrightarrow:⟶ rightleftharpoons:⇌ uparrow:↑ downarrow:↓ mapsto:↦
  in:∈ notin:∉ subset:⊂ subseteq:⊆ supset:⊃ cup:∪ cap:∩ setminus:∖ forall:∀ exists:∃ neg:¬ land:∧ wedge:∧ lor:∨ vee:∨ oplus:⊕ otimes:⊗ perp:⊥ parallel:∥ angle:∠ triangle:△ degree:° prime:′
  therefore:∴ because:∵ ldots:… cdots:⋯ dots:… vdots:⋮ ddots:⋱ lfloor:⌊ rfloor:⌋ lceil:⌈ rceil:⌉ langle:⟨ rangle:⟩ mid:∣ vert:| lvert:| rvert:| Vert:‖ lbrace:{ rbrace:}
  lt:< gt:> leqslant:⩽ geqslant:⩾ varnothing:∅ odot:⊙ ominus:⊖ bullet:∙ star:⋆ dagger:† ddagger:‡ prec:≺ succ:≻ asymp:≍ doteq:≐ models:⊨ vdash:⊢ nmid:∤ nparallel:∦ subsetneq:⊊ supsetneq:⊋ supseteq:⊇ ni:∋
  Longrightarrow:⟹ Longleftrightarrow:⟺ longleftarrow:⟵ hookrightarrow:↪ nrightarrow:↛ nearrow:↗ searrow:↘ swarrow:↙ nwarrow:↖ updownarrow:↕ Uparrow:⇑ Downarrow:⇓ leftrightharpoons:⇋ rightharpoonup:⇀
  bigcup:⋃ bigcap:⋂ bigoplus:⨁ bigotimes:⨂ coprod:∐ oiint:∯ aleph:ℵ Re:ℜ Im:ℑ wp:℘ imath:ı jmath:ȷ square:□ Box:□ blacksquare:■ diamond:⋄ checkmark:✓ top:⊤ bot:⊥ backslash:\\`);
const DOUBLE = table(`C:ℂ H:ℍ N:ℕ P:ℙ Q:ℚ R:ℝ Z:ℤ`);
const SCRIPT = table(`B:ℬ E:ℰ F:ℱ H:ℋ I:ℐ L:ℒ M:ℳ R:ℛ`);
const FUNCTIONS = new Set('sin cos tan cot sec csc cosec sinh cosh tanh coth arcsin arccos arctan log ln exp lim max min det gcd arg dim ker deg sup inf Pr'.split(' '));
const ACCENT = table(`vec:→ hat:^ bar:¯ overline:¯ dot:˙ ddot:¨ tilde:~ widehat:^ overrightarrow:→ overleftarrow:← widetilde:~ overleftrightarrow:↔`);
const SPACES = new Set([',', ';', ':', ' ', '!', 'quad', 'qquad']);
const SKIP = new Set(['displaystyle', 'textstyle', 'limits', 'nolimits', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr']);
const FENCE: Record<string, [string, string]> = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'], Bmatrix: ['{', '}'], Vmatrix: ['‖', '‖'], cases: ['{', ''], array: ['', ''], aligned: ['', ''] };
/** limits sit above and below these */
const BIG = new Set(['∑', '∏', '∐', '⋃', '⋂', '⨁', '⨂', 'lim', 'max', 'min']);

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
      // "x sin x", not "xsinx"
      const head = 'c' in node ? node.c[0] : node;
      const named = head !== undefined && head.t === 'mi' && FUNCTIONS.has(head.v);
      const last = out[out.length - 1];
      if (named && last && last.t !== 'mo' && last.t !== 'mtext') out.push({ t: 'mtext', v: '\u2009' });
      out.push(node);
      if (named) out.push({ t: 'mtext', v: '\u2009' });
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
    if (['text', 'textrm', 'textbf', 'textit', 'mathrm', 'mbox', 'operatorname', 'mathbf', 'mathit', 'boldsymbol'].includes(name)) {
      const from = i;
      const v = raw();
      if (!/[\\{}^_$]/.test(v)) return { t: name === 'mathit' ? 'mi' : 'mtext', v };
      // \mathbf{\hat{i}} and \mathrm{m^2} hold maths of their own; plain text commands must not
      if (name.startsWith('text') || name === 'mbox') throw new Bad();
      i = from;
      return argument();
    }
    if (name === 'mathbb' || name === 'mathcal' || name === 'mathscr') {
      const v = raw().trim();
      const letters = name === 'mathbb' ? DOUBLE : SCRIPT;
      if (!Object.hasOwn(letters, v)) throw new Bad();
      return { t: 'mi', v: letters[v]! };
    }
    if (name === 'binom' || name === 'dbinom' || name === 'tbinom') {
      const rows = [[argument()], [argument()]];
      return { t: 'mrow', c: [{ t: 'mo', v: '(' }, { t: 'mtable', rows }, { t: 'mo', v: ')' }] };
    }
    if (name === 'overset' || name === 'stackrel') {
      const over = argument();
      return { t: 'mover', c: [argument(), over] };
    }
    if (name === 'underset') {
      const under = argument();
      return { t: 'munder', c: [argument(), under] };
    }
    if (name === 'xrightarrow' || name === 'xleftarrow') {
      space();
      let below: MNode | undefined;
      if (tokens[i] === '[') {
        i++;
        below = row(until([']']));
        expect(']');
      }
      const arrow: MNode = { t: 'mo', v: name === 'xrightarrow' ? '⟶' : '⟵' };
      const above = argument();
      return below ? { t: 'munderover', c: [arrow, below, above] } : { t: 'mover', c: [arrow, above] };
    }
    if (name === 'overbrace') return { t: 'mover', c: [argument(), { t: 'mo', v: '⏞' }] };
    if (name === 'underbrace') return { t: 'munder', c: [argument(), { t: 'mo', v: '⏟' }] };
    if (name === 'not') {
      const node = atom();
      if (!('v' in node)) throw new Bad();
      return { t: node.t, v: `${node.v}̸`.normalize('NFC') };
    }
    if (name === 'bmod') return { t: 'mtext', v: ' mod ' };
    if (name === 'pmod') return { t: 'mrow', c: [{ t: 'mtext', v: ' (mod ' }, argument(), { t: 'mo', v: ')' }] };
    if (name === 'ce') return row(chemistry(raw()));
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

/** The simple part of \ce{...}: formulae, charges, coefficients, + and reaction arrows. */
function chemistry(src: string): MNode[] {
  const out: MNode[] = [];
  const re = /(<=>|<->|->|<-)|\^\{?(\d*[+-]|\d+)\}?|_\{?(\d+)\}?|([A-Za-z]+)|(\d+(?:\.\d+)?)|([()[\]+\-=.·,])|(\s+)/y;
  const arrows: Record<string, string> = { '->': '⟶', '<-': '⟵', '<=>': '⇌', '<->': '↔' };
  let attached = false;
  while (re.lastIndex < src.length) {
    const m = re.exec(src);
    if (!m) throw new Bad();
    const [, arrow, sup, sub, word, number, mark, blank] = m;
    const last = out[out.length - 1];
    const lower = sub ?? (attached ? number : undefined);
    // a sign written straight after a formula, as in Na+, is its charge
    const charge = sup ?? (attached && (mark === '+' || mark === '-') && /^(\s|$)/.test(src.slice(re.lastIndex)) ? mark : undefined);
    if (lower || charge) {
      if (!last) throw new Bad();
      out[out.length - 1] = { t: lower ? 'msub' : 'msup', c: [last, { t: 'mn', v: (lower ?? charge)!.replace('-', '−') }] };
    } else if (arrow) out.push({ t: 'mo', v: arrows[arrow]! });
    else if (word) out.push({ t: 'mtext', v: word });
    else if (number) out.push({ t: 'mn', v: number });
    else if (mark) out.push({ t: 'mo', v: mark === '-' ? '−' : mark });
    else if (blank) out.push({ t: 'mtext', v: ' ' });
    attached = Boolean(word || sub || (attached && number) || mark === ')' || mark === ']');
  }
  return out;
}

/** Splits text into plain runs and maths. Maths that cannot be drawn faithfully is kept as its source. */
export function parseRich(text: string): Rich {
  const out: Rich = [];
  const maths = /\$\$([\s\S]+?)\$\$|\$((?:\\[\s\S]|[^$\\])+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
  let from = 0;
  const plain = (s: string) => {
    if (!s) return;
    // LaTeX left outside $ signs is marked as source rather than passed off as ordinary words
    if (/\\[a-zA-Z]{2,}|[\^_]\{/.test(s)) out.push({ source: s });
    else out.push(s.replace(/\\\$/g, '$'));
  };
  for (const m of text.matchAll(maths)) {
    if (text[m.index - 1] === '\\') continue;
    plain(text.slice(from, m.index));
    try {
      out.push({ math: parseMath(m[1] ?? m[2] ?? m[3] ?? m[4]!), display: m[1] !== undefined || m[4] !== undefined });
    } catch (error) {
      if (!(error instanceof Bad)) throw error;
      out.push({ source: m[0] });
    }
    from = m.index + m[0].length;
  }
  plain(text.slice(from));
  return out;
}
