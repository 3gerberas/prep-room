import React, { useEffect, useState } from 'react';
import { Toggle } from '../../components/Toggle';
import { useCues } from '../../components/cues';
import { playSample, useVoiceSettings, VoiceSettings } from '../ielts/SpeakingControls';
import { stopSpeaking } from '../ielts/speech';

/** Settings, General: whether the app makes sounds, and the IELTS examiner's voice (the same choices as the Speaking screen's Voice window). */
export function SettingsPanel() {
  const { sounds, setSounds } = useCues();
  const v = useVoiceSettings(),
    canPlay = v.canPlay,
    [sampling, setSampling] = useState(false);
  const say = (choice: string) => {
    stopSpeaking();
    setSampling(true);
    playSample(v, choice, () => setSampling(false));
  };
  const sample = () => {
    if (sampling) {
      stopSpeaking();
      setSampling(false);
    } else say(v.choice);
  };
  useEffect(() => () => stopSpeaking(), []); // leaving the tab stops a sample
  return (
    <div className="settings-page">
      <section className="offline-panel" aria-labelledby="sounds-title">
        <div className="card-head">
          <h2 id="sounds-title">Sounds</h2>
        </div>
        <p>
          A tick each second over the last 30 seconds of a timed test or practice, and the tick, start and stop sounds on the Speaking
          cards. On unless you turn it off.
        </p>
        <Toggle
          label="Play Sounds"
          value={sounds}
          onChange={setSounds}
          options={[
            ['on', 'On'],
            ['off', 'Off'],
          ]}
        />
      </section>
      <section className="offline-panel voice-panel" aria-labelledby="voice-title">
        <div className="card-head">
          <h2 id="voice-title">Speaking Voice</h2>
        </div>
        <p>How the examiner reads the IELTS Speaking questions. The Voice button on the Speaking screen changes the same choices.</p>
        {canPlay ? (
          <div className="speak-settings">
            <VoiceSettings v={v} sampling={sampling} say={say} sample={sample} id="settings-voice" />
          </div>
        ) : (
          <p className="hint">This browser has no voice to read the questions aloud, so they are shown as text.</p>
        )}
      </section>
    </div>
  );
}
