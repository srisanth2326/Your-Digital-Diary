import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  BackupEntry,
  BackupPayload,
  CoverChoice,
  DiaryEntry,
  DiaryPage,
  DiarySettings,
} from './types';
import { blobToDataUrl, dataUrlToBlob } from './imageUtils';
import { isValidHex, normalizeHex, PRESET_COVER_IDS } from './colors';

export const PAGE_CAPACITY = 4;

const DB_NAME = 'your-digital-diary-db';
const DB_VERSION = 2;

interface DiaryDB extends DBSchema {
  settings: {
    key: 'diary';
    value: DiarySettings;
  };
  pages: {
    key: string;
    value: DiaryPage;
    indexes: {
      'by-order': number;
    };
  };
  entries: {
    key: string;
    value: DiaryEntry;
    indexes: {
      'by-date': string;
      'by-created': string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<DiaryDB>> | null = null;

function getDb(): Promise<IDBPDatabase<DiaryDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DiaryDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('pages')) {
          const pageStore = db.createObjectStore('pages', { keyPath: 'id' });
          pageStore.createIndex('by-order', 'order');
        }
        if (!db.objectStoreNames.contains('entries')) {
          const store = db.createObjectStore('entries', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
          store.createIndex('by-created', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getSettings(): Promise<DiarySettings | undefined> {
  const db = await getDb();
  return db.get('settings', 'diary');
}

export async function saveSettings(settings: DiarySettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings);
}

export async function getAllPages(): Promise<DiaryPage[]> {
  const db = await getDb();
  const list = await db.getAll('pages');
  return list.sort((a, b) => a.order - b.order);
}

export async function savePage(page: DiaryPage): Promise<void> {
  const db = await getDb();
  await db.put('pages', page);
}

export async function savePages(pages: DiaryPage[]): Promise<void> {
  if (pages.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('pages', 'readwrite');
  for (const page of pages) {
    await tx.store.put(page);
  }
  await tx.done;
}

export async function deletePage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pages', id);
}

export async function getAllEntries(): Promise<DiaryEntry[]> {
  const db = await getDb();
  return db.getAll('entries');
}

export function sortEntries(entries: DiaryEntry[], order: 'newest' | 'oldest'): DiaryEntry[] {
  return [...entries].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) {
      return order === 'newest' ? -dateCmp : dateCmp;
    }
    const createdCmp = a.createdAt.localeCompare(b.createdAt);
    return order === 'newest' ? -createdCmp : createdCmp;
  });
}

export function sortPageEntries(entries: DiaryEntry[]): DiaryEntry[] {
  return [...entries].sort((a, b) => {
    const orderA = typeof a.slotOrder === 'number' ? a.slotOrder : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.slotOrder === 'number' ? b.slotOrder : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export async function saveEntry(entry: DiaryEntry): Promise<void> {
  const db = await getDb();
  await db.put('entries', entry);
}

export async function saveEntries(entries: DiaryEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('entries', 'readwrite');
  for (const entry of entries) {
    await tx.store.put(entry);
  }
  await tx.done;
}

export async function deleteEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('entries', id);
}

/**
 * Safely assigns legacy entries (saved before explicit pages existed)
 * into permanent pages of up to 4 entries each — ONCE, never auto-reflowing again.
 */
export async function ensureExplicitPages(
  existingPages: DiaryPage[],
  existingEntries: DiaryEntry[],
  sortOrder: 'newest' | 'oldest'
): Promise<{ pages: DiaryPage[]; entries: DiaryEntry[] }> {
  const pages = [...existingPages].sort((a, b) => a.order - b.order);
  const pageIds = new Set(pages.map((p) => p.id));
  const entries = [...existingEntries];

  const orphans = entries.filter((e) => !e.pageId || !pageIds.has(e.pageId));

  // If no pages exist at all and no entries exist, create a single clean starter page
  if (pages.length === 0 && entries.length === 0) {
    const firstPage: DiaryPage = {
      id: generateId('page'),
      order: 0,
      createdAt: new Date().toISOString(),
    };
    await savePage(firstPage);
    return { pages: [firstPage], entries: [] };
  }

  if (orphans.length === 0) {
    return { pages, entries };
  }

  const orderedOrphans = sortEntries(orphans, sortOrder);
  const createdPages: DiaryPage[] = [];
  const updatedEntries: DiaryEntry[] = [];
  let nextOrder = pages.length > 0 ? Math.max(...pages.map((p) => p.order)) + 1 : 0;
  const nowBase = Date.now();

  for (let i = 0; i < orderedOrphans.length; i += PAGE_CAPACITY) {
    const chunk = orderedOrphans.slice(i, i + PAGE_CAPACITY);
    const page: DiaryPage = {
      id: generateId('page'),
      order: nextOrder++,
      createdAt: new Date(nowBase + i).toISOString(),
    };
    createdPages.push(page);
    chunk.forEach((entry, idx) => {
      updatedEntries.push({
        ...entry,
        pageId: page.id,
        slotOrder: idx,
      });
    });
  }

  await savePages(createdPages);
  await saveEntries(updatedEntries);

  const updatedMap = new Map(updatedEntries.map((e) => [e.id, e]));
  return {
    pages: [...pages, ...createdPages].sort((a, b) => a.order - b.order),
    entries: entries.map((e) => updatedMap.get(e.id) ?? e),
  };
}

export async function exportBackup(
  settings: DiarySettings,
  pages: DiaryPage[],
  entries: DiaryEntry[]
): Promise<BackupPayload> {
  const serialized: BackupEntry[] = await Promise.all(
    entries.map(async (entry) => {
      let imageDataUrl: string | undefined;
      if (entry.imageBlob) {
        imageDataUrl = await blobToDataUrl(entry.imageBlob);
      }
      return {
        id: entry.id,
        date: entry.date,
        note: entry.note,
        pageId: entry.pageId,
        slotOrder: entry.slotOrder,
        imageDataUrl,
        imageMime: entry.imageMime ?? entry.imageBlob?.type,
        imageWidth: entry.imageWidth,
        imageHeight: entry.imageHeight,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      };
    })
  );

  return {
    app: 'Your Digital Diary',
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: {
      title: settings.title,
      coverColor: settings.coverColor,
      customHex: settings.customHex,
      sortOrder: settings.sortOrder,
    },
    pages: [...pages].sort((a, b) => a.order - b.order),
    entries: serialized,
  };
}

function isCoverChoice(value: unknown): value is CoverChoice {
  return (
    value === 'custom' ||
    (typeof value === 'string' && PRESET_COVER_IDS.includes(value as typeof PRESET_COVER_IDS[number]))
  );
}

export function validateBackup(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('This file is not a valid diary backup.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'Your Digital Diary' || (obj.version !== 1 && obj.version !== 2)) {
    throw new Error('This backup format is not recognized.');
  }
  if (!obj.settings || typeof obj.settings !== 'object') {
    throw new Error('Backup is missing diary cover settings.');
  }
  if (!Array.isArray(obj.entries)) {
    throw new Error('Backup is missing its entries list.');
  }

  const s = obj.settings as Record<string, unknown>;
  const title = typeof s.title === 'string' && s.title.trim() ? s.title.trim().slice(0, 60) : 'Your Digital Diary';
  const coverColor: CoverChoice = isCoverChoice(s.coverColor) ? s.coverColor : 'red';
  const customHex =
    typeof s.customHex === 'string' && isValidHex(s.customHex)
      ? normalizeHex(s.customHex)
      : undefined;
  const sortOrder = s.sortOrder === 'oldest' ? 'oldest' : 'newest';

  const nowIso = new Date().toISOString();
  const pages: DiaryPage[] | undefined = Array.isArray(obj.pages)
    ? obj.pages
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p, idx) => ({
          id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : generateId('page'),
          order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : idx,
          createdAt: typeof p.createdAt === 'string' ? p.createdAt : nowIso,
        }))
        .sort((a, b) => a.order - b.order)
    : undefined;

  const entries: BackupEntry[] = obj.entries.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Entry #${idx + 1} is unreadable.`);
    }
    const e = item as Record<string, unknown>;
    const id = typeof e.id === 'string' && e.id.trim() ? e.id.trim() : generateId();
    const date =
      typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
        ? e.date
        : todayIsoDate();
    const note = typeof e.note === 'string' ? e.note.slice(0, 280) : '';
    const imageDataUrl =
      typeof e.imageDataUrl === 'string' && e.imageDataUrl.startsWith('data:image/')
        ? e.imageDataUrl
        : undefined;

    return {
      id,
      date,
      note,
      pageId: typeof e.pageId === 'string' && e.pageId.trim() ? e.pageId.trim() : undefined,
      slotOrder: typeof e.slotOrder === 'number' && Number.isFinite(e.slotOrder) ? e.slotOrder : undefined,
      imageDataUrl,
      imageMime: typeof e.imageMime === 'string' ? e.imageMime : undefined,
      imageWidth: typeof e.imageWidth === 'number' ? e.imageWidth : undefined,
      imageHeight: typeof e.imageHeight === 'number' ? e.imageHeight : undefined,
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : nowIso,
      updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : nowIso,
    };
  });

  return {
    app: 'Your Digital Diary',
    version: obj.version,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : nowIso,
    settings: {
      title,
      coverColor,
      customHex,
      sortOrder,
    },
    pages,
    entries,
  };
}

export async function importBackup(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
  currentSettings: DiarySettings
): Promise<{
  settings: DiarySettings;
  pages: DiaryPage[];
  entries: DiaryEntry[];
  addedCount: number;
}> {
  const db = await getDb();
  const nowIso = new Date().toISOString();

  const decodedEntries: DiaryEntry[] = await Promise.all(
    payload.entries.map(async (item) => {
      let imageBlob: Blob | undefined;
      if (item.imageDataUrl) {
        imageBlob = await dataUrlToBlob(item.imageDataUrl);
      }
      return {
        id: item.id,
        date: item.date,
        note: item.note,
        pageId: item.pageId,
        slotOrder: item.slotOrder,
        imageBlob,
        imageMime: item.imageMime ?? imageBlob?.type,
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    })
  );

  const tx = db.transaction(['entries', 'pages', 'settings'], 'readwrite');
  const entryStore = tx.objectStore('entries');
  const pageStore = tx.objectStore('pages');
  const settingsStore = tx.objectStore('settings');

  let nextSettings: DiarySettings = currentSettings;
  let addedCount = 0;

  if (mode === 'replace') {
    await entryStore.clear();
    await pageStore.clear();

    if (payload.pages && payload.pages.length > 0) {
      for (const page of payload.pages) {
        await pageStore.put(page);
      }
    }

    for (const entry of decodedEntries) {
      await entryStore.put(entry);
      addedCount++;
    }

    nextSettings = {
      id: 'diary',
      title: payload.settings.title,
      coverColor: payload.settings.coverColor,
      customHex: payload.settings.customHex,
      sortOrder: payload.settings.sortOrder ?? 'newest',
      createdAt: currentSettings.createdAt,
      updatedAt: nowIso,
    };
    await settingsStore.put(nextSettings);
  } else {
    const existingEntryKeys = new Set(await entryStore.getAllKeys());
    const existingPages = (await pageStore.getAll()).sort((a, b) => a.order - b.order);
    let nextOrder = existingPages.length > 0 ? Math.max(...existingPages.map((p) => p.order)) + 1 : 0;

    // Group newly added entries by their original backup pageId (never touching existing pages!)
    const newEntries = decodedEntries.filter((e) => !existingEntryKeys.has(e.id));
    if (newEntries.length > 0) {
      const grouped = new Map<string, DiaryEntry[]>();
      const noPage: DiaryEntry[] = [];
      for (const entry of newEntries) {
        if (entry.pageId) {
          const arr = grouped.get(entry.pageId) ?? [];
          arr.push(entry);
          grouped.set(entry.pageId, arr);
        } else {
          noPage.push(entry);
        }
      }

      const orderedIncomingPages = payload.pages ?? [];
      const seenPageIds = new Set<string>();
      for (const p of orderedIncomingPages) {
        const list = grouped.get(p.id);
        if (!list || list.length === 0) continue;
        seenPageIds.add(p.id);
        const freshPage: DiaryPage = {
          id: generateId('page'),
          order: nextOrder++,
          createdAt: nowIso,
        };
        await pageStore.put(freshPage);
        const sorted = sortPageEntries(list);
        for (let i = 0; i < sorted.length; i++) {
          await entryStore.put({ ...sorted[i], pageId: freshPage.id, slotOrder: i });
          addedCount++;
        }
      }
      for (const [origId, list] of grouped.entries()) {
        if (seenPageIds.has(origId)) continue;
        const freshPage: DiaryPage = {
          id: generateId('page'),
          order: nextOrder++,
          createdAt: nowIso,
        };
        await pageStore.put(freshPage);
        const sorted = sortPageEntries(list);
        for (let i = 0; i < sorted.length; i++) {
          await entryStore.put({ ...sorted[i], pageId: freshPage.id, slotOrder: i });
          addedCount++;
        }
      }
      for (let i = 0; i < noPage.length; i += PAGE_CAPACITY) {
        const chunk = noPage.slice(i, i + PAGE_CAPACITY);
        const freshPage: DiaryPage = {
          id: generateId('page'),
          order: nextOrder++,
          createdAt: nowIso,
        };
        await pageStore.put(freshPage);
        for (let j = 0; j < chunk.length; j++) {
          await entryStore.put({ ...chunk[j], pageId: freshPage.id, slotOrder: j });
          addedCount++;
        }
      }
    }
  }

  await tx.done;

  const finalPages = await getAllPages();
  const finalEntries = await getAllEntries();
  const ensured = await ensureExplicitPages(finalPages, finalEntries, nextSettings.sortOrder);

  return {
    settings: nextSettings,
    pages: ensured.pages,
    entries: ensured.entries,
    addedCount,
  };
}
