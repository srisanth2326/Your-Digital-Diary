import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BackupEntry, BackupPayload, CoverChoice, DiaryEntry, DiarySettings } from './types';
import { blobToDataUrl, dataUrlToBlob } from './imageUtils';
import { isValidHex, normalizeHex, PRESET_COVER_IDS } from './colors';

const DB_NAME = 'your-digital-diary-db';
const DB_VERSION = 1;

interface DiaryDB extends DBSchema {
  settings: {
    key: 'diary';
    value: DiarySettings;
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

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

export async function saveEntry(entry: DiaryEntry): Promise<void> {
  const db = await getDb();
  await db.put('entries', entry);
}

export async function deleteEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('entries', id);
}

export async function exportBackup(settings: DiarySettings, entries: DiaryEntry[]): Promise<BackupPayload> {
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
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      title: settings.title,
      coverColor: settings.coverColor,
      customHex: settings.customHex,
      sortOrder: settings.sortOrder,
    },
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
  if (obj.app !== 'Your Digital Diary' || obj.version !== 1) {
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
    const nowIso = new Date().toISOString();

    return {
      id,
      date,
      note,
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
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    settings: {
      title,
      coverColor,
      customHex,
      sortOrder,
    },
    entries,
  };
}

export async function importBackup(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
  currentSettings: DiarySettings
): Promise<{ settings: DiarySettings; entries: DiaryEntry[]; addedCount: number }> {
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
        imageBlob,
        imageMime: item.imageMime ?? imageBlob?.type,
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    })
  );

  const tx = db.transaction(['entries', 'settings'], 'readwrite');
  const entryStore = tx.objectStore('entries');
  const settingsStore = tx.objectStore('settings');

  let nextSettings: DiarySettings = currentSettings;
  let addedCount = 0;

  if (mode === 'replace') {
    await entryStore.clear();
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
    const existingKeys = new Set(await entryStore.getAllKeys());
    for (const entry of decodedEntries) {
      if (!existingKeys.has(entry.id)) {
        await entryStore.put(entry);
        addedCount++;
      }
    }
  }

  await tx.done;
  const allEntries = await db.getAll('entries');
  return {
    settings: nextSettings,
    entries: allEntries,
    addedCount,
  };
}
