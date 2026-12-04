/** The instructions for reading one page, shared by the student's own key and the site's AI route. */
export const PROMPT = `This is one page of an exam paper (JEE, NEET, school or college) or its answer key, as a picture.

Return JSON with:
- role: "instructions" for a cover, general instructions, marking scheme or OMR rules; "questions" for a page with exam questions; "answer_key" for a page that is mainly a table of answers; "solutions" for worked solutions; "other" for anything else.
- questions: every question that STARTS on this page, written out as text, in reading order (left column first, then right; text above a full-width banner such as "PART-II (CHEMISTRY)" comes before text below it).
  - "num": the printed question number. "box_2d": [ymin, xmin, ymax, xmax] of that printed number only, 0 to 1000.
  - "type": "single" when it has options and one is correct, "multiple" when the question or the section instruction says one or more options can be correct, "numeric" when the answer is a number typed in (integer or decimal type, or no options at all). Never call a question without options "single".
  - "options": 2 to 5, the number of options printed (omit for numeric).
  - "section": short name such as "Physics Section A" if the page shows one.
  - "text": the whole question copied exactly, without its number and without the options. Keep every symbol: integrals with both limits, sums, roots, vectors, Greek letters, units, arrows, chemical formulae. Nothing may be skipped or simplified. Write ALL maths in LaTeX between $ signs, for example $\\int_0^{\\pi} \\sin x\\,dx$, $\\sqrt{x^2+1}$, $\\lim_{x \\to 0}$, $\\frac{a}{b}$, $\\vec{F}$, $\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}$. Every backslash must be escaped for JSON (a LaTeX command has two backslashes inside a JSON string). Include any paragraph the question depends on, and write tables such as List-I / List-II line by line.
  - "choices": the options in printed order as strings, without their (A) or (1) labels, maths in LaTeX between $ signs. Empty for a numeric question. If an option is only a diagram, write "(see figure)" and include that diagram in "figures".
  - "figures": one {"box_2d": [ymin, xmin, ymax, xmax]} (0 to 1000 of the page) for each drawing, circuit, graph, structure or photo belonging to the question, tight around it with its labels. Empty when there is none. Equations, integrals, fractions, matrices and other symbols are TEXT, never figures.
  - "complete": false if the question continues on the NEXT PAGE, or any part is unreadable; otherwise true. A question that continues in the next column of this same page is complete: join its parts.
  - "answer": only if the answer for this question is printed on this page (a solution line or "Ans."), else omit.
  Do NOT list numbered instructions, items inside a List-I / List-II table, options (A)-(D), step numbers or page numbers. A question continuing from the previous page is not listed here.
- continued: only when the top of this page is the rest of a question that started on the previous page: {"text", "choices", "figures"} for just that remaining part, written the same way. Otherwise omit.
- key: only for answer tables: one item per answer, "num" and "answer" exactly as printed, such as "A", "A, C, D" or "2.50". Empty otherwise.`;
