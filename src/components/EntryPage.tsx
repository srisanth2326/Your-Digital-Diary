import { useEffect, useState } from 'react';
import { Pencil, Sparkles, Trash2, ZoomIn } from 'lucide-react';
import type { DiaryEntry } from '../types';

interface EntryPageProps {
  entry: DiaryEntry;
  index: number;
  total: number;
  onZoom: (src: string, entry: DiaryEntry) => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
}

function formatFullDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatKeepsakeParts(isoDate: string): { day: string; monthYear: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return { day: '—', monthYear: isoDate };
  const date = new Date(y, m - 1, d);
  return {
    day: String(d),
    monthYear: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  };
}

export function EntryPage({ entry, index, total, onZoom, onEdit, onDelete }: EntryPageProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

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

  const keepsake = formatKeepsakeParts(entry.date);

  return (
    <>
      {/* Left page: photo print OR decorative date keepsake */}
      <div className={`spread-page spread-page-left ${imageUrl ? '' : 'is-text-only'}`}>
        {imageUrl ? (
          <figure className="photo-mount" style={{ margin: 0 }}>
            <button
              type="button"
              className="photo-zoom-btn"
              onClick={() => onZoom(imageUrl, entry)}
              aria-label="Zoom picture"
            >
              <img src={imageUrl} alt={entry.note || `Moment saved on ${formatFullDate(entry.date)}`} />
              <span className="photo-zoom-pill" aria-hidden="true">
                <ZoomIn size={13} />
                Tap to zoom
              </span>
            </button>
          </figure>
        ) : (
          <div className="keepsake-plate" aria-hidden="true">
            <Sparkles size={24} strokeWidth={1.6} />
            <div className="keepsake-date-big">{keepsake.day}</div>
            <div className="keepsake-month">{keepsake.monthYear}</div>
            <p className="keepsake-caption">A good moment worth remembering</p>
          </div>
        )}
      </div>

      {/* Right page: date header, handwritten note, edit & delete controls */}
      <div className="spread-page spread-page-right">
        <div className="entry-date-header">
          <h3 className="entry-date-label">{formatFullDate(entry.date)}</h3>
          <span className="entry-number-chip">
            {index + 1} / {total}
          </span>
        </div>

        <div className="entry-note-body">
          {entry.note.trim() ? (
            <p className="entry-note-text">{entry.note}</p>
          ) : (
            <p className="entry-note-placeholder">Saved picture moment</p>
          )}
        </div>

        <div className="entry-actions-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onEdit(entry)}
            aria-label="Edit entry"
          >
            <Pencil size={15} aria-hidden="true" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            onClick={() => onDelete(entry)}
            aria-label="Delete entry"
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </>
  );
}
