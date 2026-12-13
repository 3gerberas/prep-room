import React from 'react';

/** `stack`: a bar with more controls than fit beside the name on a phone (a review's score and filters) keeps them on a second row; every other bar is one row. */
export function FocusBar({
  exitText,
  exitLabel,
  onExit,
  title,
  sub,
  badge,
  stack,
  children,
}: {
  exitText: string;
  exitLabel?: string;
  onExit: () => void;
  title: string;
  sub?: string;
  badge?: string;
  stack?: boolean;
  children?: React.ReactNode;
}) {
  React.useEffect(() => {
    const before = document.title;
    document.title = `${title}${sub ? ` · ${sub}` : ''} · Prep Room`;
    return () => {
      document.title = before;
    };
  }, [title, sub]); // the tab names the test, and goes back to the page's name on leaving it
  return (
    <header className={`focus-bar${stack ? ' stack' : ''}`}>
      <button className="text-button" onClick={onExit} aria-label={exitLabel}>
        {exitText}
      </button>
      <div className="focus-title">
        <strong role="heading" aria-level={1}>
          {title.startsWith('Cambridge ') ? (
            <>
              <span className="brand-long">Cambridge </span>
              {title.slice(10)}
            </>
          ) : (
            title
          )}
        </strong>
        {sub && <span className="focus-sub">{sub}</span>}
        {badge && <span className="badge">{badge}</span>}
      </div>
      <div className="focus-actions">{children}</div>
    </header>
  );
}
