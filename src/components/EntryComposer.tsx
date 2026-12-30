import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Plus, Upload, X } from 'lucide-react';
import { generateId, PAGE_CAPACITY, todayIsoDate } from '../db';
import { extractImagesFromDataTransfer, processImageFile } from '../imageUtils';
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

interface BatchItem extends EntryDraft {
  key: string;
  previewUrl: string;
}

interface EntryComposerProps {
  mode: 'create' | 'edit';
  targetPageLabel?: string;
  availableSlots?: number;
  initialEntry?: DiaryEntry;
  initialFiles?: File[] | null;
  onSave: (drafts: EntryDraft[], overflowMode?: 'spill' | 'fit-only') => Promise<void>;
  onClose: () => void;
}

export function EntryComposer({
  mode,
  targetPageLabel = 'this page',
  availableSlots = PAGE_CAPACITY,
  initialEntry,
  initialFiles,
  onSave,
  onClose,
}: EntryComposerProps) {
  const [items, setItems] = useState<BatchItem[]>(() => {
    if (mode === 'edit' && initialEntry) {
      return [
        {
          key: initialEntry.id,
          date: initialEntry.date,
          note: initialEntry.note,
          imageBlob: initialEntry.imageBlob,
          imageMime: initialEntry.imageMime,
          imageWidth: initialEntry.imageWidth,
          imageHeight: initialEntry.imageHeight,
          previewUrl: initialEntry.imageBlob ? URL.createObjectURL(initialEntry.imageBlob) : '',
        },
      ];
    }
    return [
      {
        key: generateId(),
        date: todayIsoDate(),
        note: '',
        previewUrl: '',
      },
    ];
  });

  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingOverflow, setPendingOverflow] = useState<EntryDraft[] | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    items.forEach((item) => {
      if (item.previewUrl) urls.add(item.previewUrl);
    });
  }, [items]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  async function ingestImages(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setProcessing(true);
    try {
      const processedList = await Promise.all(files.map((f) => processImageFile(f)));

      setItems((prev) => {
        if (mode === 'edit') {
          const first = processedList[0];
          const url = URL.createObjectURL(first.blob);
          return [
            {
              ...prev[0],
              imageBlob: first.blob,
              imageMime: first.mime,
              imageWidth: first.width,
              imageHeight: first.height,
              previewUrl: url,
            },
          ];
        }

        const next = [...prev];
        let startIdx = 0;
        if (next.length === 1 && !next[0].imageBlob) {
          const first = processedList[0];
          const url = URL.createObjectURL(first.blob);
          next[0] = {
            ...next[0],
            imageBlob: first.blob,
            imageMime: first.mime,
            imageWidth: first.width,
            imageHeight: first.height,
            previewUrl: url,
          };
          startIdx = 1;
        }

        const defaultDate = next[0]?.date || todayIsoDate();
        for (let i = startIdx; i < processedList.length; i++) {
          const p = processedList[i];
          next.push({
            key: generateId(),
            date: defaultDate,
            note: '',
            imageBlob: p.blob,
            imageMime: p.mime,
            imageWidth: p.width,
            imageHeight: p.height,
            previewUrl: URL.createObjectURL(p.blob),
          });
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load one or more pictures.');
    } finally {
      setProcessing(false);
    }
  }

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      void ingestImages(initialFiles);
    }
  }, [initialFiles]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (pendingOverflow) setPendingOverflow(null);
        else onClose();
      }
    }
    function handlePaste(e: ClipboardEvent) {
      if (pendingOverflow) return;
      const files = extractImagesFromDataTransfer(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        void ingestImages(files);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [onClose, pendingOverflow]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length > 0) {
      void ingestImages(fileList);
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
    const files = extractImagesFromDataTransfer(e.dataTransfer);
    if (files.length > 0) {
      void ingestImages(files);
    } else {
      setError('Drop one or more picture files (PNG, JPG, WebP, or GIF).');
    }
  }

  function updateItem(key: string, partial: Partial<BatchItem>) {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...partial } : item)));
  }

  function removeItem(key: string) {
    setItems((prev) => {
      if (prev.length === 1) {
        return [
          {
            ...prev[0],
            imageBlob: undefined,
            imageMime: undefined,
            imageWidth: undefined,
            imageHeight: undefined,
            previewUrl: '',
          },
        ];
      }
      return prev.filter((item) => item.key !== key);
    });
    setError(null);
  }

  async function finalizeSave(drafts: EntryDraft[], overflowMode?: 'spill' | 'fit-only') {
    setSaving(true);
    setError(null);
    try {
      await onSave(drafts, overflowMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your moments.');
      setSaving(false);
      setPendingOverflow(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validDrafts: EntryDraft[] = items
      .filter((item) => item.note.trim().length > 0 || Boolean(item.imageBlob))
      .map((item) => ({
        date: item.date || todayIsoDate(),
        note: item.note.trim().slice(0, MAX_NOTE_LENGTH),
        imageBlob: item.imageBlob,
        imageMime: item.imageMime,
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
      }));

    if (validDrafts.length === 0) {
      setError('Write a short note or add at least one picture to save.');
      return;
    }

    // Ask before spilling extra photos onto the next page(s)!
    if (mode === 'create' && validDrafts.length > availableSlots) {
      setPendingOverflow(validDrafts);
      return;
    }

    await finalizeSave(validDrafts);
  }

  const isBatch = mode === 'create' && items.length > 1;
  const single = items[0];
  const singleRemaining = MAX_NOTE_LENGTH - (single?.note.length ?? 0);
  const overflowExtra = pendingOverflow ? Math.max(0, pendingOverflow.length - availableSlots) : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (pendingOverflow) setPendingOverflow(null);
          else onClose();
        }
      }}
    >
      <form
        className={`modal-card ${isBatch ? 'modal-card-wide' : ''}`}
        onSubmit={handleSubmit}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="modal-header">
          <div>
            <h2 id="composer-title" className="modal-title">
              {mode === 'edit'
                ? 'Edit this moment'
                : isBatch
                  ? `Add ${items.length} photos to ${targetPageLabel}`
                  : `Add to ${targetPageLabel}`}
            </h2>
            {mode === 'create' && (
              <p className="composer-capacity-note">
                {availableSlots === 0
                  ? `${targetPageLabel} is already full (4/4) — extra photos will go on a new page if you confirm.`
                  : `${availableSlots} ${availableSlots === 1 ? 'spot' : 'spots'} left on ${targetPageLabel} (max 4 per page).`}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {pendingOverflow ? (
          <div className="overflow-confirm-box" role="alertdialog" aria-label="Too many photos for this page">
            <h3 className="overflow-confirm-title">
              More photos than fit on {targetPageLabel}
            </h3>
            <p className="overflow-confirm-text">
              {availableSlots > 0 ? (
                <>
                  <strong>{targetPageLabel}</strong> has room for{' '}
                  <strong>{availableSlots}</strong> more{' '}
                  {availableSlots === 1 ? 'photo' : 'photos'}, and you selected{' '}
                  <strong>{pendingOverflow.length}</strong>. Would you like to put the extra{' '}
                  <strong>{overflowExtra}</strong> on the next page{overflowExtra > 4 ? 's' : ''}?
                </>
              ) : (
                <>
                  <strong>{targetPageLabel}</strong> already has 4 photos. Would you like to place
                  these <strong>{pendingOverflow.length}</strong> on a new page
                  {pendingOverflow.length > 4 ? 's' : ''}?
                </>
              )}
            </p>
            <div className="modal-footer" style={{ justifyContent: 'flex-start' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => void finalizeSave(pendingOverflow, 'spill')}
              >
                {availableSlots > 0
                  ? `Put extra ${overflowExtra} on next page${overflowExtra > 4 ? 's' : ''}`
                  : `Add to new page${pendingOverflow.length > 4 ? 's' : ''}`}
              </button>
              {availableSlots > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => void finalizeSave(pendingOverflow, 'fit-only')}
                >
                  Keep only {availableSlots} here
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={() => setPendingOverflow(null)}
              >
                Back
              </button>
            </div>
          </div>
        ) : !isBatch ? (
          <>
            <div className="field-group">
              <label htmlFor="entry-date" className="field-label">
                Date
              </label>
              <input
                id="entry-date"
                type="date"
                value={single.date}
                onChange={(e) => updateItem(single.key, { date: e.target.value })}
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
                    singleRemaining <= 0 ? 'is-limit' : singleRemaining <= 30 ? 'is-near' : ''
                  }`}
                  aria-live="polite"
                >
                  {single.note.length} / {MAX_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                id="entry-note"
                maxLength={MAX_NOTE_LENGTH}
                value={single.note}
                onChange={(e) =>
                  updateItem(single.key, { note: e.target.value.slice(0, MAX_NOTE_LENGTH) })
                }
                placeholder="Write a kind message, a win, or what made today bright..."
                className="text-area text-area-hand"
              />
            </div>

            <div className="field-group">
              <span className="field-label">
                {mode === 'edit' ? 'Picture (optional)' : 'Pictures (add 1 or several at once)'}
              </span>

              {single.previewUrl ? (
                <div className="image-preview-stack">
                  <div className="image-preview-wrap">
                    <img src={single.previewUrl} alt="Selected moment preview" />
                    <button
                      type="button"
                      className="image-preview-remove"
                      onClick={() => removeItem(single.key)}
                      aria-label="Remove picture"
                      title="Remove picture"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  {mode === 'create' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => uploadInputRef.current?.click()}
                      disabled={processing}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Add more photos</span>
                    </button>
                  )}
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
                      ? 'Preparing pictures...'
                      : mode === 'edit'
                        ? 'Paste a screenshot (Ctrl+V / Cmd+V) or drag & drop a file here'
                        : 'Select, paste, or drag & drop one or several pictures at once'}
                  </p>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="batch-section">
            <div className="batch-toolbar">
              <span className="batch-hint">
                Each photo gets its own date and note.
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => uploadInputRef.current?.click()}
                disabled={processing}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add more</span>
              </button>
            </div>

            <div className={`batch-list ${isDragging ? 'is-dragging' : ''}`}>
              {items.map((item, idx) => {
                const rem = MAX_NOTE_LENGTH - item.note.length;
                return (
                  <div className="batch-item-card" key={item.key}>
                    <div className="batch-thumb-wrap">
                      {item.previewUrl ? (
                        <img src={item.previewUrl} alt={`Photo ${idx + 1} preview`} />
                      ) : (
                        <ImagePlus size={22} color="var(--ink-muted)" aria-hidden="true" />
                      )}
                      <span className="batch-index-badge">{idx + 1}</span>
                    </div>

                    <div className="batch-fields">
                      <div className="field-row-between">
                        <input
                          type="date"
                          aria-label={`Date for photo ${idx + 1}`}
                          value={item.date}
                          onChange={(e) => updateItem(item.key, { date: e.target.value })}
                          className="text-input batch-date-input"
                          required
                        />
                        <span
                          className={`char-counter ${
                            rem <= 0 ? 'is-limit' : rem <= 30 ? 'is-near' : ''
                          }`}
                        >
                          {item.note.length} / {MAX_NOTE_LENGTH}
                        </span>
                      </div>
                      <textarea
                        maxLength={MAX_NOTE_LENGTH}
                        aria-label={`Note for photo ${idx + 1}`}
                        value={item.note}
                        onChange={(e) =>
                          updateItem(item.key, { note: e.target.value.slice(0, MAX_NOTE_LENGTH) })
                        }
                        placeholder="Add a short note for this photo..."
                        className="text-area text-area-hand batch-note-input"
                      />
                    </div>

                    <button
                      type="button"
                      className="btn btn-ghost btn-icon batch-remove-btn"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove photo ${idx + 1}`}
                      title="Remove photo"
                    >
                      <X size={17} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          multiple={mode === 'create'}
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

        {processing && (
          <div className="info-banner" role="status">
            Preparing pictures...
          </div>
        )}

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        {!pendingOverflow && (
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || processing}>
              {saving
                ? 'Saving...'
                : mode === 'edit'
                  ? 'Save changes'
                  : isBatch
                    ? `Save ${items.length} photos`
                    : 'Save moment'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
