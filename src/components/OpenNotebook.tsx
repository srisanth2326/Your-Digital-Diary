import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { coverCssVars } from '../colors';
import type { CoverTheme, DiaryEntry } from '../types';
import { DiaryFlipBook, type DiaryFlipBookHandle, type FlipStatus } from './DiaryFlipBook';

interface OpenNotebookProps {
  theme: CoverTheme;
  entries: DiaryEntry[];
  targetPageRef: React.MutableRefObject<number | null>;
  canTurnByKeyboard: boolean;
  onAddNew: () => void;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

export function OpenNotebook({
  theme,
  entries,
  targetPageRef,
  canTurnByKeyboard,
  onAddNew,
  onZoom,
  onEdit,
  onDelete,
}: OpenNotebookProps) {
  const bookRef = useRef<DiaryFlipBookHandle | null>(null);
  const [status, setStatus] = useState<FlipStatus>({
    currentPage: 0,
    totalPages: 2,
    contentPageCount: 1,
    orientation: 'landscape',
  });

  const handleStatusChange = useCallback((next: FlipStatus) => {
    setStatus(next);
  }, []);

  const isPortrait = status.orientation === 'portrait';
  const canGoPrev = status.currentPage > 0;
  const canGoNext = isPortrait
    ? status.currentPage < status.totalPages - 1
    : status.currentPage + 2 < status.totalPages;

  // Arrow keys for desktop page flipping
  useEffect(() => {
    if (!canTurnByKeyboard) return;
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        bookRef.current?.flipNext();
      } else if (e.key === 'ArrowLeft') {
        bookRef.current?.flipPrev();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canTurnByKeyboard]);

  const cssVars = coverCssVars(theme) as React.CSSProperties;

  const pageLabel = isPortrait
    ? `Page ${Math.min(status.totalPages, status.currentPage + 1)} of ${status.totalPages}`
    : status.totalPages > 1
      ? `Pages ${status.currentPage + 1}–${Math.min(status.totalPages, status.currentPage + 2)} of ${status.totalPages}`
      : `Page 1 of 1`;

  return (
    <div className="open-notebook-wrap" style={cssVars}>
      <div className="open-book-outer">
        {entries.length > 0 && (canGoPrev || canGoNext) && (
          <>
            <button
              type="button"
              className="edge-flip-btn edge-flip-prev"
              onClick={() => bookRef.current?.flipPrev()}
              disabled={!canGoPrev}
              aria-label="Previous page"
              title="Previous page (Left arrow)"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              className="edge-flip-btn edge-flip-next"
              onClick={() => bookRef.current?.flipNext()}
              disabled={!canGoNext}
              aria-label="Next page"
              title="Next page (Right arrow)"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}

        <DiaryFlipBook
          ref={bookRef}
          entries={entries}
          targetPageRef={targetPageRef}
          onStatusChange={handleStatusChange}
          onZoom={onZoom}
          onEdit={onEdit}
          onDelete={onDelete}
          onAddNew={onAddNew}
        />
      </div>

      {/* Bottom controls for mobile & desktop */}
      {entries.length > 0 && (
        <div className="spread-nav-bar">
          <div className="spread-nav-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => bookRef.current?.flipPrev()}
              disabled={!canGoPrev}
              aria-label="Previous page"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              <span>Prev</span>
            </button>
            <span className="page-counter" aria-live="polite">
              {pageLabel}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => bookRef.current?.flipNext()}
              disabled={!canGoNext}
              aria-label="Next page"
            >
              <span>Next</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <span className="swipe-hint">
            Drag page corner to curl · {entries.length} {entries.length === 1 ? 'moment' : 'moments'}
          </span>

          <button type="button" className="btn btn-primary spread-add-btn" onClick={onAddNew}>
            <Plus size={18} aria-hidden="true" />
            <span>Add moments</span>
          </button>
        </div>
      )}
    </div>
  );
}
