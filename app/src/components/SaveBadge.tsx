import React from 'react';
import type { SaveState } from '../storage/attempts';

type Labels = Record<SaveState['status'], string>;
const defaults: Labels = { saved: 'Saved on this device', saving: 'Saving…', error: 'Not saved' };

export function SaveBadge({ status, labels = defaults }: { status: SaveState['status']; labels?: Labels }) {
  return (
    <span role="status" className={`save is-${status}`}>
      <span>{labels[status]}</span>
    </span>
  );
}
