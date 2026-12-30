import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FilePlus2 } from 'lucide-react';
import { coverCssVars } from '../colors';
import type { CoverTheme, DiaryEntry, DiaryPage } from '../types';
import { DiaryFlipBook, type DiaryFlipBookHandle, type FlipStatus } from './DiaryFlipBook';

interface OpenNotebookProps {
  theme: CoverTheme;
  pages: DiaryPage[];
  entries: DiaryEntry[];
  targetPageRef: React.MutableRefObject<number | null>;
  canTurnByKeyboard: boolean;
  onAddToPage: (pageId: string, isReadyNewPage?: boolean) => void;
  onNewPage: () => void;
  onRemoveEmptyPage: (pageId: string) => void;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

export function OpenNotebook({
  theme,
  pages,
  entries,
  targetPageRef,
  canTurnByKeyboard,
  onAddToPage,
  onNewPage,
  onRemoveEmptyPage,
  onZoom,
  onEdit,
  onDelete,
}: OpenNotebookProps) {
  const bookRef = useRef<DiaryFlipBookHandle | null>(null);
  const [status, setStatus] = useState<FlipStatus>({
    currentPage: 0,
    totalPages: 2,
    orientation: 'landscape',
    activePageId: null,
    activeIsReadyNew: false,
  });

  const handleStatusChange = useCallback((next: FlipStatus) => {
    setStatus(next);
  }, []);

  const isPortrait = status.orientation === 'portrait';
  const canGoPrev = status.currentPage > 0;
  const canGoNext = isPortrait
    ? status.currentPage < status.totalPages - 1
    : status.currentPage + 2 < status.totalPages;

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
        {(canGoPrev || canGoNext) && (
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
          pages={pages}
          entries={entries}
          targetPageRef={targetPageRef}
          onStatusChange={handleStatusChange}
          onZoom={onZoom}
          onEdit={onEdit}
          onDelete={onDelete}
          onAddToPage={onAddToPage}
          onRemoveEmptyPage={onRemoveEmptyPage}
        />
      </div>

      {/* Bottom controls for mobile & desktop */}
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
          Drag corner to curl · {entries.length} {entries.length === 1 ? 'moment' : 'moments'}
        </span>

        <button
          type="button"
          className="btn btn-primary spread-add-btn"
          onClick={onNewPage}
        >
          <FilePlus2 size={17} aria-hidden="true" />
          <span>New page</span>
        </button>
      </div>
    </div>
  );
}
