import { useEffect, useRef, useState } from 'react';
import { Feather, Pencil, Plus, Sparkles, Trash2, ZoomIn } from 'lucide-react';
import { PAGE_CAPACITY } from '../db';
import type { DiaryEntry } from '../types';

interface DiaryGridPageProps {
  pageId: string;
  entries: DiaryEntry[];
  pageNumber: number; // 1-based
  totalPages: number;
  side: 'left' | 'right' | 'single';
  isReadyNewPage?: boolean;
  canRemovePage?: boolean;
  isFlipBusyRef: React.MutableRefObject<boolean>;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
  onAddToPage: (pageId: string, isReadyNewPage?: boolean) => void;
  onRemoveEmptyPage?: (pageId: string) => void;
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
  featured: boolean;
  isFlipBusyRef: React.MutableRefObject<boolean>;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

function EntryTile({
  entry,
  compact,
  featured,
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
    // Stationary tap opens zoom lightbox; dragging across photo turns the page!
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
    <article
      className={`grid-tile ${imageUrl ? 'has-photo' : 'is-text-only'} ${
        compact ? 'is-compact' : ''
      } ${featured ? 'is-featured' : ''}`}
    >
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
          <Sparkles
            size={compact ? 16 : 22}
            strokeWidth={1.6}
            className="grid-keepsake-icon"
            aria-hidden="true"
          />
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
  pageId,
  entries,
  pageNumber,
  totalPages,
  side,
  isReadyNewPage = false,
  canRemovePage = false,
  isFlipBusyRef,
  onZoom,
  onEdit,
  onDelete,
  onAddToPage,
  onRemoveEmptyPage,
}: DiaryGridPageProps) {
  function stopForButton(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  const isEmpty = entries.length === 0;
  const isFull = entries.length >= PAGE_CAPACITY;
  const gridClass =
    entries.length === 1
      ? 'page-grid-1'
      : entries.length === 2
        ? 'page-grid-2'
        : entries.length === 3
          ? 'page-grid-3'
          : 'page-grid-4';

  return (
    <div className={`flip-page-inner is-${side}`}>
      <div className="flip-page-header">
        <div className="flip-page-header-left">
          <span className="flip-page-label">
            {isReadyNewPage ? 'New page' : `Page ${pageNumber}`}
          </span>
          <span className="flip-page-count">
            {isReadyNewPage ? `${pageNumber} / ${totalPages}` : `${entries.length}/${PAGE_CAPACITY}`}
          </span>
        </div>

        {/* Hide the "Add photo" button automatically when a page has 4 photos! */}
        {!isFull && !isEmpty && (
          <button
            type="button"
            className="page-add-inline-btn"
            onMouseDown={stopForButton}
            onTouchStart={stopForButton}
            onPointerDown={stopForButton}
            onClick={(e) => {
              e.stopPropagation();
              onAddToPage(pageId, isReadyNewPage);
            }}
            aria-label={`Add photo to page ${pageNumber}`}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Add photo</span>
          </button>
        )}
      </div>

      {isEmpty ? (
        <div className="flip-blank-body">
          <Feather size={28} strokeWidth={1.5} color="var(--ink-muted)" aria-hidden="true" />
          <p className="flip-blank-title">
            {isReadyNewPage ? 'Start a new page' : pageNumber === 1 ? 'Your first blank page' : 'Blank page'}
          </p>
          <p className="flip-blank-desc">
            Add 1, 2, 3, or 4 photos to this page. Leave it light or fill it up anytime.
          </p>
          <div
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}
            onMouseDown={stopForButton}
            onTouchStart={stopForButton}
            onPointerDown={stopForButton}
          >
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onAddToPage(pageId, isReadyNewPage);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Add photo</span>
            </button>
            {canRemovePage && onRemoveEmptyPage && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveEmptyPage(pageId);
                }}
              >
                Remove empty page
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={`page-grid ${gridClass}`}>
          {entries.map((entry, idx) => (
            <EntryTile
              key={entry.id}
              entry={entry}
              compact={entries.length === 4 || (entries.length === 3 && idx > 0)}
              featured={entries.length === 3 && idx === 0}
              isFlipBusyRef={isFlipBusyRef}
              onZoom={onZoom}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}

      <div className="flip-page-footer" aria-hidden="true">
        <span className="flip-page-foot-num">
          {pageNumber} / {totalPages}
        </span>
        <span className="flip-corner-cue">Drag corner to turn</span>
      </div>
    </div>
  );
}
