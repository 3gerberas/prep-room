import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadStudy, type WritingTask1, type WritingTask2 } from '../../content/study';
import {
  answer,
  counts,
  dueTomorrow,
  markerJobs,
  markerKey,
  moreNew,
  newProgress,
  nextCard,
  packDeckId,
  pairKeys,
  stage,
  undone,
  withPerDay,
  type CardProgress,
  type Grade,
} from '../../engine/study';
import { entries, TASK1, unfinished, type Entry } from '../../engine/studyHistory';
import { loggedAnswer, loggedRound, newSessionId, type Carry } from '../../engine/studySessions';
import { LEVEL_NAMES, linkingGapCards, linkingGapQuestions } from '../../engine/studyLinkingGaps';
import { meaningQuestions } from '../../engine/studyMeanings';
import { packGapCards, packQuestions, usForms, usName } from '../../engine/studyPacks';
import { DEFAULT_KINDS, formalQuestions, linkingQuestions, WRITE_KINDS, wordQuestions } from '../../engine/studyWrite';
import {
  numberCards,
  numberPhraseCards,
  numberQuestions,
  askedWord,
  trendCards,
  trendFlipCards,
  trendGapCards,
  trendGapQuestions,
  trendGroups,
  trendJobs,
} from '../../engine/studyTask1';
import { directionGapCards, isMapDeck, mapDecks, mapGapQuestions, mapWordCards, POINT_DECK, READ_DECK } from '../../engine/studyMaps';
import { setActivity } from '../../storage/activity';
import type { SaveState } from '../../storage/attempts';
import { adopt } from '../../storage/recovery';
import { useRemembered } from '../../storage/remembered';
import { saveFailureText } from '../../storage/saveFailure';
import { readCardProgress, StudyQueue } from '../../storage/study';
import { Segmented } from '../ielts/SpeakingControls';
import { FocusBar } from '../../components/FocusBar';
import { Icon } from '../../components/Icon';
import { CardSettings, headsOf, PackList, titleCase } from './PackFinder';
import { PackWindow } from './PackWindow';
import { DeckList, Done, LearnedCount, Quiz, QuizStart, Review, Today, type Card } from './Cards';
import { JobWords, PackBack } from './Gap';
import { BandSix, FormalPairs, FormParts, Linking, Rules, WordFamilies } from './Sheets';
import { pointCard, readCard, sentenceCard } from './MapCards';
import { StudySessions } from './StudySessions';
import { MapsSheet, NumbersSheet, StructureSheet, TrendsSheet } from './Task1';
import { DiagramChoice, TrendFigure, TrendWords } from './TrendFigure';
import { FormalWrite, LinkingWrite, MapsWrite, NumbersWrite, TrendsWrite, WordsWrite, WriteRound, type WriteRun } from './Write';

const SHEETS = [
  ['words', 'Word List'],
  ['formal', 'Formal Words'],
  ['linking', 'Linking Words'],
  ['rules', 'Essay Rules'],
  ['band6', 'Band 6 to 7'],
] as const;
const SHEETS1 = [
  ['structure', 'Report Structure'],
  ['trends', 'Trend Words'],
  ['numbers', 'Numbers and Dates'],
  ['maps', 'Describing Maps'],
] as const;
type Sheet = (typeof SHEETS)[number][0];
type Sheet1 = (typeof SHEETS1)[number][0];
type Mode = 'read' | 'cards' | 'quiz' | 'write';
/** What Numbers and Dates' cards show on the front in the two ways: the way to say it first (the default), then the number. */
const FRONT1: [string, string] = ['Phrase', 'Number'];
/** Trend Words' Cards: a flip card for each movement, a Write card for a word, or the two mixed (a flip card, then a Write card of the same movement). Each is a deck of its own. */
type CardType = 'flip' | 'write' | 'mixed';
const DECK_OF: Record<CardType, string> = { flip: 'diagrams', write: 'gaps', mixed: 'mixed' };
const ABOUT1: Record<Sheet1, string> = {
  structure: 'How a Task 1 report is built, and the phrases for each part.',
  trends: 'Words for going up, going down and staying the same, by size and by part of speech.',
  numbers: 'Fractions, approximations, dates and the small rules for numbers.',
  maps: 'Directions, places, and the verbs for what was built, removed or changed.',
};
const MODES1: Record<Sheet1, readonly (readonly [Mode, string])[]> = {
  structure: [['read', 'Read']],
  trends: [
    ['read', 'Read'],
    ['cards', 'Cards'],
    ['write', 'Write'],
    ['quiz', 'Quiz'],
  ],
  numbers: [
    ['read', 'Read'],
    ['cards', 'Cards'],
    ['write', 'Write'],
  ],
  maps: [
    ['read', 'Read'],
    ['cards', 'Cards'],
    ['write', 'Write'],
  ],
};
const ABOUT: Record<Sheet, string> = {
  words: 'The Academic Word List: ten sublists of headwords, each with its word family by part of speech.',
  formal: 'Everyday words and phrases, each with a formal one to use in an essay.',
  linking: 'Words that join ideas, by the job they do, from basic to most formal.',
  rules: 'Rules for an academic essay, each with what to write instead.',
  band6: 'A sample answer marked by band, then Pauline Cullen’s corrections.',
};
const MODES: Partial<Record<Sheet, readonly (readonly [Mode, string])[]>> = {
  words: [
    ['cards', 'Cards'],
    ['write', 'Write'],
  ],
  formal: [
    ['read', 'Read'],
    ['cards', 'Cards'],
    ['write', 'Write'],
  ], // Cards was Practise until 2026-12-06 (the user)
  linking: [
    ['read', 'Read'],
    ['cards', 'Cards'],
    ['write', 'Write'],
    ['quiz', 'Quiz'],
  ],
};
/** The saved card progress of each sheet that has cards. */
const ID = {
  words: 'writing-2/words',
  formal: 'writing-2/formal',
  linking: 'writing-2/linking',
  trends: 'writing-1/trends',
  numbers: 'writing-1/numbers',
  maps: 'writing-1/maps',
} as const;
type CardSheet = keyof typeof ID;

/** Card progress: read from this device, saved one answer at a time, reloaded when a sync or a restore changes it. */
function useCardProgress() {
  const [records, setRecords] = useState<Record<string, CardProgress>>({}),
    [save, setSave] = useState<SaveState>({ status: 'saved' }),
    [error, setError] = useState('');
  const queue = useRef<StudyQueue | null>(null);
  if (!queue.current) queue.current = new StudyQueue(setSave);
  const load = () =>
    readCardProgress().then(
      rows => {
        adopt('study', rows);
        setRecords(Object.fromEntries(rows.map(r => [r.id, r])));
        setError('');
      },
      e => setError((e as Error).message),
    );
  useEffect(() => {
    void load();
    const imported = () => {
      if (!queue.current?.pending) void load();
    };
    window.addEventListener('gre-imported', imported);
    return () => window.removeEventListener('gre-imported', imported);
  }, []);
  useEffect(() => {
    setActivity('study', { pending: save.status === 'saving', error: save.status === 'error', active: false, timed: false });
  }, [save]);
  useEffect(() => () => setActivity('study', { pending: false, error: false, active: false, timed: false }), []);
  const of = (sheet: CardSheet) => records[ID[sheet]] ?? newProgress(ID[sheet]);
  const change = (sheet: CardSheet, next: (p: CardProgress) => CardProgress) => {
    const p = next(of(sheet));
    setRecords(r => ({ ...r, [p.id]: p }));
    queue.current!.enqueue(p);
  };
  return { of, change, save, error, retry: () => queue.current!.retry(), reload: load };
}

function SpeakingSoon({ toWriting }: { toWriting: () => void }) {
  return (
    <div className="task-empty">
      <h2>Speaking</h2>
      <p>No study sheets for Speaking yet. They will go here, beside Writing’s.</p>
      <button type="button" onClick={toWriting}>
        Go to Writing
      </button>
    </div>
  );
}

/** A Write round or the quiz, running full screen; `n` starts a new one fresh. */
type Run =
  { kind: 'write'; write: WriteRun; n: number; carry?: Carry } | { kind: 'quiz'; n: number; resume?: { markers: string[]; carry: Carry } };

/**
 * IELTS Study (`#ielts-study`), from the Study tile on the IELTS page: a skill (Writing for now), its task, and the task's study sheets to read and practise.
 * Cards, Write and Quiz are set up on the page; once started they run full screen, like a GRE quiz, with Exit at the left of the top bar (the user, 2026-12-05).
 */
export const Study = (props: { back: () => void; onFocus: (on: boolean) => void }) => (
  <DiagramChoice>
    <StudyPage {...props} />
  </DiagramChoice>
);
function StudyPage({ back, onFocus }: { back: () => void; onFocus: (on: boolean) => void }) {
  const [task, setTask] = useRemembered<'1' | '2'>('study-task', '2', v => v === '1' || v === '2');
  const [skill, setSkill] = useRemembered<'writing' | 'speaking'>('study-skill', 'writing', v => v === 'writing' || v === 'speaking');
  const [sheet, setSheet] = useRemembered<Sheet>('study-sheet', 'words', v => SHEETS.some(([id]) => id === v));
  const [front, setFront] = useRemembered<'answer' | 'term'>('study-front', 'answer', v => v === 'answer' || v === 'term'); // Numbers and Dates, Describing Maps: the group (or the way to say it) first, or the word first
  const [cardType, setCardType] = useRemembered<CardType>('study-card-type', 'flip', v => v === 'flip' || v === 'write' || v === 'mixed');
  const [sheet1, setSheet1] = useRemembered<Sheet1>('study-sheet-1', 'structure', v => SHEETS1.some(([id]) => id === v));
  const [wordCard, setWordCard] = useRemembered<'packs' | 'forms'>('study-words-card', 'packs', v => v === 'packs' || v === 'forms'); // Word List cards: a pack's words, or a word and the form to give
  const [packFront, setPackFront] = useRemembered<'word' | 'meaning'>('study-pack-front', 'word', v => v === 'word' || v === 'meaning'); // which side of a pack card comes first
  const [packText, setPackText] = useRemembered<string>('study-packs', '', v => /^[a-z,-]*$/.test(v)),
    [winHead, setWinHead] = useState(''),
    [studying, setStudying] = useState<string[]>([]); // Word List cards: the packs ticked (none means all), the pack whose window is open, and the packs being studied
  const [mapDeck, setMapDeck] = useRemembered<string>('study-map-deck', 'group-1', isMapDeck); // Describing Maps' Cards: the deck being studied
  const [sublist, setSublist] = useRemembered<string>('study-sublist', '1', v => /^([1-9]|10)$/.test(v));
  const [wanted, setMode] = useState<Mode>('read'),
    [railOpen, setRailOpen] = useState(false),
    [skillOpen, setSkillOpen] = useState(true),
    [speakOpen, setSpeakOpen] = useState(true);
  const [step, setStep] = useState<'today' | 'study'>('today'),
    [pinned, setPinned] = useState<string | null>(null),
    [run, setRun] = useState<Run | null>(null);
  const history = useRef<{ sheet: CardSheet; before: CardProgress; key: string }[]>([]),
    sessionId = useRef(''),
    resumeId = useRef(''),
    [showHistory, setShowHistory] = useState(false);
  const [loaded, setLoaded] = useState<{ one: WritingTask1; two: WritingTask2 } | null>(null),
    [loadError, setLoadError] = useState(''),
    data = loaded?.two ?? null,
    one = loaded?.one ?? null;
  const cards = useCardProgress();
  useEffect(() => {
    loadStudy().then(setLoaded, () => setLoadError('The study sheets could not be loaded. Reload the page to try again.'));
  }, []);

  const deck = useMemo(
    () =>
      data && {
        /** Packs cards (the user, 2026-12-07): one word a card, the word in front, its meaning with synonyms and antonyms behind; one pack or all of them. */
        packs: (heads: string[]): Card[] =>
          packGapCards(heads.length ? heads : data.words.sublists.flatMap(x => x.words.map(w => w.word)), data.packs).map(c =>
            packFront === 'word'
              ? {
                  key: c.key,
                  front: c.word,
                  hint: `${c.group} · ${c.pack!.name} pack`,
                  back: c.def!,
                  wide: true,
                  sentence: true,
                  body: <PackBack c={c} />,
                }
              : {
                  key: c.key,
                  front: c.def!,
                  hint: `${c.group} · starts with ${c.word[0]}`,
                  back: c.word,
                  wide: true,
                  sentence: true,
                  body: <PackBack c={c} meaningFirst />,
                },
          ),
        /** Forms cards (the user, 2026-12-07): the word, under it the form wanted, and at the back the answer; one pack or all. */
        forms: (heads: string[]): Card[] =>
          wordQuestions(data.parts, heads.length ? heads : data.words.sublists.flatMap(x => x.words.map(w => w.word)))
            .filter(q => DEFAULT_KINDS.includes(q.kind!))
            .map(q => ({ key: `f:${q.key}`, front: q.prompt, hint: WRITE_KINDS.find(([k]) => k === q.kind)![1], back: q.answer })),
        formalKeys: pairKeys(data.formal.pairs),
        jobs: markerJobs(data.linking.table),
      },
    [data, packFront],
  );
  const picked = useMemo(() => (data ? headsOf(packText, data.packs) : []), [data, packText]),
    setPicked = (v: string[]) => setPackText(v.join(','));
  const keyMap = useMemo(() => {
    // each pack's card keys, for the counts on its row (the cards themselves are built only when studied)
    const m = new Map<string, string[]>();
    if (!data) return m;
    const all = data.words.sublists.flatMap(x => x.words.map(w => w.word));
    if (wordCard === 'forms')
      for (const q of wordQuestions(data.parts, all)) {
        if (DEFAULT_KINDS.includes(q.kind!)) m.set(q.family!, [...(m.get(q.family!) ?? []), `f:${q.key}`]);
      }
    else
      for (const h of all)
        m.set(
          h,
          data.packs.packs[h].cards.map(c => `k:${h}:${c.pos}:${c.w}`),
        );
    return m;
  }, [data, wordCard]);
  const keysFor = (hs: string[]) => (hs.length ? hs : packHeads).flatMap(h => keyMap.get(h) ?? []);
  const wordsOf = (heads: string[]): Card[] => (!deck ? [] : wordCard === 'forms' ? deck.forms(heads) : deck.packs(heads));
  const wordDeck = (heads: string[]) => packDeckId(wordCard === 'forms' ? 'f' : packFront === 'word' ? 'k' : 'kr', heads);
  const packName = (heads: string[]) =>
    `${wordCard === 'forms' ? 'Forms: ' : ''}${heads.length === 0 ? 'All Packs' : heads.length === 1 && data ? `${titleCase(data.packs.packs[heads[0]].name)} Pack` : `${heads.length} Packs`}`;
  const packHeads = useMemo(
    () => (data ? data.words.sublists.flatMap(x => x.words.map(w => w.word)).filter(h => data.packs.packs[h]?.cards.length) : []),
    [data],
  ); // despite, whereas, via and albeit have no forms, so no cards
  const formalCards = useMemo<Card[]>(
    () => (data && deck ? data.formal.pairs.map((p, i) => ({ key: deck.formalKeys[i], front: p.informal, back: p.formal })) : []),
    [data, deck],
  );
  /** Linking Words' cards in the three types (the user, 2026-12-07, like Trend Words'): Flip (a job such as Addition in front, every word of it by level at the back), Write (the sentence with the word to write) and Mixed (a flip, then a sentence for one of its words). */
  const linkCards = useMemo(() => {
    if (!data || !deck) return { flip: [], write: [], mixed: [] } as Record<CardType, Card[]>;
    const write = linkingGapCards(data.linking, data.linkingGaps).map<Card>(c => ({ key: c.key, front: c.word, back: c.gap, gap: c })),
      byKey = new Map(write.map(c => [c.key, c]));
    const rows = data.linking.table.map(r => ({
      r,
      card: {
        key: `j:${r.meaning}`,
        front: r.meaning,
        hint: 'Basic, more formal and most formal words',
        wide: true,
        back: [...new Set(r.levels.flat())].join(' · '),
        body: <JobWords job={{ name: r.meaning, levels: LEVEL_NAMES.map((name, i) => ({ name, words: r.levels[i] })) }} />,
      } satisfies Card,
    }));
    const flip = rows.map(x => x.card);
    const used = new Set<string>(),
      sentenceFor = (r: (typeof data.linking.table)[number]) => {
        // a word that does two jobs ("also") gives its sentence to the first only
        const c = r.levels
          .flat()
          .map(w => byKey.get(`s:${markerKey(w)}`))
          .find(x => x && !used.has(x.key));
        if (c) used.add(c.key);
        return c ? [c] : [];
      };
    return { flip, write, mixed: rows.flatMap(({ r, card }) => [card, ...sentenceFor(r)]) } as Record<CardType, Card[]>;
  }, [data, deck]);
  const linkingCards = linkCards[cardType],
    linkDeck = cardType === 'flip' ? 'jobs' : DECK_OF[cardType];

  /** Task 1's cards: each sheet's list for the Cards review, and the quiz's words with their groups. */
  const deck1 = useMemo(() => {
    if (!one) return null;
    const dirs = directionGapCards(one.mapGaps),
      mapWords = mapWordCards(one.maps, one.mapGaps);
    const trend = trendCards(one.trends),
      flips = trendFlipCards(one.trends),
      flip = flips.map<Card>(f => ({
        key: f.key,
        front: f.group.name,
        back: f.group.parts.flatMap(p => p.words).join(' · '),
        hint: f.group.parts.map(p => p.name.toLowerCase()).join(' and '),
        top: <TrendFigure shape={f.group.shape} labelled switcher />,
        body: <TrendWords group={f.group} />,
      }));
    const write = trendGapCards(one.trends, one.gaps).map<Card>(c => ({ key: c.key, front: c.word, back: c.gap, gap: c })),
      byKey = new Map(write.map(c => [c.key, c]));
    const mixed = flip.flatMap((f, i) => [f, byKey.get(`s:${askedWord(flips[i].group)}`)!]);
    return {
      byKey: new Map(trend.map(c => [c.key, c])),
      jobs: trendJobs(trend),
      groups: trendGroups(trend),
      trends: { flip, write, mixed },
      cards: {
        term: { numbers: numberCards(one.numbers).map<Card>(c => ({ key: c.key, front: c.front, back: c.say.join(' · ') })) },
        answer: { numbers: numberPhraseCards(one.numbers) } satisfies Record<string, Card[]>,
      },
      mapList: mapDecks(one.maps),
      maps: {
        [READ_DECK]: dirs.map(readCard),
        [POINT_DECK]: dirs.map(pointCard),
        ...Object.fromEntries(one.maps.groups.map((g, i) => [`group-${i + 1}`, mapWords.get(g.name)!.map(sentenceCard)])),
      } as Record<string, Card[]>,
    };
  }, [one]);
  const cards1 = (s: Sheet1): Card[] =>
    !deck1 || s === 'structure'
      ? []
      : s === 'trends'
        ? deck1.trends[cardType]
        : s === 'maps'
          ? Object.values(deck1.maps).flat()
          : deck1.cards[front][s];
  const deckIdOf = (s: Sheet1) => (s === 'trends' ? DECK_OF[cardType] : front === 'answer' ? 'groups' : 'all');
  const mapName = deck1?.mapList.find(d => d.id === mapDeck)?.name ?? '';
  const t1 = task === '1',
    cur: Sheet | Sheet1 = t1 ? sheet1 : sheet,
    modes = t1 ? MODES1[sheet1] : MODES[sheet];
  const mode: Mode = modes?.some(([m]) => m === wanted) ? wanted : (modes?.[0]?.[0] ?? 'read'); // a sheet without the chosen mode (Word List has no Read) opens on its first
  const toToday = () => {
    setStep('today');
    setPinned(null);
    history.current = [];
    setRun(null);
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    toToday();
  };
  const pickSheet = (s: Sheet) => {
    setShowHistory(false);
    setSkill('writing');
    setSheet(s);
    changeMode('read');
    setRailOpen(false);
  };
  const pickSheet1 = (s: Sheet1) => {
    setShowHistory(false);
    setSkill('writing');
    setTask('1');
    setSheet1(s);
    changeMode('read');
    setRailOpen(false);
  };
  const pickTask = (t: '1' | '2') => {
    setShowHistory(false);
    setSkill('writing');
    setTask(t);
    changeMode('read');
  };
  const speaking = skill === 'speaking' && !showHistory;
  const where = showHistory ? 'Sessions' : speaking ? 'Study Sheets' : (t1 ? SHEETS1 : SHEETS).find(([id]) => id === cur)![1];
  const practising = mode === 'cards' && (t1 ? sheet1 !== 'structure' : !!MODES[sheet]) && step === 'study',
    focused = practising || !!run;
  useEffect(() => {
    sessionId.current = practising ? resumeId.current || newSessionId() : '';
    resumeId.current = '';
  }, [practising]); // each time Study Now opens a deck, a new session (Continue goes on with the old one)
  useEffect(() => {
    onFocus(focused);
  }, [focused]);
  useEffect(() => () => onFocus(false), []);
  const start = (r: Run) => {
    setRun(r);
    window.scrollTo(0, 0);
  };
  const markOf = (s: CardSheet) => (key: string) => {
    const at = stage(cards.of(s), key);
    return at === 'learned' ? true : at === 'learning' ? false : undefined;
  };
  /** An answer: the card's new place, and the session it belongs to grown by one (Done for Today once nothing is left to study). */
  const graded = (s: CardSheet, deckId: string, name: string, keys: readonly string[]) => (key: string, g: Grade) => {
    history.current.push({ sheet: s, before: cards.of(s), key });
    setPinned(null);
    if (!sessionId.current) sessionId.current = newSessionId();
    const id = sessionId.current;
    cards.change(s, p => {
      const next = answer(p, key, deckId, g);
      return loggedAnswer(
        next,
        { id, name, deck: deckId, ...(s === 'words' ? { heads: studying } : {}) },
        g,
        nextCard(next, keys, deckId) === null,
      );
    });
  };
  const undo = () => {
    const h = history.current.pop();
    if (!h) return;
    cards.change(h.sheet, p => undone(h.before, p));
    setPinned(h.key);
  };

  /** A deck in Cards: its Today panel, then Anki-style review, then Done for Today. */
  function practise(s: CardSheet, name: string, deckId: string, list: Card[]) {
    const p = cards.of(s),
      keys = list.map(c => c.key),
      c = counts(p, keys, deckId);
    const done = (
      <Done
        name={name}
        tomorrow={dueTomorrow(p, keys)}
        perDay={p.perDay}
        more={keys.some(k => stage(p, k) === 'new') ? () => cards.change(s, q => moreNew(q, deckId, 10)) : undefined}
        back={
          s === 'words' || s === 'maps' ? { label: 'Back to Decks', go: toToday } : { label: 'Back to Read', go: () => changeMode('read') }
        }
      />
    );
    // Before starting, a deck with nothing to do today shows Done on the page; a review in progress runs full screen (Exit leaves it).
    if (step === 'today' && s !== 'words' && s !== 'maps')
      return c.fresh || c.learning || c.due ? (
        <Today
          name={name}
          counts={c}
          perDay={p.perDay}
          onPerDay={n => cards.change(s, q => withPerDay(q, n))}
          onStudy={() => setStep('study')}
        />
      ) : (
        done
      );
    return (
      <Review
        key={`${s}-${deckId}`}
        name={name}
        deck={deckId}
        deckKeys={keys}
        cards={new Map(list.map(x => [x.key, x]))}
        progress={p}
        pinned={pinned}
        onAnswer={graded(s, deckId, name, keys)}
        onUndo={undo}
        canUndo={history.current.length > 0}
        done={done}
      />
    );
  }

  /** Writing Task 1's sheets: Report Structure to read, and the others to read, study with cards, quiz and write. */
  function body1() {
    if (!one || !deck1) return null;
    const write = (w: WriteRun) => start({ kind: 'write', write: w, n: Date.now() });
    if (sheet1 === 'structure') return <StructureSheet data={one.structure} />;
    if (mode === 'cards' && sheet1 === 'maps')
      return step === 'today' ? (
        <DeckList
          names
          onStudy={d => {
            setMapDeck(d);
            setStep('study');
          }}
          rows={deck1.mapList.map(d => ({
            deck: d.id,
            name: d.name,
            counts: counts(
              cards.of('maps'),
              deck1.maps[d.id].map(c => c.key),
              d.id,
            ),
          }))}
        />
      ) : (
        practise('maps', mapName, mapDeck, deck1.maps[mapDeck])
      );
    if (mode === 'cards')
      return (
        <>
          <div className="study-gear-host">
            <div className="study-gear-corner">
              <CardSettings>
                <div className="field">
                  <span>{sheet1 === 'trends' ? 'Card Type' : 'Card Front'}</span>
                  {sheet1 === 'trends' ? (
                    <Segmented
                      label="Card Type"
                      value={cardType}
                      onChange={setCardType}
                      options={[
                        ['flip', 'Flip'],
                        ['write', 'Write'],
                        ['mixed', 'Mixed'],
                      ]}
                    />
                  ) : (
                    <Segmented
                      label="Card Front"
                      value={front}
                      onChange={setFront}
                      options={[
                        ['answer', FRONT1[0]],
                        ['term', FRONT1[1]],
                      ]}
                    />
                  )}
                </div>
              </CardSettings>
            </div>
            {practise(sheet1, SHEETS1.find(([id]) => id === sheet1)![1], deckIdOf(sheet1), cards1(sheet1))}
          </div>
        </>
      );
    if (mode === 'write')
      return sheet1 === 'trends' ? (
        <TrendsWrite data={one} onStart={write} />
      ) : sheet1 === 'maps' ? (
        <MapsWrite data={one} onStart={write} />
      ) : (
        <NumbersWrite data={one} onStart={write} />
      );
    if (mode === 'quiz')
      return (
        <QuizStart
          name="Trend Words"
          about="Ten words, one at a time: choose the group each one belongs to."
          onStart={() => start({ kind: 'quiz', n: Date.now() })}
        />
      );
    return sheet1 === 'trends' ? (
      <TrendsSheet data={one.trends} />
    ) : sheet1 === 'numbers' ? (
      <NumbersSheet data={one.numbers} />
    ) : (
      <MapsSheet data={one.maps} ours={one.mapGaps.read} />
    );
  }
  function body() {
    if (!data || !deck) return <p>{loadError || 'Loading the study sheets…'}</p>;
    if (t1) return body1();
    const write = (w: WriteRun) => start({ kind: 'write', write: w, n: Date.now() });
    if (mode === 'write')
      return sheet === 'words' ? (
        <WordsWrite data={data} onStart={write} />
      ) : sheet === 'formal' ? (
        <FormalWrite data={data} keys={deck.formalKeys} onStart={write} />
      ) : (
        <LinkingWrite data={data} onStart={write} />
      );
    if (sheet === 'words') {
      if (mode === 'cards')
        return step === 'today' ? (
          <>
            <PackList
              heads={packHeads}
              packs={data.packs}
              ticked={picked}
              onTick={setPicked}
              onOpen={setWinHead}
              study={{
                countsOf: hs => counts(cards.of('words'), keysFor(hs), wordDeck(hs)),
                onStudy: hs => {
                  setStudying(hs);
                  setStep('study');
                },
              }}
              gear={
                <CardSettings>
                  <div className="field">
                    <span>Card Type</span>
                    <Segmented
                      label="Card Type"
                      value={wordCard}
                      onChange={setWordCard}
                      options={[
                        ['packs', 'Packs'],
                        ['forms', 'Forms'],
                      ]}
                    />
                  </div>
                  {wordCard === 'packs' && (
                    <div className="field">
                      <span>Card Front</span>
                      <Segmented
                        label="Card Front"
                        value={packFront}
                        onChange={setPackFront}
                        options={[
                          ['word', 'Word'],
                          ['meaning', 'Meaning'],
                        ]}
                      />
                    </div>
                  )}
                </CardSettings>
              }
            />
            {winHead && (
              <PackWindow
                head={winHead}
                packs={data.packs}
                parts={data.parts}
                picked={picked.includes(winHead)}
                onClose={() => setWinHead('')}
                onToggle={() => {
                  setPicked(picked.includes(winHead) ? picked.filter(x => x !== winHead) : [...picked, winHead]);
                  setWinHead('');
                }}
              />
            )}
          </>
        ) : (
          practise('words', packName(studying), wordDeck(studying), wordsOf(studying))
        );
      return (
        <>
          <div className="sublists">
            <span className="field-label" aria-hidden="true">
              Sublist
            </span>
            <Segmented
              className="sublist-row"
              label="Sublist"
              value={sublist}
              onChange={setSublist}
              options={data.words.sublists.map(x => [String(x.sublist), String(x.sublist)] as const)}
            />
          </div>
          <WordFamilies
            words={data.words.sublists[Number(sublist) - 1].words}
            parts={data.parts}
            packs={data.packs}
            mark={markOf('words')}
          />
        </>
      );
    }
    if (sheet === 'formal')
      return mode === 'cards' ? (
        practise('formal', 'Formal Words', 'all', formalCards)
      ) : (
        <FormalPairs data={data.formal} keys={deck.formalKeys} mark={markOf('formal')} />
      );
    if (sheet === 'linking')
      return mode === 'cards' ? (
        <>
          <div className="study-gear-host">
            <div className="study-gear-corner">
              <CardSettings>
                <div className="field">
                  <span>Card Type</span>
                  <Segmented
                    label="Card Type"
                    value={cardType}
                    onChange={setCardType}
                    options={[
                      ['flip', 'Flip'],
                      ['write', 'Write'],
                      ['mixed', 'Mixed'],
                    ]}
                  />
                </div>
              </CardSettings>
            </div>
            {practise('linking', 'Linking Words', linkDeck, linkingCards)}
          </div>
        </>
      ) : mode === 'quiz' ? (
        <QuizStart
          name="Linking Words"
          about="Ten linking words, one at a time: choose the job each one does in the file’s table."
          onStart={() => start({ kind: 'quiz', n: Date.now() })}
        />
      ) : (
        <Linking data={data.linking} />
      );
    if (sheet === 'rules') return <Rules data={data.rules} />;
    return <BandSix data={data.band6} />;
  }
  /** Continue or Retry on a past session: one left half-way goes on from where it stopped; a finished one is done again (the deck, the missed words, a new quiz). */
  function reopen(e: Entry) {
    if (!data || !deck || !one) return;
    const s = e.sheet,
      going = unfinished(e),
      carry: Carry = { id: e.id, right: e.right ?? 0, total: e.total ?? 0, missed: e.missed ?? [] },
      task1 = TASK1.includes(s);
    setShowHistory(false);
    setSkill('writing');
    setTask(task1 ? '1' : '2');
    if (task1) setSheet1(s as Sheet1);
    else setSheet(s as Sheet);
    setRailOpen(false);
    setPinned(null);
    history.current = [];
    setRun(null);
    if (e.kind === 'cards') {
      resumeId.current = going ? e.id : '';
      setMode('cards');
      if (s === 'trends' || s === 'linking') setCardType(e.deck === 'gaps' ? 'write' : e.deck === 'mixed' ? 'mixed' : 'flip');
      else if (s === 'numbers') setFront(e.deck === 'all' ? 'term' : 'answer');
      else if (s === 'maps' && isMapDeck(e.deck)) setMapDeck(e.deck!);
      if (s === 'words') {
        setWordCard(e.deck!.startsWith('f') ? 'forms' : 'packs');
        setPackFront(e.deck!.startsWith('kr') ? 'meaning' : 'word');
        setStudying(e.heads ?? (e.deck!.includes(':') ? e.deck!.split(':')[1].split('+') : []));
      }
      setStep(going || s === 'words' || (s === 'maps' && isMapDeck(e.deck)) ? 'study' : 'today');
      return;
    }
    setStep('today');
    if (e.kind === 'quiz') {
      setMode('quiz');
      start({ kind: 'quiz', n: Date.now(), ...(going ? { resume: { markers: e.rest ?? [], carry } } : {}) });
      return;
    }
    setMode('write');
    const heads = data.words.sublists.flatMap(x => x.words.map(w => w.word));
    const all =
      s === 'words'
        ? e.deck === 'packs'
          ? packQuestions(heads, data.packs)
          : e.deck === 'meanings'
            ? meaningQuestions(heads, data.meanings)
            : wordQuestions(data.parts, heads)
        : s === 'formal'
          ? formalQuestions(data.formal.pairs, deck.formalKeys, e.deck === 'informal' ? 'informal' : 'formal')
          : s === 'trends'
            ? trendGapQuestions(one.trends, one.gaps)
            : s === 'numbers'
              ? numberQuestions(one.numbers)
              : s === 'maps'
                ? mapGapQuestions(one.maps, one.mapGaps)
                : e.deck === 'jobs'
                  ? linkingQuestions(data.linking.table, data.linking.levels)
                  : linkingGapQuestions(data.linking, data.linkingGaps);
    const byKey = new Map(all.map(q => [q.key, q])),
      items = (going ? e.rest! : e.missed!.map(m => m.key)).flatMap(k => byKey.get(k) ?? []);
    if (items.length) start({ kind: 'write', write: { items, name: e.name, deck: e.deck }, n: Date.now(), ...(going ? { carry } : {}) });
  }
  const sessionList = useMemo(
    () =>
      entries({
        words: cards.of('words'),
        formal: cards.of('formal'),
        linking: cards.of('linking'),
        trends: cards.of('trends'),
        numbers: cards.of('numbers'),
        maps: cards.of('maps'),
      }),
    [cards.of('words'), cards.of('formal'), cards.of('linking'), cards.of('trends'), cards.of('numbers'), cards.of('maps')],
  );
  function head() {
    const cardSheet = cur as CardSheet,
      title = (t1 ? SHEETS1 : SHEETS).find(([id]) => id === cur)![1];
    const keys = t1
      ? cards1(sheet1).map(c => c.key)
      : !deck || !data
        ? []
        : sheet === 'words'
          ? wordsOf([]).map(c => c.key)
          : sheet === 'formal'
            ? deck.formalKeys
            : linkingCards.map(c => c.key);
    // The title and its line, then the modes as tabs like the GRE page's Quantitative and Verbal, the learned count at the row's right end
    // (the user, 2026-12-06): the same place on every sheet, however long the line above.
    return (
      <>
        <header className="sheet-head">
          <div className="sheet-title">
            <h2>{title}</h2>
            <p>{t1 ? ABOUT1[sheet1] : ABOUT[sheet]}</p>
          </div>
        </header>
        {modes && modes.length > 1 && (
          <div className="study-modes">
            <Segmented className="mode-tabs" label="Mode" value={mode} onChange={changeMode} options={modes} />
            {keys.length > 0 && <LearnedCount keys={keys} progress={cards.of(cardSheet)} />}
          </div>
        )}
      </>
    );
  }

  const errors = (
    <>
      {cards.error && (
        <div role="alert" className="error">
          <strong>Your card progress could not be read.</strong>
          <p>{saveFailureText(cards.error, 'Reload the page to try again.')}</p>
          <button onClick={() => void cards.reload()}>Retry Loading</button>
        </div>
      )}
      {cards.save.status === 'error' && (
        <div role="alert" className="error">
          <strong>Your latest card progress has not been saved.</strong>
          <p>{saveFailureText(cards.save.message)}</p>
          <button onClick={cards.retry}>Retry Save</button>
        </div>
      )}
    </>
  );

  /** Cards, Write or Quiz, running full screen: the top bar (Exit, the sheet, what is running), then the cards on their own. */
  function running() {
    if (!data || !deck || !deck1) return null;
    if (run?.kind === 'write') {
      const w = run.write;
      return (
        <WriteRound
          key={run.n}
          items={w.items}
          name={w.name}
          others={w.others}
          carry={run.carry}
          onNew={() => setRun(null)}
          onReport={r => cards.change(cur as CardSheet, p => loggedRound(p, { ...r, kind: 'write', name: w.name, deck: w.deck }))}
        />
      );
    }
    if (run?.kind === 'quiz' && t1)
      return (
        <Quiz
          key={run.n}
          jobs={deck1!.jobs}
          meanings={deck1!.groups}
          ask="Which group does this word belong to?"
          resume={run.resume}
          noteOf={q => {
            const c = deck1!.byKey.get(q.marker)!;
            return `${c.kind}${c.eg[0] ? ` · ${c.eg[0]}` : ''}`;
          }}
          onReport={r => cards.change('trends', p => loggedRound(p, { ...r, kind: 'quiz', name: 'Trend Words' }))}
        />
      );
    if (run?.kind === 'quiz')
      return (
        <Quiz
          key={run.n}
          jobs={deck.jobs}
          meanings={data.linking.table.map(r => r.meaning)}
          ask="What job does this word do?"
          resume={run.resume}
          noteOf={q => `In the file’s table: ${data.linking.levels[q.job.level]}.`}
          onReport={r => cards.change('linking', p => loggedRound(p, { ...r, kind: 'quiz', name: 'Linking Words' }))}
        />
      );
    if (t1 && sheet1 === 'maps') return practise('maps', mapName, mapDeck, deck1.maps[mapDeck]);
    if (t1) return practise(sheet1 as CardSheet, where, deckIdOf(sheet1), cards1(sheet1));
    return sheet === 'words'
      ? practise('words', packName(studying), wordDeck(studying), wordsOf(studying))
      : sheet === 'formal'
        ? practise('formal', 'Formal Words', 'all', formalCards)
        : practise('linking', 'Linking Words', linkDeck, linkingCards);
  }
  if (focused) {
    const title = where,
      modeName = modes!.find(([m]) => m === mode)![1];
    const what =
      run?.kind === 'write'
        ? run.write.name
        : !t1 && sheet === 'words' && practising
          ? packName(studying)
          : t1 && sheet1 === 'maps' && practising
            ? mapName
            : '';
    return (
      <div className="focus study-focus">
        <FocusBar
          exitText="← Exit"
          exitLabel="Back to Study"
          onExit={toToday}
          title={title}
          sub={[modeName, what !== title && what].filter(Boolean).join(' · ')}
        />
        {errors}
        <div className="study-stage">{running()}</div>
      </div>
    );
  }

  return (
    <div className="bands-page study-page">
      <button className="text-button back" onClick={back}>
        ← IELTS
      </button>
      <h1>Study</h1>
      {errors}
      <div className="study-layout">
        <nav className={`study-rail${railOpen ? ' open' : ''}`} aria-label="Study Contents">
          <button type="button" className="rail-where" aria-expanded={railOpen} onClick={() => setRailOpen(!railOpen)}>
            <span className="rail-where-text">
              <span>{showHistory ? 'Study' : speaking ? 'Speaking' : `Writing, Task ${task}`}</span>
              <strong>{where}</strong>
            </span>
            <Icon name="chevron" />
          </button>
          <div className="rail-body">
            <div className="rail-skill">
              <button type="button" className="rail-skill-head" aria-expanded={skillOpen} onClick={() => setSkillOpen(!skillOpen)}>
                <Icon name="pencil" className="rail-icon" />
                <span>Writing</span>
                <Icon name="chevron" />
              </button>
              {skillOpen && (
                <div className="rail-skill-body">
                  <Segmented
                    className="speak-seg rail-task"
                    label="Writing Task"
                    value={speaking ? ('' as '1') : task}
                    onChange={pickTask}
                    options={[
                      ['1', 'Task 1'],
                      ['2', 'Task 2'],
                    ]}
                  />
                  {!speaking && (
                    <ul className="rail-sheets">
                      {t1
                        ? SHEETS1.map(([id, name]) => (
                            <li key={id}>
                              <button
                                type="button"
                                aria-current={sheet1 === id && !showHistory ? 'page' : undefined}
                                onClick={() => pickSheet1(id)}
                              >
                                {name}
                              </button>
                            </li>
                          ))
                        : SHEETS.map(([id, name]) => (
                            <li key={id}>
                              <button
                                type="button"
                                aria-current={sheet === id && !showHistory ? 'page' : undefined}
                                onClick={() => pickSheet(id)}
                              >
                                {name}
                              </button>
                            </li>
                          ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="rail-skill">
              {/* Speaking: a place kept for its study sheets (the user, 2026-12-06) */}
              <button type="button" className="rail-skill-head" aria-expanded={speakOpen} onClick={() => setSpeakOpen(!speakOpen)}>
                <Icon name="mic" className="rail-icon" />
                <span>Speaking</span>
                <Icon name="chevron" />
              </button>
              {speakOpen && (
                <div className="rail-skill-body">
                  <ul className="rail-sheets">
                    <li>
                      <button
                        type="button"
                        aria-current={speaking ? 'page' : undefined}
                        onClick={() => {
                          setShowHistory(false);
                          setSkill('speaking');
                          setRailOpen(false);
                        }}
                      >
                        Study Sheets
                      </button>
                    </li>
                  </ul>
                </div>
              )}
            </div>
            <div className="rail-skill study-history-group">
              <button
                type="button"
                className="rail-skill-head study-history"
                aria-current={showHistory ? 'page' : undefined}
                onClick={() => {
                  setShowHistory(true);
                  setRailOpen(false);
                }}
              >
                <Icon name="sessions" className="rail-icon" />
                <span>Sessions</span>
              </button>
            </div>
          </div>
        </nav>
        <section className="study-main" aria-label={where}>
          {showHistory ? (
            <StudySessions list={sessionList} onReopen={reopen} ready={!!(data && deck && one)} toWords={() => pickSheet('words')} />
          ) : speaking ? (
            <SpeakingSoon toWriting={() => setSkill('writing')} />
          ) : (
            <>
              {head()}
              {body()}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
