import { useEffect, useRef, useState } from 'react';
import { Download, Lock, Smartphone, Upload, X } from 'lucide-react';
import { validateBackup } from '../db';
import type { BackupPayload, CoverChoice, DiarySettings } from '../types';
import { CoverColorPicker } from './CoverColorPicker';

interface SettingsDrawerProps {
  settings: DiarySettings;
  entryCount: number;
  canInstall: boolean;
  onUpdateSettings: (partial: Partial<Pick<DiarySettings, 'title' | 'coverColor' | 'customHex' | 'sortOrder'>>) => void;
  onExport: () => Promise<void>;
  onImport: (payload: BackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onInstallApp: () => Promise<void>;
  onClose: () => void;
}

export function SettingsDrawer({
  settings,
  entryCount,
  canInstall,
  onUpdateSettings,
  onExport,
  onImport,
  onInstallApp,
  onClose,
}: SettingsDrawerProps) {
  const [titleDraft, setTitleDraft] = useState(settings.title);
  const [customHexDraft, setCustomHexDraft] = useState(settings.customHex ?? '#506b6f');
  const [exporting, setExporting] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function handleSaveTitle() {
    const cleaned = titleDraft.trim() || 'Your Digital Diary';
    setTitleDraft(cleaned);
    onUpdateSettings({ title: cleaned });
  }

  function handleCoverChange(choice: CoverChoice, nextHex?: string) {
    if (choice === 'custom') {
      const hex = nextHex ?? customHexDraft;
      setCustomHexDraft(hex);
      onUpdateSettings({ coverColor: 'custom', customHex: hex });
    } else {
      onUpdateSettings({ coverColor: choice });
    }
  }

  async function handleExportClick() {
    setError(null);
    setExporting(true);
    try {
      await onExport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setPendingBackup(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateBackup(parsed);
      setPendingBackup(validated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read that backup file. Please choose a valid .json backup.'
      );
    }
  }

  async function handleConfirmImport(mode: 'merge' | 'replace') {
    if (!pendingBackup) return;
    setError(null);
    setImporting(true);
    try {
      await onImport(pendingBackup, mode);
      setPendingBackup(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="settings-title" className="modal-title">
            Diary settings
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={20} />
          </button>
        </div>

        <div className="field-group">
          <label htmlFor="settings-book-title" className="field-label">
            Book title
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="settings-book-title"
              type="text"
              maxLength={60}
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleSaveTitle}
              className="text-input text-input-hand"
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveTitle}>
              Save
            </button>
          </div>
        </div>

        <CoverColorPicker
          coverColor={settings.coverColor}
          customHex={customHexDraft}
          onChange={handleCoverChange}
        />

        <div className="settings-section">
          <h3 className="settings-section-title">Page order</h3>
          <div className="segmented-toggle" role="group" aria-label="Entry sort order">
            <button
              type="button"
              className={settings.sortOrder === 'newest' ? 'is-active' : ''}
              onClick={() => onUpdateSettings({ sortOrder: 'newest' })}
            >
              Newest first
            </button>
            <button
              type="button"
              className={settings.sortOrder === 'oldest' ? 'is-active' : ''}
              onClick={() => onUpdateSettings({ sortOrder: 'oldest' })}
            >
              Oldest first
            </button>
          </div>
        </div>

        <div className="settings-section">
          <h3 className="settings-section-title">Backup &amp; restore</h3>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
            Your diary currently has <strong>{entryCount}</strong>{' '}
            {entryCount === 1 ? 'moment' : 'moments'}. Export a backup file anytime to keep a safe
            copy or move to another device.
          </p>

          <div className="settings-btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportClick}
              disabled={exporting}
            >
              <Download size={15} aria-hidden="true" />
              <span>{exporting ? 'Preparing...' : 'Export backup'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
            >
              <Upload size={15} aria-hidden="true" />
              <span>Import backup</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="sr-only"
          />

          {pendingBackup && (
            <div className="info-banner" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                Found backup <strong>“{pendingBackup.settings.title}”</strong> with{' '}
                <strong>{pendingBackup.entries.length}</strong>{' '}
                {pendingBackup.entries.length === 1 ? 'moment' : 'moments'}.
              </div>
              <div className="settings-btn-row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={importing}
                  onClick={() => handleConfirmImport('merge')}
                >
                  Merge (keep existing)
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={importing}
                  onClick={() => handleConfirmImport('replace')}
                >
                  Replace diary
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={importing}
                  onClick={() => setPendingBackup(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}
        </div>

        {canInstall && (
          <div className="settings-section">
            <h3 className="settings-section-title">Install app</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onInstallApp} style={{ alignSelf: 'flex-start' }}>
              <Smartphone size={15} aria-hidden="true" />
              <span>Install to device</span>
            </button>
          </div>
        )}

        <div className="welcome-privacy-note">
          <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            Everything is stored privately in your browser’s IndexedDB on this device. Nothing is
            ever uploaded or shared.
          </span>
        </div>
      </div>
    </div>
  );
}
