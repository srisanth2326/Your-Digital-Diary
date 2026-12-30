export type PresetCoverId = 'black' | 'navy' | 'green' | 'red' | 'tan';
export type CoverChoice = PresetCoverId | 'custom';

export interface CoverTheme {
  id: CoverChoice;
  label: string;
  hex: string;
  base: string;
  baseDark: string;
  spine: string;
  highlight: string;
  band: string;
  bandEdge: string;
  ribbon: string;
  ribbonShadow: string;
  foil: string;
  foilMuted: string;
  borderLine: string;
  isLight: boolean;
}

export interface DiarySettings {
  id: 'diary';
  title: string;
  coverColor: CoverChoice;
  customHex?: string;
  sortOrder: 'newest' | 'oldest';
  createdAt: string;
  updatedAt: string;
}

export interface DiaryPage {
  id: string;
  order: number;
  createdAt: string;
}

export interface DiaryEntry {
  id: string;
  date: string; // YYYY-MM-DD
  note: string; // <= 280 chars
  pageId?: string;
  slotOrder?: number;
  imageBlob?: Blob;
  imageMime?: string;
  imageWidth?: number;
  imageHeight?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BackupEntry {
  id: string;
  date: string;
  note: string;
  pageId?: string;
  slotOrder?: number;
  imageDataUrl?: string;
  imageMime?: string;
  imageWidth?: number;
  imageHeight?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BackupPayload {
  app: 'Your Digital Diary';
  version: 1 | 2;
  exportedAt: string;
  settings: {
    title: string;
    coverColor: CoverChoice;
    customHex?: string;
    sortOrder?: 'newest' | 'oldest';
  };
  pages?: DiaryPage[];
  entries: BackupEntry[];
}
