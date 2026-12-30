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
  deletePage,
  ensureExplicitPages,
  exportBackup,
  generateId,
  getAllEntries,
  getAllPages,
  getSettings,
  importBackup,
  PAGE_CAPACITY,
  saveEntries,
  saveEntry,
  savePage,
  savePages,
  saveSettings,
  sortPageEntries,
  todayIsoDate,
} from './db';
import { extractImagesFromDataTransfer } from './imageUtils';
import type { BackupPayload, CoverChoice, DiaryEntry, DiaryPage, DiarySettings } from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type ComposerState =
  | {
      mode: 'create';
      targetPageId: string;
      isReadyNewPage: boolean;
      targetPageLabel: string;
      availableSlots: number;
      initialFiles?: File[] | null;
    }
  | { mode: 'edit'; entry: DiaryEntry }
  | null;

export function App() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<DiarySettings | null>(null);
  const [pages, setPages] = useState<DiaryPage[]>([]);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isOpening, setIsOpening] = useState(false);

  const [composerState, setComposerState] = useState<ComposerState>(null);
  const [deleteTarget, setDeleteTarget] = useState<DiaryEntry | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; entry: DiaryEntry } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draggingGlobal, setDraggingGlobal] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const targetPageRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load saved diary from IndexedDB & safely migrate any legacy v1 entries into explicit pages
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedSettings, savedPages, savedEntries] = await Promise.all([
          getSettings(),
          getAllPages(),
          getAllEntries(),
        ]);
        if (!active) return;
        if (savedSettings) {
          const ensured = await ensureExplicitPages(
            savedPages,
            savedEntries,
            savedSettings.sortOrder
          );
          if (!active) return;
          setSettings(savedSettings);
          setPages(ensured.pages);
          setEntries(ensured.entries);
        } else {
          setSettings(null);
          setPages([]);
          setEntries([]);
        }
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

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.baseDark);
    if (settings?.title) document.title = settings.title;
  }, [theme.baseDark, settings?.title]);

  const orderedPages = useMemo(
    () => [...pages].sort((a, b) => a.order - b.order),
    [pages]
  );

  const openComposerForPage = useCallback(
    (pageId: string, isReadyNewPage = false, initialFiles?: File[] | null) => {
      if (isReadyNewPage) {
        const nextNum = orderedPages.length + 1;
        setComposerState({
          mode: 'create',
          targetPageId: pageId,
          isReadyNewPage: true,
          targetPageLabel: `Page ${nextNum}`,
          availableSlots: PAGE_CAPACITY,
          initialFiles,
        });
        return;
      }

      const idx = orderedPages.findIndex((p) => p.id === pageId);
      const count = entries.filter((e) => e.pageId === pageId).length;
      const availableSlots = Math.max(0, PAGE_CAPACITY - count);
      setComposerState({
        mode: 'create',
        targetPageId: pageId,
        isReadyNewPage: false,
        targetPageLabel: idx >= 0 ? `Page ${idx + 1}` : 'this page',
        availableSlots,
        initialFiles,
      });
    },
    [orderedPages, entries]
  );

  // For global paste/drop: target an empty last page if one exists, otherwise create a new page
  const openComposerForDropOrPaste = useCallback(
    (files: File[]) => {
      setIsOpen(true);
      const lastPage = orderedPages[orderedPages.length - 1];
      if (lastPage && entries.filter((e) => e.pageId === lastPage.id).length === 0) {
        openComposerForPage(lastPage.id, false, files);
      } else {
        openComposerForPage(`__new_drop_${Date.now()}__`, true, files);
      }
    },
    [orderedPages, entries, openComposerForPage]
  );

  const anyModalOpen = Boolean(composerState || deleteTarget || lightbox || settingsOpen);

  useEffect(() => {
    if (!settings || anyModalOpen) return;
    function handlePaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = extractImagesFromDataTransfer(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        openComposerForDropOrPaste(files);
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [settings, anyModalOpen, openComposerForDropOrPaste]);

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
      const files = extractImagesFromDataTransfer(e.dataTransfer);
      if (files.length > 0) {
        openComposerForDropOrPaste(files);
      } else {
        showToast('Please drop one or more image files (PNG, JPG, WebP, or GIF).');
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
  }, [settings, anyModalOpen, openComposerForDropOrPaste, showToast]);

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
    const starterPage: DiaryPage = {
      id: generateId('page'),
      order: 0,
      createdAt: now,
    };
    await saveSettings(created);
    await savePage(starterPage);
    setSettings(created);
    setPages([starterPage]);
    setEntries([]);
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

  async function handleCreateNewPage() {
    const nextOrder = orderedPages.length > 0 ? Math.max(...orderedPages.map((p) => p.order)) + 1 : 0;
    const created: DiaryPage = {
      id: generateId('page'),
      order: nextOrder,
      createdAt: new Date().toISOString(),
    };
    await savePage(created);
    const nextPages = [...orderedPages, created];
    targetPageRef.current = nextPages.length - 1;
    setPages(nextPages);
    showToast(`Added Page ${nextPages.length}.`);
  }

  async function handleRemoveEmptyPage(pageId: string) {
    if (pages.length <= 1) return;
    const hasEntries = entries.some((e) => e.pageId === pageId);
    if (hasEntries) return;
    await deletePage(pageId);
    const idx = orderedPages.findIndex((p) => p.id === pageId);
    const nextPages = orderedPages.filter((p) => p.id !== pageId);
    targetPageRef.current = Math.max(0, Math.min(idx - 1, nextPages.length - 1));
    setPages(nextPages);
    showToast('Empty page removed.');
  }

  async function handleSaveEntries(drafts: EntryDraft[], overflowMode?: 'spill' | 'fit-only') {
    if (drafts.length === 0 || !composerState) return;

    if (composerState.mode === 'edit') {
      const draft = drafts[0];
      const updated: DiaryEntry = {
        ...composerState.entry,
        date: draft.date,
        note: draft.note,
        imageBlob: draft.imageBlob,
        imageMime: draft.imageMime,
        imageWidth: draft.imageWidth,
        imageHeight: draft.imageHeight,
        updatedAt: new Date().toISOString(),
      };
      await saveEntry(updated);
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setComposerState(null);
      showToast('Moment updated.');
      return;
    }

    const baseTime = Date.now();
    const listToSave =
      overflowMode === 'fit-only'
        ? drafts.slice(0, composerState.availableSlots)
        : drafts;

    if (listToSave.length === 0) {
      setComposerState(null);
      return;
    }

    let nextPages = [...orderedPages];
    let targetPage: DiaryPage;
    let targetIndexInPages: number;
    const createdPages: DiaryPage[] = [];

    if (composerState.isReadyNewPage) {
      const nextOrder = nextPages.length > 0 ? Math.max(...nextPages.map((p) => p.order)) + 1 : 0;
      targetPage = {
        id: generateId('page'),
        order: nextOrder,
        createdAt: new Date(baseTime).toISOString(),
      };
      nextPages.push(targetPage);
      createdPages.push(targetPage);
      targetIndexInPages = nextPages.length - 1;
    } else {
      const foundIdx = nextPages.findIndex((p) => p.id === composerState.targetPageId);
      if (foundIdx >= 0) {
        targetPage = nextPages[foundIdx];
        targetIndexInPages = foundIdx;
      } else {
        const nextOrder = nextPages.length > 0 ? Math.max(...nextPages.map((p) => p.order)) + 1 : 0;
        targetPage = {
          id: generateId('page'),
          order: nextOrder,
          createdAt: new Date(baseTime).toISOString(),
        };
        nextPages.push(targetPage);
        createdPages.push(targetPage);
        targetIndexInPages = nextPages.length - 1;
      }
    }

    const existingOnTarget = sortPageEntries(
      entries.filter((e) => e.pageId === targetPage.id)
    );
    const roomOnTarget = Math.max(0, PAGE_CAPACITY - existingOnTarget.length);
    let nextSlot =
      existingOnTarget.length > 0
        ? Math.max(...existingOnTarget.map((e) => e.slotOrder ?? 0)) + 1
        : 0;

    const firstChunk = listToSave.slice(0, roomOnTarget);
    const overflowChunk = listToSave.slice(roomOnTarget);

    const createdEntries: DiaryEntry[] = [];

    firstChunk.forEach((draft, idx) => {
      const stamp = new Date(baseTime + idx).toISOString();
      createdEntries.push({
        id: generateId(),
        date: draft.date,
        note: draft.note,
        pageId: targetPage.id,
        slotOrder: nextSlot++,
        imageBlob: draft.imageBlob,
        imageMime: draft.imageMime,
        imageWidth: draft.imageWidth,
        imageHeight: draft.imageHeight,
        createdAt: stamp,
        updatedAt: stamp,
      });
    });

    // Insert any overflow onto freshly created page(s) right AFTER targetPage,
    // without touching or reflowing any existing later pages!
    if (overflowChunk.length > 0) {
      const insertedPages: DiaryPage[] = [];
      for (let i = 0; i < overflowChunk.length; i += PAGE_CAPACITY) {
        const slice = overflowChunk.slice(i, i + PAGE_CAPACITY);
        const newPage: DiaryPage = {
          id: generateId('page'),
          order: 0, // re-indexed immediately below
          createdAt: new Date(baseTime + i + 100).toISOString(),
        };
        insertedPages.push(newPage);
        createdPages.push(newPage);
        slice.forEach((draft, j) => {
          const stamp = new Date(baseTime + i + j + 200).toISOString();
          createdEntries.push({
            id: generateId(),
            date: draft.date,
            note: draft.note,
            pageId: newPage.id,
            slotOrder: j,
            imageBlob: draft.imageBlob,
            imageMime: draft.imageMime,
            imageWidth: draft.imageWidth,
            imageHeight: draft.imageHeight,
            createdAt: stamp,
            updatedAt: stamp,
          });
        });
      }
      // Insert new overflow pages immediately after targetIndexInPages and normalize order values
      nextPages = [
        ...nextPages.slice(0, targetIndexInPages + 1),
        ...insertedPages,
        ...nextPages.slice(targetIndexInPages + 1),
      ].map((p, idx) => ({ ...p, order: idx }));
      // Persist re-ordered existing pages too
      await savePages(nextPages);
    } else if (createdPages.length > 0) {
      await savePages(createdPages);
    }

    await saveEntries(createdEntries);

    targetPageRef.current = targetIndexInPages;
    setPages(nextPages);
    setEntries((prev) => [...prev, ...createdEntries]);
    setComposerState(null);

    if (overflowChunk.length > 0) {
      showToast(`Saved ${createdEntries.length} photos across ${createdPages.length > 0 ? 'pages' : 'this page and next'}.`);
    } else {
      showToast(
        createdEntries.length === 1
          ? `Saved to Page ${targetIndexInPages + 1}.`
          : `Saved ${createdEntries.length} photos to Page ${targetIndexInPages + 1}.`
      );
    }
  }

  // Deleting a photo ONLY removes it from its own page — never pulls photos from other pages!
  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    await deleteEntry(id);
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setDeleteTarget(null);
    showToast('Photo removed from this page.');
  }

  async function handleExportBackup() {
    if (!settings) return;
    const payload = await exportBackup(settings, orderedPages, entries);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug =
      settings.title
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
    targetPageRef.current = 0;
    setSettings(result.settings);
    setPages(result.pages);
    setEntries(result.entries);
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
    if (outcome === 'accepted') setInstallPrompt(null);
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
            pages={orderedPages}
            entries={entries}
            targetPageRef={targetPageRef}
            canTurnByKeyboard={!anyModalOpen}
            onAddToPage={(pageId, isReadyNew) => openComposerForPage(pageId, Boolean(isReadyNew))}
            onNewPage={() => void handleCreateNewPage()}
            onRemoveEmptyPage={(pageId) => void handleRemoveEmptyPage(pageId)}
            onZoom={(src, entry) => setLightbox({ src, entry })}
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
          <p className="drop-overlay-title">Drop pictures to save on a new page</p>
        </div>
      )}

      {composerState && (
        <EntryComposer
          mode={composerState.mode}
          targetPageLabel={composerState.mode === 'create' ? composerState.targetPageLabel : undefined}
          availableSlots={composerState.mode === 'create' ? composerState.availableSlots : PAGE_CAPACITY}
          initialEntry={composerState.mode === 'edit' ? composerState.entry : undefined}
          initialFiles={composerState.mode === 'create' ? composerState.initialFiles : null}
          onSave={handleSaveEntries}
          onClose={() => setComposerState(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete this moment?"
          message="This entry and any attached picture will be removed from its page permanently. Other pages will stay exactly as they are."
          confirmLabel="Delete moment"
          danger
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          entry={lightbox.entry}
          onEdit={(entry) => setComposerState({ mode: 'edit', entry })}
          onDelete={(entry) => setDeleteTarget(entry)}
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
