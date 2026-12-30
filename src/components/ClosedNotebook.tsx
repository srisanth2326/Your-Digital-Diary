import { Sparkles } from 'lucide-react';
import { coverCssVars } from '../colors';
import type { CoverTheme } from '../types';

interface ClosedNotebookProps {
  title: string;
  theme: CoverTheme;
  entryCount?: number;
  isOpening?: boolean;
  mini?: boolean;
  onOpen?: () => void;
}

export function ClosedNotebook({
  title,
  theme,
  entryCount = 0,
  isOpening = false,
  mini = false,
  onOpen,
}: ClosedNotebookProps) {
  const displayTitle = title.trim() || 'Your Digital Diary';
  const cssVars = coverCssVars(theme) as React.CSSProperties;

  const bookContent = (
    <>
      <span className="closed-book-shadow" aria-hidden="true" />
      <span className="closed-book-ribbon" aria-hidden="true" />
      <span className="closed-book-pages" aria-hidden="true" />

      <div className="closed-book-cover">
        <span className="closed-book-emblem" aria-hidden="true">
          <Sparkles size={mini ? 22 : 28} strokeWidth={1.6} />
        </span>
        <h2 className="closed-book-title">{displayTitle}</h2>
        {!mini && (
          <span className="closed-book-subtitle">
            {entryCount === 0
              ? 'A quiet place for good moments'
              : entryCount === 1
                ? '1 saved moment'
                : `${entryCount} saved moments`}
          </span>
        )}
      </div>

      <span className="closed-book-band" aria-hidden="true" />
    </>
  );

  if (mini) {
    return (
      <div className="closed-book-btn is-mini" style={cssVars} aria-hidden="true">
        {bookContent}
      </div>
    );
  }

  return (
    <div className="book-stage">
      <button
        type="button"
        className={`closed-book-btn ${isOpening ? 'is-opening' : ''}`}
        style={cssVars}
        onClick={onOpen}
        aria-label={`Open ${displayTitle}`}
      >
        {bookContent}
      </button>
      <span className="closed-book-hint">Tap the notebook to open</span>
    </div>
  );
}
