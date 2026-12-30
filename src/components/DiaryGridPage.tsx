import { useEffect, useRef, useState } from 'react';
import { Feather, Pencil, Plus, Sparkles, Trash2, ZoomIn } from 'lucide-react';
import type { DiaryEntry } from '../types';

export const PAGE_SIZE = 4;

interface DiaryGridPageProps {
  entries: DiaryEntry[];
  pageNumber: number; // 1-based
  totalPages: number;
  side: 'left' | 'right' | 'single';
  isBlankTrailing?: boolean;
  isFlipBusyRef: React.MutableRefObject<boolean>;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
  onAddNew: () => void;
}

function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface EntryTileProps {
  entry: DiaryEntry;
  compact: boolean;
  isFlipBusyRef: React.MutableRefObject<boolean>;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

function EntryTile({
  entry,
  compact,
  isFlipBusyRef,
  onZoom,
  onEdit,
  onDelete,
}: EntryTileProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useEffect(() => {
    if (!entry.imageBlob) {
      setImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(entry.imageBlob);
    setImageUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [entry.imageBlob]);

  function stopForButton(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!imageUrl) return;
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    const elapsed = Date.now() - start.time;
    // Only open lightbox on a crisp stationary tap — NEVER after a drag or page turn!
    if (dist < 8 && elapsed < 500 && !isFlipBusyRef.current) {
      onZoom(imageUrl, entry);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!imageUrl) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onZoom(imageUrl, entry);
    }
  }

  return (
    <article className={`grid-tile ${imageUrl ? 'has-photo' : 'is-text-only'} ${compact ? 'is-compact' : ''}`}>
      {imageUrl ? (
        <div
          role="button"
          tabIndex={0}
          className="grid-photo-tap"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            pointerDownRef.current = null;
          }}
          onKeyDown={handleKeyDown}
          aria-label={`View larger picture from ${formatShortDate(entry.date)}`}
        >
          <img
            src={imageUrl}
            alt={entry.note || `Moment saved on ${formatShortDate(entry.date)}`}
            draggable={false}
          />
          <span className="grid-zoom-badge" aria-hidden="true">
            <ZoomIn size={12} />
          </span>
        </div>
      ) : (
        <div className="grid-keepsake-body">
          <Sparkles size={compact ? 16 : 22} strokeWidth={1.6} className="grid-keepsake-icon" aria-hidden="true" />
          <p className="grid-keepsake-note">
            {entry.note.trim() ? entry.note : 'A good moment worth remembering'}
          </p>
        </div>
      )}

      <div className="grid-tile-meta">
        <div className="grid-tile-text">
          <time className="grid-tile-date" dateTime={entry.date}>
            {formatShortDate(entry.date)}
          </time>
          {imageUrl && entry.note.trim() && (
            <p className="grid-tile-note" title={entry.note}>
              {entry.note}
            </p>
          )}
        </div>

        <div
          className="grid-tile-actions"
          onMouseDown={stopForButton}
          onTouchStart={stopForButton}
          onPointerDown={stopForButton}
        >
          <button
            type="button"
            className="grid-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(entry);
            }}
            aria-label={`Edit entry from ${formatShortDate(entry.date)}`}
            title="Edit"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="grid-action-btn is-danger"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(entry);
            }}
            aria-label={`Delete entry from ${formatShortDate(entry.date)}`}
            title="Delete"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </article>
  );
}

export function DiaryGridPage({
  entries,
  pageNumber,
  totalPages,
  side,
  isBlankTrailing = false,
  isFlipBusyRef,
  onZoom,
  onEdit,
  onDelete,
  onAddNew,
}: DiaryGridPageProps) {
  function stopForButton(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  const isEmpty = entries.length === 0;
  const gridClass =
    entries.length === 1
      ? 'page-grid-1'
      : entries.length === 2
        ? 'page-grid-2'
        : 'page-grid-4';

  return (
    <div className={`flip-page-inner is-${side}`}>
      <div className="flip-page-header">
        <span className="flip-page-label">
          {isBlankTrailing ? 'Next page' : `Page ${pageNumber}`}
        </span>
        <span className="flip-page-count">
          {pageNumber} / {totalPages}
        </span>
      </div>

      {isEmpty ? (
        <div className="flip-blank-body">
          <Feather size={28} strokeWidth={1.5} color="var(--ink-muted)" aria-hidden="true" />
          <p className="flip-blank-title">
            {isBlankTrailing ? 'Room for more good days' : 'Your first blank page'}
          </p>
          <p className="flip-blank-desc">
            {isBlankTrailing
              ? 'Add up to 4 photos per page — select, paste, or drag several at once.'
              : 'Save a kind message, a proud win, or paste several screenshots right onto this diary.'}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onMouseDown={stopForButton}
            onTouchStart={stopForButton}
            onPointerDown={stopForButton}
            onClick={(e) => {
              e.stopPropagation();
              onAddNew();
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{isBlankTrailing ? 'Add moments' : 'Add your first moment'}</span>
          </button>
        </div>
      ) : (
        <div className={`page-grid ${gridClass}`}>
          {entries.map((entry) => (
            <EntryTile
              key={entry.id}
              entry={entry}
              compact={entries.length > 1}
              isFlipBusyRef={isFlipBusyRef}
              onZoom={onZoom}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}

      <div className="flip-page-footer" aria-hidden="true">
        <span className="flip-corner-cue">Drag corner or edge to turn</span>
      </div>
    </div>
  );
}
