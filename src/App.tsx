import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, ImagePlus, Lock, Settings, WifiOff } from 'lucide-react';
import { coverCssVars, resolveCoverTheme } from './colors';
import { ClosedNotebook } from './components/ClosedNotebook';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EntryComposer, type EntryDraft } from './components/EntryComposer';
import { ImageLightbox } from './components/ImageLightbox';
import { OpenNotebook } from './components/OpenNotebook';
import { SettingsDrawer } from './components/SettingsDrawer';
import { WelcomeScreen } from './components/WelcomeScreen';
import {
  deleteEntry,
  exportBackup,
  generateId,
  getAllEntries,
  getSettings,
  importBackup,
  saveEntry,
  saveSettings,
  sortEntries,
  todayIsoDate,
} from './db';
import { extractImageFromDataTransfer } from './imageUtils';
import type { BackupPayload, CoverChoice, DiaryEntry, DiarySettings } from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<DiarySettings | null>(null);
  const [rawEntries, setRawEntries] = useState<DiaryEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [composerState, setComposerState] = useState<
    | { mode: 'create'; initialFile?: File | null }
    | { mode: 'edit'; entry: DiaryEntry }
    | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<DiaryEntry | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string; caption?: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draggingGlobal, setDraggingGlobal] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load saved diary from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedSettings, savedEntries] = await Promise.all([getSettings(), getAllEntries()]);
        if (!active) return;
        setSettings(savedSettings ?? null);
        setRawEntries(savedEntries);
      } catch {
        if (active) showToast('Could not open local diary storage.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  // Listen for online/offline status & PWA install prompt
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      showToast('Your Digital Diary is installed on this device.');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showToast]);

  const theme = useMemo(
    () =>
      settings
        ? resolveCoverTheme(settings.coverColor, settings.customHex)
        : resolveCoverTheme('red'),
    [settings]
  );

  // Sync mobile browser status bar theme colour with cover colour
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme.baseDark);
    }
    if (settings?.title) {
      document.title = settings.title;
    }
  }, [theme.baseDark, settings?.title]);

  const entries = useMemo(
    () => sortEntries(rawEntries, settings?.sortOrder ?? 'newest'),
    [rawEntries, settings?.sortOrder]
  );

  const anyModalOpen = Boolean(composerState || deleteTarget || lightbox || settingsOpen);

  // Arrow keys for desktop page flipping
  useEffect(() => {
    if (!isOpen || anyModalOpen || entries.length <= 1) return;
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setCurrentIndex((idx) => Math.min(entries.length - 1, idx + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((idx) => Math.max(0, idx - 1));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, anyModalOpen, entries.length]);

  // Global paste image to open composer directly
  useEffect(() => {
    if (!settings || anyModalOpen) return;
    function handlePaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const file = extractImageFromDataTransfer(e.clipboardData);
      if (file) {
        e.preventDefault();
        setIsOpen(true);
        setComposerState({ mode: 'create', initialFile: file });
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [settings, anyModalOpen]);

  // Global drag & drop onto diary desk
  useEffect(() => {
    if (!settings || anyModalOpen) return;
    function handleDragEnter(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return;
      dragDepthRef.current += 1;
      setDraggingGlobal(true);
    }
    function handleDragOver(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    }
    function handleDragLeave(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDraggingGlobal(false);
    }
    function handleDrop(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDraggingGlobal(false);
      const file = extractImageFromDataTransfer(e.dataTransfer);
      if (file) {
        setIsOpen(true);
        setComposerState({ mode: 'create', initialFile: file });
      } else {
        showToast('Please drop an image file (PNG, JPG, WebP, or GIF).');
      }
    }
    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [settings, anyModalOpen, showToast]);

  async function handleCompleteWelcome(title: string, coverColor: CoverChoice, customHex?: string) {
    const now = new Date().toISOString();
    const created: DiarySettings = {
      id: 'diary',
      title,
      coverColor,
      customHex,
      sortOrder: 'newest',
      createdAt: now,
      updatedAt: now,
    };
    await saveSettings(created);
    setSettings(created);
    setIsOpen(false);
    setIsOpening(false);
    showToast('Your diary is ready — tap to open it.');
  }

  function handleOpenNotebook() {
    if (isOpening || isOpen) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setIsOpening(true);
    window.setTimeout(() => {
      setIsOpen(true);
      setIsOpening(false);
    }, prefersReduced ? 80 : 620);
  }

  function handleCloseNotebook() {
    setIsOpen(false);
    setIsOpening(false);
  }

  async function handleUpdateSettings(
    partial: Partial<Pick<DiarySettings, 'title' | 'coverColor' | 'customHex' | 'sortOrder'>>
  ) {
    if (!settings) return;
    const next: DiarySettings = {
      ...settings,
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    setSettings(next);
    await saveSettings(next);
  }

  async function handleSaveEntry(draft: EntryDraft) {
    const now = new Date().toISOString();
    if (composerState?.mode === 'edit') {
      const updated: DiaryEntry = {
        ...composerState.entry,
        date: draft.date,
        note: draft.note,
        imageBlob: draft.imageBlob,
        imageMime: draft.imageMime,
        imageWidth: draft.imageWidth,
        imageHeight: draft.imageHeight,
        updatedAt: now,
      };
      await saveEntry(updated);
      setRawEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setComposerState(null);
      showToast('Moment updated.');
      return;
    }

    const created: DiaryEntry = {
      id: generateId(),
      date: draft.date,
      note: draft.note,
      imageBlob: draft.imageBlob,
      imageMime: draft.imageMime,
      imageWidth: draft.imageWidth,
      imageHeight: draft.imageHeight,
      createdAt: now,
      updatedAt: now,
    };
    await saveEntry(created);
    const nextList = [...rawEntries, created];
    setRawEntries(nextList);
    const sortedNext = sortEntries(nextList, settings?.sortOrder ?? 'newest');
    const newIndex = sortedNext.findIndex((e) => e.id === created.id);
    if (newIndex >= 0) setCurrentIndex(newIndex);
    setComposerState(null);
    showToast('Moment saved to your diary.');
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    await deleteEntry(id);
    const nextRaw = rawEntries.filter((e) => e.id !== id);
    setRawEntries(nextRaw);
    setDeleteTarget(null);
    setCurrentIndex((idx) => Math.max(0, Math.min(idx, Math.max(0, nextRaw.length - 1))));
    showToast('Moment deleted.');
  }

  async function handleExportBackup() {
    if (!settings) return;
    const payload = await exportBackup(settings, entries);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = settings.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'your-digital-diary';
    a.download = `${slug}-backup-${todayIsoDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup file downloaded.');
  }

  async function handleImportBackup(payload: BackupPayload, mode: 'merge' | 'replace') {
    if (!settings) return;
    const result = await importBackup(payload, mode, settings);
    setSettings(result.settings);
    setRawEntries(result.entries);
    setCurrentIndex(0);
    showToast(
      mode === 'replace'
        ? `Diary restored with ${result.addedCount} ${result.addedCount === 1 ? 'moment' : 'moments'}.`
        : result.addedCount === 0
          ? 'No new moments to add — all entries already exist.'
          : `Added ${result.addedCount} new ${result.addedCount === 1 ? 'moment' : 'moments'}.`
    );
  }

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  }

  const rootVars = coverCssVars(theme) as React.CSSProperties;

  if (loading) {
    return (
      <div className="desk-surface" style={rootVars}>
        <p style={{ fontFamily: 'var(--font-hand)', fontSize: '1.3rem', color: 'var(--ink-secondary)' }}>
          Opening your desk...
        </p>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="desk-surface" style={rootVars}>
        <WelcomeScreen onComplete={handleCompleteWelcome} />
      </div>
    );
  }

  return (
    <div className="desk-surface" style={rootVars}>
      <header className="app-header">
        <div className="app-header-brand">
          <h1 className="app-header-title">{settings.title}</h1>
          {isOffline && (
            <span className="offline-badge" title="Working offline from device storage">
              <WifiOff size={12} aria-hidden="true" />
              Offline
            </span>
          )}
        </div>

        <div className="app-header-actions">
          {isOpen && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCloseNotebook}
              aria-label="Close notebook"
            >
              <BookMarked size={15} aria-hidden="true" />
              <span>Close book</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={() => setSettingsOpen(true)}
            aria-label="Diary settings, backup, and cover colour"
            title="Settings & Backup"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {!isOpen ? (
        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <ClosedNotebook
            title={settings.title}
            theme={theme}
            entryCount={entries.length}
            isOpening={isOpening}
            onOpen={handleOpenNotebook}
          />
        </main>
      ) : (
        <main style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
          <OpenNotebook
            theme={theme}
            entries={entries}
            currentIndex={currentIndex}
            onNavigate={setCurrentIndex}
            onAddNew={() => setComposerState({ mode: 'create' })}
            onZoom={(src, entry) =>
              setLightbox({
                src,
                alt: entry.note || `Moment saved on ${entry.date}`,
                caption: entry.note || entry.date,
              })
            }
            onEdit={(entry) => setComposerState({ mode: 'edit', entry })}
            onDelete={(entry) => setDeleteTarget(entry)}
          />
        </main>
      )}

      <footer className="privacy-footer">
        <Lock size={13} aria-hidden="true" />
        <span>Stored only on this device · Nothing uploaded or shared</span>
      </footer>

      {draggingGlobal && (
        <div className="drop-overlay" aria-hidden="true">
          <ImagePlus size={44} />
          <p className="drop-overlay-title">Drop picture to save a moment</p>
        </div>
      )}

      {composerState && (
        <EntryComposer
          mode={composerState.mode}
          initialEntry={composerState.mode === 'edit' ? composerState.entry : undefined}
          initialFile={composerState.mode === 'create' ? composerState.initialFile : null}
          onSave={handleSaveEntry}
          onClose={() => setComposerState(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete this moment?"
          message="This entry and any attached picture will be removed permanently from this device. Export a backup first if you'd like to keep a copy."
          confirmLabel="Delete moment"
          danger
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          caption={lightbox.caption}
          onClose={() => setLightbox(null)}
        />
      )}

      {settingsOpen && (
        <SettingsDrawer
          settings={settings}
          entryCount={entries.length}
          canInstall={Boolean(installPrompt)}
          onUpdateSettings={(partial) => void handleUpdateSettings(partial)}
          onExport={handleExportBackup}
          onImport={handleImportBackup}
          onInstallApp={handleInstallApp}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
