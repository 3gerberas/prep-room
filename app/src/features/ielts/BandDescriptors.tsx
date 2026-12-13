import React from 'react';
import { bandNotes, conversions, DESCRIBED_BANDS, descriptors, type Criterion, type DescribedBand } from '../../content/bandDescriptors';
import { useRemembered } from '../../storage/remembered';
import { Segmented } from './SpeakingControls';

const SKILLS = [
  ['listening', 'Listening'],
  ['reading', 'Reading'],
  ['writing', 'Writing'],
  ['speaking', 'Speaking'],
] as const;
type Skill = (typeof SKILLS)[number][0];
const SIMPLIFIED = bandNotes.descriptors;

/** One band's four criteria, with the buttons that choose the band. */
function Descriptors({ criteria, note }: { criteria: Criterion[]; note: string }) {
  const [band, setBand] = useRemembered<DescribedBand>('bands-band', '7', v => (DESCRIBED_BANDS as readonly string[]).includes(v));
  return (
    <>
      <span className="field-label">Select a Band to View Descriptors</span>
      <Segmented className="band-row" label="Band" value={band} onChange={setBand} options={DESCRIBED_BANDS.map(b => [b, `${b}.0`])} />
      <div className="criteria">
        {criteria.map(c => (
          <section key={c.name} className="criterion">
            <h2>{c.name}</h2>
            <ul>
              {c.bands[band].map(line => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="source">{note}</p>
    </>
  );
}

/** The score out of 40 that reaches each band, for Listening or Academic Reading. */
function ScoreTable({ skill }: { skill: 'listening' | 'reading' }) {
  const name = skill === 'listening' ? 'Listening' : 'Reading';
  return (
    <>
      <table className="convert">
        <caption className="sr-only">{name}: band and score out of 40</caption>
        <thead>
          <tr>
            <th scope="col">Band</th>
            <th scope="col">Score Out of 40</th>
          </tr>
        </thead>
        <tbody>
          {conversions[skill].map(([band, score]) => (
            <tr key={band}>
              <th scope="row">{band}</th>
              <td>{score}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="source">
        {skill === 'reading' ? 'Academic Reading. ' : ''}
        {bandNotes.tables} Your results in Prep Room stay raw scores.
      </p>
    </>
  );
}

function Writing() {
  const [task, setTask] = useRemembered<'1' | '2'>('bands-task', '2', v => v === '1' || v === '2');
  return (
    <>
      <div className="task-pick">
        <Segmented
          label="Writing Task"
          value={task}
          onChange={setTask}
          options={[
            ['1', 'Task 1'],
            ['2', 'Task 2'],
          ]}
        />
      </div>
      <Descriptors
        criteria={task === '1' ? descriptors.task1 : descriptors.task2}
        note={`${task === '1' ? 'Academic Task 1. ' : ''}${SIMPLIFIED}`}
      />
    </>
  );
}

/** The band descriptors page, opened from the button beside the IELTS title. The skill, task and band you chose are remembered. */
export function BandDescriptors({ back }: { back: () => void }) {
  const [skill, setSkill] = useRemembered<Skill>('bands-skill', 'writing', v => SKILLS.some(([id]) => id === v));
  return (
    <div className="bands-page">
      <button className="text-button back" onClick={back}>
        ← IELTS
      </button>
      <h1>Band Descriptors</h1>
      <div className="skill-pick">
        <Segmented label="Skill" value={skill} onChange={setSkill} options={SKILLS} />
      </div>
      <div className="bands-card">
        {skill === 'writing' ? (
          <Writing />
        ) : skill === 'speaking' ? (
          <Descriptors criteria={descriptors.speaking} note={SIMPLIFIED} />
        ) : (
          <ScoreTable skill={skill} />
        )}
      </div>
    </div>
  );
}
