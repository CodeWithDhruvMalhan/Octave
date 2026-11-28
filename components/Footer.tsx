import { BRAND, FOOTER_COLS } from "@/lib/content";

export default function Footer() {
  return (
    <footer className="ftr">
      <div className="wrap">
        <div className="fg">
          <div>
            <a className="logo" href="#top">
              <i>∑</i>
              <span>{BRAND}</span>
            </a>
            <p className="mut" style={{ maxWidth: 300 }}>
              Study tools for Class 11–12, JEE, NEET and CBSE boards.
            </p>
          </div>
          {FOOTER_COLS.map((col) => (
            <div key={col.title}>
              <b>{col.title}</b>
              {col.links.map((l) => (
                <a key={l.label} href={l.href}>
                  {l.label}
                </a>
              ))}
            </div>
          ))}
        </div>
        <p className="mut" style={{ marginTop: 32, fontSize: ".8rem" }}>
          Demo build. Legal pages and social links are placeholders until launch.
        </p>
      </div>
    </footer>
  );
}
