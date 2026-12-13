import React, { useRef } from 'react';
import { useRemembered } from '../../storage/remembered';
import { ieltsBooks } from '../../content/ielts';
import { RECORDED, recordedVoices, resolveVoice, sampleUrl } from '../../engine/speaking';
import { canSpeak, sayAloud, speak, useVoices } from './speech';
import { VoicePick, type VoiceGroup } from './VoicePick';

/**
 * Two or three choices in one pill, the chosen one filled navy: the app's own look for a small either-or setting. It works as a radio group
 * for the keyboard: Tab stops on the chosen one, the arrow keys (and Home and End) move to another and choose it.
 * `className` gives the same radio group another look (the band buttons).
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = 'speak-seg',
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]),
    chosen = Math.max(
      0,
      options.findIndex(([v]) => v === value),
    );
  const choose = (i: number) => {
    onChange(options[i][0]);
    buttons.current[i]?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const last = options.length - 1;
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? i === last
          ? 0
          : i + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? i === 0
            ? last
            : i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : -1;
    if (to >= 0) {
      e.preventDefault();
      choose(to);
    }
  };
  return (
    <div className={className} role="radiogroup" aria-label={label}>
      {options.map(([v, name], i) => (
        <button
          key={v}
          ref={el => {
            buttons.current[i] = el;
          }}
          role="radio"
          aria-checked={v === value}
          tabIndex={i === chosen ? 0 : -1}
          onKeyDown={e => onKeyDown(e, i)}
          onClick={() => onChange(v)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** An on or off setting as a switch. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button className="speak-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span className="speak-knob" />
    </button>
  );
}

export const Speaker = ({ small }: { small?: boolean }) => (
  <svg viewBox="0 0 24 24" width={small ? 22 : 30} height={small ? 22 : 30} aria-hidden="true">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const GROUPS = [
  ['American', 'Female'],
  ['American', 'Male'],
  ['British', 'Female'],
  ['British', 'Male'],
] as const; // the recorded voices, grouped in the picker

/** The picker's groups: the recorded voices by accent and gender, then the browser's own. */
const voiceGroups = (v: ReturnType<typeof useVoiceSettings>): VoiceGroup[] =>
  [
    ...GROUPS.map(([accent, gender]) => ({
      label: `${accent} ${gender}`,
      options: v.recorded
        .filter(x => x.accent === accent && x.gender === gender.toLowerCase())
        .map(x => ({ value: RECORDED + x.id, label: x.name })),
    })),
    { label: 'Browser Voices', options: v.voices.map(x => ({ value: x.voiceURI, label: x.name })) },
  ].filter(g => g.options.length > 0);

/** The sentence a voice sample says, in the chosen voice and speed. */
export const SAMPLE_LINE = 'Hello. I will be your examiner today.';

/** The examiner's voice choices, kept on this device: the Speaking screen's Voice window and Settings, General, read and change the same ones. */
export function useVoiceSettings() {
  const [auto, setAuto] = useRemembered<'auto' | 'ask'>('speaking-play', 'ask', v => v === 'auto' || v === 'ask');
  const [speed, setSpeed] = useRemembered<'normal' | 'slow'>('speaking-speed', 'normal', v => v === 'normal' || v === 'slow');
  const [voiceId, setVoiceId] = useRemembered<string>('speaking-voice', '');
  const voices = useVoices(),
    recorded = recordedVoices(ieltsBooks),
    pick = resolveVoice(voiceId, recorded, ieltsBooks[0]?.speakingAudio.default ?? '');
  const voice = voices.find(v => v.voiceURI === pick.browser) ?? voices[0];
  /** `choice` is what the picker shows: `rec:<id>` for a recorded voice, else the browser voice's `voiceURI`. `canPlay`: there is an examiner to hear (a recorded voice, or a browser voice). */
  return {
    auto,
    setAuto,
    speed,
    setSpeed,
    setVoiceId,
    voices,
    voice,
    recorded,
    recordedId: pick.recorded,
    choice: pick.recorded ? RECORDED + pick.recorded : (voice?.voiceURI ?? ''),
    canPlay: !!pick.recorded || (canSpeak() && voices.length > 0),
  };
}
/** Says the sample line in the voice the picker names (`rec:<id>` or a browser `voiceURI`), at the chosen speed. */
export function playSample(v: ReturnType<typeof useVoiceSettings>, choice: string, done: () => void) {
  const rate = v.speed === 'slow' ? 0.8 : 1;
  if (choice.startsWith(RECORDED)) sayAloud(SAMPLE_LINE, sampleUrl(choice.slice(RECORDED.length)), v.voice, rate, done);
  else
    speak(
      SAMPLE_LINE,
      v.voices.find(x => x.voiceURI === choice),
      rate,
      done,
    );
}

/**
 * The voice, its speed and whether questions play by themselves, one row each (the name, then the control at the right). Choosing a voice says the
 * sample line in it at once (`say`); the round button beside it plays the sample again, or stops it (`sample`).
 */
export function VoiceSettings({
  v,
  sampling,
  say,
  sample,
  id,
}: {
  v: ReturnType<typeof useVoiceSettings>;
  sampling: boolean;
  say: (choice: string) => void;
  sample: () => void;
  id: string;
}) {
  return (
    <>
      <div className="speak-setting wide">
        <label htmlFor={id}>Voice</label>
        <div className="speak-voicepick">
          <VoicePick
            id={id}
            value={v.choice}
            groups={voiceGroups(v)}
            onChange={choice => {
              v.setVoiceId(choice);
              say(choice);
            }}
          />
          <button className="speak-sample" onClick={sample} aria-pressed={sampling} aria-label="Hear This Voice" title="Hear This Voice">
            <Speaker small />
          </button>
        </div>
      </div>
      <div className="speak-setting wide">
        <span>Speed</span>
        <Segmented
          label="Speed"
          value={v.speed}
          onChange={v.setSpeed}
          options={[
            ['normal', 'Normal'],
            ['slow', 'Slow'],
          ]}
        />
      </div>
      <div className="speak-setting">
        <span>Play Automatically</span>
        <Switch label="Play Automatically" on={v.auto === 'auto'} onChange={on => v.setAuto(on ? 'auto' : 'ask')} />
      </div>
    </>
  );
}
