import { useEffect, useState } from 'react';
import { Pencil, RotateCcw, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { DiaryEntry } from '../types';

interface ImageLightboxProps {
  src: string;
  entry: DiaryEntry;
  onEdit?: (entry: DiaryEntry) => void;
  onDelete?: (entry: DiaryEntry) => void;
  onClose: () => void;
}

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ImageLightbox({ src, entry, onEdit, onDelete, onClose }: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isZoomed = zoom > 1;

  return (
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Zoomed picture"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-toolbar">
        <span className="lightbox-date-label">{formatDate(entry.date)}</span>
        <div className="lightbox-controls">
          <button
            type="button"
            className="lightbox-btn"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
            disabled={zoom <= 1}
            aria-label="Zoom out"
          >
            <ZoomOut size={16} />
          </button>
          <span style={{ fontSize: '0.8rem', minWidth: 42, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="lightbox-btn"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
            disabled={zoom >= 3}
            aria-label="Zoom in"
          >
            <ZoomIn size={16} />
          </button>
          {isZoomed && (
            <button
              type="button"
              className="lightbox-btn"
              onClick={() => setZoom(1)}
              aria-label="Reset zoom"
            >
              <RotateCcw size={15} />
            </button>
          )}
          <button
            type="button"
            className="lightbox-btn"
            onClick={onClose}
            aria-label="Close zoom view"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        className="lightbox-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={src}
          alt={entry.note || `Moment saved on ${formatDate(entry.date)}`}
          className={`lightbox-img ${isZoomed ? 'is-zoomed' : ''}`}
          style={isZoomed ? { width: `${zoom * 100}%`, maxWidth: 'none' } : undefined}
          onClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
        />
      </div>

      <div className="lightbox-caption-bar">
        <p className="lightbox-note-text">
          {entry.note.trim() ? entry.note : 'Saved picture moment'}
        </p>
        {(onEdit || onDelete) && (
          <div className="lightbox-controls">
            {onEdit && (
              <button
                type="button"
                className="lightbox-btn"
                onClick={() => {
                  onClose();
                  onEdit(entry);
                }}
              >
                <Pencil size={14} aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="lightbox-btn lightbox-btn-danger"
                onClick={() => {
                  onClose();
                  onDelete(entry);
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
