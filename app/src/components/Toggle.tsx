import React from 'react';

/** `shown` is the button's own text when it differs from its name (the name stays its accessible name), and `short` the text a narrow row uses instead (`.opt-short`, switched by the screen's CSS). */
type Option<T> = readonly [value: T, label: string, disabled?: boolean, shown?: { text: string; short?: string }];

/** A row of buttons that shows every choice at once, in place of a drop-down menu. */
export function Toggle<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  compact,
  note,
  hideLabel,
}: {
  hideLabel?: boolean;
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
  note?: React.ReactNode;
}) {
  /** Two choices, or three short ones, share a row in equal columns on a phone, so a pair always reads as a pair. */
  const equal =
    !compact &&
    (options.length === 2
      ? options.every(o => o[1].length <= 22)
      : options.length === 3 && options.every(o => (o[3]?.text ?? o[1]).length <= 10));
  return (
    <div className={`field ${compact ? 'compact' : ''}`}>
      <span className={`field-label${hideLabel ? ' sr-only' : ''}`}>{label}</span>
      <div className={`toggle ${equal ? 'equal' : ''}`} role="group" aria-label={label}>
        {options.map(([v, text, off, shown]) => (
          <button
            key={v}
            aria-pressed={v === value}
            disabled={disabled || off}
            onClick={() => onChange(v)}
            aria-label={shown ? text : undefined}
          >
            {shown ? (
              <>
                <span className={shown.short ? 'opt-long' : undefined}>{shown.text}</span>
                {shown.short && (
                  <span className="opt-short" aria-hidden="true">
                    {shown.short}
                  </span>
                )}
              </>
            ) : (
              text
            )}
          </button>
        ))}
      </div>
      {note}
    </div>
  );
}
