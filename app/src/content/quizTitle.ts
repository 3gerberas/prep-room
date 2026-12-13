/** Each rule turns one family of library quiz titles into the short name shown inside its own collection. */
const RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^GRE Quant Flashcards (Groups? [\d-]+) Quiz$/, m => m[1]],
  [/^TOEFL Study Plan: (Group \d+) Vocab Quiz$/, m => m[1]],
  [/^\(I'm Overwhelmed\) Vocab Progress Quiz #(\w+)$/, m => `Quiz ${m[1]}`],
  [/^\(I'm Overwhelmed\) Module Vocab Quiz #(\d+) \([Ww]ords ([\d-]+)\)$/, m => `Module ${m[1]} · Words ${m[2]}`],
  [
    /^(?:GRE )?(?:Sentence Equivalence|SE) Quiz[:\s-]*\(?Groups? 0*(\d+)(?:-0*(\d+))?\)?(?:\s+#(\d+))?(?:[\s-]+([A-Z]{4}))?$/,
    m => [`Groups ${m[1]}${m[2] ? `-${m[2]}` : ''}`, m[3] && `#${m[3]}`, m[4] && `· ${m[4]}`].filter(Boolean).join(' '),
  ],
];

/** The short name of a quiz for a list that already says which collection it is in. A title no rule knows is shown as it is. */
export function quizName(title: string): string {
  for (const [pattern, name] of RULES) {
    const m = title.match(pattern);
    if (m) return name(m);
  }
  return title;
}

/** A collection that holds two kinds of quiz gets a heading for each; most hold one kind and need none. */
export function quizFamily(title: string): string {
  return /Module Vocab Quiz/.test(title) ? 'Module Quizzes' : /Vocab Progress Quiz/.test(title) ? 'Progress Quizzes' : '';
}
