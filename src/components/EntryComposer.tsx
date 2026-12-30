import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Upload, X } from 'lucide-react';
import { todayIsoDate } from '../db';
import { extractImageFromDataTransfer, processImageFile } from '../imageUtils';
import type { DiaryEntry } from '../types';

const MAX_NOTE_LENGTH = 280;

export interface EntryDraft {
  date: string;
  note: string;
  imageBlob?: Blob;
  imageMime?: string;
  imageWidth?: number;
  imageHeight?: number;
}

interface EntryComposerProps {
  mode: 'create' | 'edit';
  initialEntry?: DiaryEntry;
  initialFile?: File | null;
  onSave: (draft: EntryDraft) => Promise<void>;
  onClose: () => void;
}

export function EntryComposer({
  mode,
  initialEntry,
  initialFile,
  onSave,
  onClose,
}: EntryComposerProps) {
  const [date, setDate] = useState(initialEntry?.date ?? todayIsoDate());
  const [note, setNote] = useState(initialEntry?.note ?? '');
  const [imageBlob, setImageBlob] = useState<Blob | undefined>(initialEntry?.imageBlob);
  const [imageMime, setImageMime] = useState<string | undefined>(initialEntry?.imageMime);
  const [imageWidth, setImageWidth] = useState<number | undefined>(initialEntry?.imageWidth);
  const [imageHeight, setImageHeight] = useState<number | undefined>(initialEntry?.imageHeight);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!imageBlob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageBlob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageBlob]);

  async function ingestImage(file: File | Blob) {
    setError(null);
    setProcessing(true);
    try {
      const processed = await processImageFile(file);
      setImageBlob(processed.blob);
      setImageMime(processed.mime);
      setImageWidth(processed.width);
      setImageHeight(processed.height);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that picture.');
    } finally {
      setProcessing(false);
    }
  }

  // Handle pre-dropped or pre-pasted file when opening the composer
  useEffect(() => {
    if (initialFile) {
      void ingestImage(initialFile);
    }
  }, [initialFile]);

  // Escape to close & Ctrl+V paste support inside composer
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    }
    function handlePaste(e: ClipboardEvent) {
      const file = extractImageFromDataTransfer(e.clipboardData);
      if (file) {
        e.preventDefault();
        void ingestImage(file);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [onClose]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void ingestImage(file);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = extractImageFromDataTransfer(e.dataTransfer);
    if (file) {
      void ingestImage(file);
    } else {
      setError('Drop a picture file (PNG, JPG, WebP, or GIF).');
    }
  }

  function handleRemoveImage() {
    setImageBlob(undefined);
    setImageMime(undefined);
    setImageWidth(undefined);
    setImageHeight(undefined);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim() && !imageBlob) {
      setError('Write a short note or add a picture to save this moment.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        date: date || todayIsoDate(),
        note: note.trim().slice(0, MAX_NOTE_LENGTH),
        imageBlob,
        imageMime,
        imageWidth,
        imageHeight,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this moment.');
      setSaving(false);
    }
  }

  const remaining = MAX_NOTE_LENGTH - note.length;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="modal-card"
        onSubmit={handleSubmit}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="modal-header">
          <h2 id="composer-title" className="modal-title">
            {mode === 'create' ? 'Save a good moment' : 'Edit this moment'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <div className="field-group">
          <label htmlFor="entry-date" className="field-label">
            Date
          </label>
          <input
            id="entry-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="text-input"
            required
          />
        </div>

        <div className="field-group">
          <div className="field-row-between">
            <label htmlFor="entry-note" className="field-label">
              Note
            </label>
            <span
              className={`char-counter ${
                remaining <= 0 ? 'is-limit' : remaining <= 30 ? 'is-near' : ''
              }`}
              aria-live="polite"
            >
              {note.length} / {MAX_NOTE_LENGTH}
            </span>
          </div>
          <textarea
            id="entry-note"
            maxLength={MAX_NOTE_LENGTH}
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LENGTH))}
            placeholder="Write a kind message, a win, or what made today bright..."
            className="text-area text-area-hand"
          />
        </div>

        <div className="field-group">
          <span className="field-label">Picture (optional)</span>

          {previewUrl ? (
            <div className="image-preview-wrap">
              <img src={previewUrl} alt="Selected moment preview" />
              <button
                type="button"
                className="image-preview-remove"
                onClick={handleRemoveImage}
                aria-label="Remove picture"
                title="Remove picture"
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className={`image-dropzone ${isDragging ? 'is-dragging' : ''}`}>
              <ImagePlus size={26} color="var(--ink-secondary)" aria-hidden="true" />
              <div className="image-dropzone-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={processing}
                >
                  <Upload size={15} aria-hidden="true" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={processing}
                >
                  <Camera size={15} aria-hidden="true" />
                  <span>Camera</span>
                </button>
              </div>
              <p className="image-dropzone-hint">
                {processing
                  ? 'Preparing picture...'
                  : 'Or paste a screenshot (Ctrl+V / Cmd+V) or drag & drop a file here'}
              </p>
            </div>
          )}

          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="sr-only"
          />
        </div>

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || processing}>
            {saving ? 'Saving...' : mode === 'create' ? 'Save moment' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
