import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Feather, Plus } from 'lucide-react';
import { coverCssVars } from '../colors';
import type { CoverTheme, DiaryEntry } from '../types';
import { EntryPage } from './EntryPage';

interface OpenNotebookProps {
  theme: CoverTheme;
  entries: DiaryEntry[];
  currentIndex: number;
  onNavigate: (nextIndex: number) => void;
  onAddNew: () => void;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

export function OpenNotebook({
  theme,
  entries,
  currentIndex,
  onNavigate,
  onAddNew,
  onZoom,
  onEdit,
  onDelete,
}: OpenNotebookProps) {
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipKey, setFlipKey] = useState(0);
  const prevIndexRef = useRef(currentIndex);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const safeIndex = entries.length === 0 ? 0 : Math.max(0, Math.min(entries.length - 1, currentIndex));
  const currentEntry = entries[safeIndex];
  const canGoPrev = safeIndex > 0;
  const canGoNext = safeIndex < entries.length - 1;

  useEffect(() => {
    if (prevIndexRef.current !== safeIndex) {
      setFlipDirection(safeIndex > prevIndexRef.current ? 'next' : 'prev');
      setFlipKey((k) => k + 1);
      prevIndexRef.current = safeIndex;
    }
  }, [safeIndex]);

  function handlePrev() {
    if (canGoPrev) onNavigate(safeIndex - 1);
  }

  function handleNext() {
    if (canGoNext) onNavigate(safeIndex + 1);
  }

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // Ignore vertical scrolls or tiny taps
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (dx < 0 && canGoNext) {
      onNavigate(safeIndex + 1);
    } else if (dx > 0 && canGoPrev) {
      onNavigate(safeIndex - 1);
    }
  }

  const cssVars = coverCssVars(theme) as React.CSSProperties;

  return (
    <div className="open-notebook-wrap" style={cssVars}>
      <div
        className="open-book-shell"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {entries.length > 1 && (
          <>
            <button
              type="button"
              className="edge-flip-btn edge-flip-prev"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Previous moment"
              title="Previous moment (Left arrow)"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              className="edge-flip-btn edge-flip-next"
              onClick={handleNext}
              disabled={!canGoNext}
              aria-label="Next moment"
              title="Next moment (Right arrow)"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}

        <div className="open-book-pages-frame">
          <div
            key={`${currentEntry?.id ?? 'empty'}-${flipKey}`}
            className={`open-spread ${
              flipDirection === 'next'
                ? 'page-turn-next'
                : flipDirection === 'prev'
                  ? 'page-turn-prev'
                  : ''
            }`}
            aria-live="polite"
          >
            {currentEntry ? (
              <EntryPage
                entry={currentEntry}
                index={safeIndex}
                total={entries.length}
                onZoom={onZoom}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ) : (
              <div className="empty-spread-page">
                <Feather size={36} strokeWidth={1.5} color="var(--ink-secondary)" aria-hidden="true" />
                <h2 className="empty-spread-title">Your first blank page</h2>
                <p className="empty-spread-desc">
                  Save a kind message, a proud achievement, or a screenshot that made you smile. You
                  can also paste or drag a picture right onto this diary.
                </p>
                <button type="button" className="btn btn-primary" onClick={onAddNew}>
                  <Plus size={18} aria-hidden="true" />
                  <span>Add your first moment</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <span className="open-book-ribbon" aria-hidden="true" />
      </div>

      {/* Bottom controls for mobile & desktop */}
      {entries.length > 0 && (
        <div className="spread-nav-bar">
          <div className="spread-nav-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Previous entry"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              <span>Prev</span>
            </button>
            <span className="page-counter">
              Page {safeIndex + 1} of {entries.length}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleNext}
              disabled={!canGoNext}
              aria-label="Next entry"
            >
              <span>Next</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          {entries.length > 1 && (
            <span className="swipe-hint">Swipe, click arrows, or press ← / →</span>
          )}

          <button type="button" className="btn btn-primary spread-add-btn" onClick={onAddNew}>
            <Plus size={18} aria-hidden="true" />
            <span>Add moment</span>
          </button>
        </div>
      )}
    </div>
  );
}
