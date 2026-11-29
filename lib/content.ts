export const BRAND = "StudyForge";

export const NAV = [
  { href: "#top", label: "Home" },
  { href: "#tools", label: "Explore Tools" },
  { href: "/pdf-studio", label: "PDF Studio" },
  { href: "/exam-studio", label: "Exam Studio" },
  { href: "#community", label: "Community" },
  { href: "#pricing", label: "Pricing" },
];

export const STATS = [
  { value: "3 days", label: "Full-access free trial" },
  { value: "0 cards", label: "Needed to get started" },
  { value: "4 tracks", label: "Class 11, Class 12, JEE, NEET" },
  { value: "8-up", label: "Slides per printed page" },
];

export type Exam = {
  key: string;
  badge: string;
  blurb: string;
  tools: string[];
  soon: string[];
};

export const EXAMS: Exam[] = [
  {
    key: "Class 11th",
    badge: "11",
    blurb: "Foundation concepts and NCERT-first revision",
    tools: ["PDF Studio", "PDF to CBT", "PYQ Tests", "Community"],
    soon: ["Revision planner"],
  },
  {
    key: "Class 12th",
    badge: "12",
    blurb: "Boards plus entrance prep together",
    tools: ["PDF Studio", "PDF to CBT", "PYQ Tests", "Community"],
    soon: ["Syllabus tracker", "Mistake notebook"],
  },
  {
    key: "JEE",
    badge: "∫",
    blurb: "Main and Advanced, mock-test heavy",
    tools: ["PDF Studio", "PDF to CBT", "PYQ Tests", "Community"],
    soon: ["Formula organiser"],
  },
  {
    key: "NEET",
    badge: "🧬",
    blurb: "Biology-heavy, NCERT line by line",
    tools: ["PDF Studio", "PDF to CBT", "PYQ Tests", "Community"],
    soon: ["Flashcard generator"],
  },
];

export const PROBLEMS = [
  { t: "150 slides, 150 pages", d: "Lecture slides waste paper and ink when printed one per page." },
  { t: "Static PDF papers", d: "Practising on a PDF is not practising like exam day." },
  { t: "Scattered resources", d: "Notes in one app, papers in another, backlogs everywhere." },
  { t: "Hard-to-find questions", d: "Finding the right PYQs for one chapter takes longer than solving them." },
  { t: "No useful analysis", d: "A score alone doesn’t show where your marks leak." },
  { t: "Studying alone", d: "Hard to find people preparing for the same exam, safely." },
];

export const STEPS = [
  { t: "Sign up", d: "Google, phone OTP or email. No card needed." },
  { t: "Personalise", d: "Pick Class 11 or 12 and your target exams. Four short steps." },
  { t: "Start using tools", d: "Your workspace opens with the tools that match your exam." },
];

export const TRIAL_PERKS = [
  "Full access to available tools",
  "No payment details required",
  "No automatic charges",
  "Transparent trial expiry",
  "Personalised dashboard",
  "Your files stay yours after expiry",
];

export const PRICING_STEPS = [
  {
    when: "Day 0",
    t: "Start free",
    d: "Sign up and every available tool opens up. No card, no auto-charge.",
  },
  {
    when: "Hour 72",
    t: "Trial ends",
    d: "You see an upgrade screen with clear pricing. Plans will be announced before the trial ends for anyone.",
  },
  {
    when: "After",
    t: "You decide",
    d: "Keep your files, settings and data export. Upgrading is optional and never automatic.",
  },
];

export const FAQ = [
  {
    q: "Do I need to pay to start?",
    a: "No. Sign up and every available tool is open for 72 hours. No card, no auto-charge.",
  },
  {
    q: "What happens when the trial ends?",
    a: "You see an upgrade screen with clear pricing. Your files, settings and data export remain available.",
  },
  {
    q: "Is the CBT interface official?",
    a: "No. It is inspired by the functionality of computer-based exams and is not affiliated with NTA.",
  },
  {
    q: "Will the extracted questions be correct?",
    a: "Extraction can make mistakes, so you review and fix every question and the answer key before the test starts.",
  },
  {
    q: "Is the community safe for minors?",
    a: "Display names only, direct messages off by default for minors, moderated rooms, and report, mute and block tools.",
  },
];

export const FOOTER_COLS = [
  {
    title: "Product",
    links: [
      { href: "#tools", label: "Tools" },
      { href: "#community", label: "Community" },
      { href: "#pricing", label: "Pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "#top", label: "About Us" },
      { href: "#top", label: "Contact" },
      { href: "#top", label: "Help Centre" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "#top", label: "Privacy Policy" },
      { href: "#top", label: "Terms and Conditions" },
      { href: "#top", label: "Community Guidelines" },
      { href: "#top", label: "Refund Policy" },
    ],
  },
];
