import Link from "next/link";
import ExamSelector from "./ExamSelector";
import Icon from "./Icon";
import { FAQ, PRICING_STEPS, PROBLEMS, STATS, STEPS, TRIAL_PERKS } from "@/lib/content";

export function Stats() {
  return (
    <section className="strip" aria-label="At a glance">
      <div className="wrap">
        <div className="strip-in" data-rv>
          {STATS.map((s) => (
            <div key={s.value}>
              <b className="grad">{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Journey() {
  return (
    <section className="alt">
      <div className="wrap">
        <div className="sec-head" data-rv>
          <span className="eyebrow">Your track</span>
          <h2>Built for Your Academic Journey</h2>
          <p className="mut">Pick where you are. We’ll show what fits.</p>
        </div>
        <ExamSelector />
      </div>
    </section>
  );
}

export function Problems() {
  return (
    <section>
      <div className="wrap">
        <div className="sec-head" data-rv>
          <span className="eyebrow">The problem</span>
          <h2>Preparation Is Already Hard. Your Tools Shouldn’t Be.</h2>
          <p className="mut">Less scrolling. More solving.</p>
        </div>
        <div className="cards c3">
          {PROBLEMS.map((p, i) => (
            <div className="card" key={p.t} data-rv>
              <span className="num">{String(i + 1).padStart(2, "0")}</span>
              <h3>{p.t}</h3>
              <p className="mut">{p.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Tools() {
  return (
    <section className="alt" id="tools">
      <div className="wrap">
        <div className="sec-head" data-rv>
          <span className="eyebrow">The toolkit</span>
          <h2>One Platform. Endless Possibilities.</h2>
          <p className="mut">Your notes deserve better than 150 printed slides.</p>
        </div>
        <div className="bento">
          <div className="card w4" data-rv>
            <div className="ibox">
              <Icon name="file" />
            </div>
            <span className="pill live">Live in v1</span>
            <span className="pill">Class 11</span>
            <span className="pill">Class 12</span>
            <span className="pill">JEE</span>
            <span className="pill">NEET</span>
            <h3>PDF Studio</h3>
            <p className="mut">
              Invert dark lecture slides, fit several on one sheet, and merge, split or compress PDFs. Files stay on your
              device.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
              <a className="btn pri" href="/pdf-studio">
                Open PDF Studio
              </a>
              <a className="btn" href="/pdf-studio/notes?preset=invert">
                Invert a PDF
              </a>
            </div>
          </div>

          <div className="card" data-rv>
            <div className="ibox">
              <Icon name="test" />
            </div>
            <span className="pill live">Live in v1</span>
            <h3 style={{ marginTop: 6 }}>PDF to CBT</h3>
            <p className="mut">
              Upload a question paper, review the extracted questions, add the key, then sit it in an NTA-style interface.
              Not affiliated with NTA.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
              <a className="btn pri" href="/exam-studio">
                Open Exam Studio
              </a>
              <a className="btn" href="/exam-studio/custom">
                Custom test
              </a>
            </div>
          </div>

          <div className="card" data-rv>
            <div className="ibox">
              <Icon name="target" />
            </div>
            <span className="pill live">Live in v1</span>
            <h3 style={{ marginTop: 6 }}>PYQ Test Generator</h3>
            <p className="mut">
              Filter by exam, chapter, year and difficulty, then attempt in CBT mode. Works where licensed question data
              exists.
            </p>
          </div>

          <div className="card w4" id="community" data-rv>
            <div className="ibox">
              <Icon name="users" />
            </div>
            <span className="pill live">Live in v1</span>
            <h3 style={{ marginTop: 6 }}>Student Community</h3>
            <p className="mut">
              Topic rooms, doubt threads and accountability groups. Display names only. Direct messages are off for minors
              by default. Report, mute and block are built in.
            </p>
          </div>

          <div className="card" data-rv>
            <div className="ibox">
              <Icon name="spark" />
            </div>
            <span className="pill">Coming soon</span>
            <h3 style={{ marginTop: 6 }}>More tools</h3>
            <div className="chips">
              {["Revision planner", "Mistake notebook", "Flashcards", "Syllabus tracker"].map((c) => (
                <span key={c} className="chip soon">
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section>
      <div className="wrap">
        <div className="sec-head" data-rv>
          <span className="eyebrow">Getting started</span>
          <h2>How It Works</h2>
        </div>
        <div className="cards c3 steps">
          {STEPS.map((s) => (
            <div className="card" key={s.t} data-rv>
              <div className="step-n" aria-hidden="true" />
              <h3>{s.t}</h3>
              <p className="mut">{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Trial() {
  return (
    <section className="alt" id="trial">
      <div className="wrap">
        <div className="trial" data-rv>
          <span className="eyebrow">Free trial</span>
          <h2>
            3 Days. Every Tool. <span className="grad">Zero Restrictions.</span>
          </h2>
          <p className="mut" style={{ marginTop: 12 }}>
            Experience a smarter way to prepare before deciding whether to upgrade.
          </p>
          <ul>
            {TRIAL_PERKS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <Link className="btn pri lg" href="/login?mode=signup">
            Start My Free Trial
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Pricing() {
  return (
    <section id="pricing">
      <div className="wrap">
        <div className="sec-head" data-rv>
          <span className="eyebrow">Pricing</span>
          <h2>No surprises. Ever.</h2>
          <p className="mut">Here’s exactly what happens, from your first minute to day four.</p>
        </div>
        <div className="cards c3 tl">
          {PRICING_STEPS.map((p) => (
            <div className="card" key={p.when} data-rv>
              <span className="when">{p.when}</span>
              <h3>{p.t}</h3>
              <p className="mut">{p.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="alt">
      <div className="wrap">
        <div className="sec-head center" data-rv>
          <span className="eyebrow">FAQ</span>
          <h2>Questions, answered</h2>
        </div>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q} data-rv>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="final">
      <div className="wrap">
        <div className="box" data-rv>
          <h2>Practise like it’s exam day.</h2>
          <p>One less thing to worry about during preparation.</p>
          <Link className="btn lg" href="/login?mode=signup">
            Start Your 3-Day Free Trial
          </Link>
        </div>
      </div>
    </section>
  );
}
