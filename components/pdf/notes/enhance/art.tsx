/** Small drawings for the option cards. They use the real layout code, so they never lie. */
import { DEFAULT_LAYOUT, chooseLayout, mm, placeSlide, planSheet, type LayoutChoice, type PaperStyle, type Separation } from "@/lib/pdf/layout";

/** a widescreen lecture slide */
const SLIDE = { w: 960, h: 540 };

export function LayoutArt({ choice }: { choice: LayoutChoice }) {
  const own = choice.id === "original";
  const layout = chooseLayout({ ...DEFAULT_LAYOUT, marginMm: 12, gapMm: 6 }, choice);
  const plan = planSheet(layout, SLIDE);
  const width = own ? plan.width * 1.08 : plan.width;
  const height = own ? plan.height * 1.08 : plan.height;
  const y = (v: number, h: number) => plan.height - v - h;
  return (
    <span className="art layout-art" aria-hidden="true">
      <svg viewBox={own ? `${(plan.width - width) / 2} ${(plan.height - height) / 2} ${width} ${height}` : `0 0 ${width} ${height}`}>
        {!own && <rect className="paper" x={2} y={2} width={plan.width - 4} height={plan.height - 4} rx={18} />}
        {plan.cells.map((cell, i) => {
          const b = placeSlide(layout, cell, SLIDE);
          return (
            <g key={i}>
              <rect className="slide" x={b.x} y={y(b.y, b.h)} width={b.w} height={b.h} rx={own ? 20 : 8} />
              {plan.cells.length <= 9 && (
                <text x={b.x + b.w / 2} y={y(b.y, b.h) + b.h / 2} fontSize={Math.min(b.h * 0.62, own ? 200 : 70)}>
                  {i + 1}
                </text>
              )}
            </g>
          );
        })}
        {plan.notes && (
          <g className="notes">
            <rect x={plan.notes.x} y={y(plan.notes.y, plan.notes.h)} width={plan.notes.w} height={plan.notes.h} rx={8} />
            {[0.25, 0.45, 0.65, 0.85].map((t) => (
              <line
                key={t}
                x1={plan.notes!.x + mm(4)}
                x2={plan.notes!.x + plan.notes!.w - mm(4)}
                y1={y(plan.notes!.y, plan.notes!.h) + plan.notes!.h * t}
                y2={y(plan.notes!.y, plan.notes!.h) + plan.notes!.h * t}
              />
            ))}
          </g>
        )}
      </svg>
    </span>
  );
}

export function PaperArt({ style }: { style: PaperStyle }) {
  const lines = (n: number, vertical = false) =>
    Array.from({ length: n }, (_, i) => {
      const at = ((i + 1) * (vertical ? 56 : 40)) / (n + 1);
      return vertical ? <line key={`v${i}`} x1={at} x2={at} y1={0} y2={40} /> : <line key={`h${i}`} x1={0} x2={56} y1={at} y2={at} />;
    });
  return (
    <span className="art" aria-hidden="true">
      <svg viewBox="-1 -1 58 42" className="paper-art">
        <rect width={56} height={40} rx={5} />
        {style === "dots" && [10, 20, 30].flatMap((y) => [11, 22, 34, 45].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.3} />))}
        {style === "squared" && [lines(3), lines(4, true)]}
        {style === "narrow" && lines(6)}
        {style === "wide" && lines(3)}
      </svg>
    </span>
  );
}

export function SeparationArt({ kind }: { kind: Separation }) {
  const round = kind === "rounded" ? 6 : 1;
  return (
    <span className="art" aria-hidden="true">
      <svg viewBox="-1 -1 46 34" className={`sep-art ${kind}`}>
        {kind === "none" &&
          [0, 24].flatMap((x) => [0, 18].map((y) => <rect key={`${x}-${y}`} className="block" x={x} y={y} width={20} height={14} rx={2} />))}
        {kind === "lines" && <path d="M0 0H44V32H0Z M22 0V32 M0 16H44" />}
        {(kind === "sharp" || kind === "rounded") && (
          <>
            <rect x={1} y={2} width={42} height={28} rx={round} />
            <path className="text" d="M9 12H28 M9 20H35" />
          </>
        )}
      </svg>
    </span>
  );
}
