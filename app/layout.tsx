import type { Metadata, Viewport } from "next";
import { Geist, Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import "./template-skin.css";

const font = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-sans",
});

const geist = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-sans",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: "StudyForge – Study tools for JEE, NEET & board aspirants",
  description:
    "PDF Studio, PDF to CBT, custom PYQ tests and a safe student community. Try every tool free for 3 days.",
  openGraph: {
    title: "StudyForge – Study tools for JEE, NEET & board aspirants",
    description:
      "PDF Studio, PDF to CBT, custom PYQ tests and a safe student community. Try every tool free for 3 days.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1457D9" },
    { media: "(prefers-color-scheme: dark)", color: "#0F3F9E" },
  ],
};

// Runs before first paint: resolves the theme (saved choice, else system) so there is no flash.
const themeScript = `(function(){var d=document.documentElement;d.classList.add('js');try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}d.dataset.theme=t}catch(e){d.dataset.theme='light'}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${font.variable} ${geist.variable} ${playfair.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
            <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
