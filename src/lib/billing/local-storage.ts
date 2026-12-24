'use client';

/**
 * Local Bill Folder Storage (Zero Cloud Bill Image Storage Architecture)
 *
 * Uses the File System Access API on supported secure-origin browsers (Chrome / Edge desktop).
 * Persists the user-selected directory handle inside IndexedDB.
 * Works seamlessly with locally mounted Google Drive for desktop folders.
 *
 * HONESTY RULES:
 * - Never claims arbitrary filesystem access on unsupported browsers (Firefox / Safari / mobile).
 * - Never claims Google Drive cloud sync succeeded — only confirms LOCAL saving.
 * - Never recreates or alters financial transactions on save failure/retry.
 */

import Dexie, { type EntityTable } from 'dexie';

export type LocalRecordCategory =
  | 'Onion Bills'
  | 'Function Bills'
  | 'Payment Receipts'
  | 'Database Backups';

interface DirectoryHandleRecord {
  id: string; // 'primary'
  handle: FileSystemDirectoryHandle;
  folderName: string;
  updatedAt: string;
}

interface StoragePrefsRecord {
  id: string; // 'prefs'
  autoSaveEnabled: boolean;
}

class TradeFlowLocalStorageDB extends Dexie {
  handles!: EntityTable<DirectoryHandleRecord, 'id'>;
  prefs!: EntityTable<StoragePrefsRecord, 'id'>;

  constructor() {
    super('TradeFlowLocalStorageDB');
    this.version(1).stores({
      handles: 'id',
      prefs: 'id',
    });
  }
}

const storageDb = typeof window !== 'undefined' ? new TradeFlowLocalStorageDB() : null;

const MONTH_NAMES = [
  '01-January',
  '02-February',
  '03-March',
  '04-April',
  '05-May',
  '06-June',
  '07-July',
  '08-August',
  '09-September',
  '10-October',
  '11-November',
  '12-December',
];

export type FolderPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unconfigured';

export interface BillFolderStatus {
  supported: boolean;
  configured: boolean;
  folderName: string | null;
  permission: FolderPermissionState;
  autoSaveEnabled: boolean;
}

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function getAutoSaveEnabled(): Promise<boolean> {
  if (!storageDb) return false;
  const pref = await storageDb.prefs.get('prefs');
  return pref?.autoSaveEnabled ?? false;
}

export async function setAutoSaveEnabled(enabled: boolean): Promise<void> {
  if (!storageDb) return;
  await storageDb.prefs.put({ id: 'prefs', autoSaveEnabled: enabled });
}

async function queryHandlePermission(
  handle: FileSystemDirectoryHandle
): Promise<FolderPermissionState> {
  const withPerm = handle as FileSystemDirectoryHandle & {
    queryPermission?: (opts: { mode: 'readwrite' }) => Promise<PermissionState>;
  };
  if (typeof withPerm.queryPermission !== 'function') return 'granted';
  try {
    const state = await withPerm.queryPermission({ mode: 'readwrite' });
    return state;
  } catch {
    return 'denied';
  }
}

async function requestHandlePermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const withPerm = handle as FileSystemDirectoryHandle & {
    requestPermission?: (opts: { mode: 'readwrite' }) => Promise<PermissionState>;
  };
  if (typeof withPerm.requestPermission !== 'function') return true;
  try {
    const state = await withPerm.requestPermission({ mode: 'readwrite' });
    return state === 'granted';
  } catch {
    return false;
  }
}

export async function getSavedBillFolderStatus(): Promise<BillFolderStatus> {
  const supported = isFileSystemAccessSupported();
  const autoSaveEnabled = await getAutoSaveEnabled();
  if (!supported || !storageDb) {
    return {
      supported: false,
      configured: false,
      folderName: null,
      permission: 'unsupported',
      autoSaveEnabled,
    };
  }

  const rec = await storageDb.handles.get('primary');
  if (!rec) {
    return {
      supported: true,
      configured: false,
      folderName: null,
      permission: 'unconfigured',
      autoSaveEnabled,
    };
  }

  const permission = await queryHandlePermission(rec.handle);
  return {
    supported: true,
    configured: true,
    folderName: rec.folderName,
    permission,
    autoSaveEnabled,
  };
}

export async function pickBillFolder(): Promise<{ ok: boolean; folderName?: string; error?: string }> {
  if (!isFileSystemAccessSupported() || !storageDb) {
    return {
      ok: false,
      error: 'This browser does not support direct folder access. Use Chrome or Edge on desktop, or use standard Download.',
    };
  }

  try {
    const picker = (window as unknown as {
      showDirectoryPicker: (opts?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    const handle = await picker({ mode: 'readwrite' });
    const folderName = handle.name || 'Selected Folder';

    await storageDb.handles.put({
      id: 'primary',
      handle,
      folderName,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true, folderName };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'Folder selection cancelled.' };
    }
    return { ok: false, error: 'Could not open folder picker. Please try again.' };
  }
}

export async function clearSavedBillFolder(): Promise<void> {
  if (!storageDb) return;
  await storageDb.handles.delete('primary');
}

export async function testBillFolderAccess(): Promise<{ ok: boolean; message: string }> {
  if (!isFileSystemAccessSupported() || !storageDb) {
    return { ok: false, message: 'Direct folder access is not supported in this browser.' };
  }
  const rec = await storageDb.handles.get('primary');
  if (!rec) {
    return { ok: false, message: 'No bill folder selected yet.' };
  }
  let state = await queryHandlePermission(rec.handle);
  if (state !== 'granted') {
    const granted = await requestHandlePermission(rec.handle);
    state = granted ? 'granted' : 'denied';
  }
  if (state !== 'granted') {
    return { ok: false, message: 'Folder write permission was denied. Click "Change Folder" to re-authorize.' };
  }

  try {
    const root = await rec.handle.getDirectoryHandle('TradeFlow Records', { create: true });
    // Ensure standard folder structure exists
    const now = new Date();
    const yearDir = await root.getDirectoryHandle(String(now.getFullYear()), { create: true });
    const monthDir = await yearDir.getDirectoryHandle(MONTH_NAMES[now.getMonth()], { create: true });
    await Promise.all([
      monthDir.getDirectoryHandle('Onion Bills', { create: true }),
      monthDir.getDirectoryHandle('Function Bills', { create: true }),
      monthDir.getDirectoryHandle('Payment Receipts', { create: true }),
      monthDir.getDirectoryHandle('Database Backups', { create: true }),
    ]);
    return {
      ok: true,
      message: `Folder "${rec.folderName}/TradeFlow Records" is ready for local saving.`,
    };
  } catch {
    return { ok: false, message: 'Could not create folders inside the selected directory. Check folder permissions.' };
  }
}

export interface SaveLocalResult {
  ok: boolean;
  savedPath?: string;
  skippedReason?: 'unsupported' | 'unconfigured' | 'permission_denied' | 'write_failed';
  error?: string;
}

/**
 * Pure helper computing organized relative path segments for tests & transparency.
 */
export function buildLocalRecordPathSegments(
  category: LocalRecordCategory,
  isoDate: string = new Date().toISOString()
): string[] {
  const date = new Date(isoDate);
  const year = String(Number.isNaN(date.getTime()) ? new Date().getFullYear() : date.getFullYear());
  const monthIdx = Number.isNaN(date.getTime()) ? new Date().getMonth() : date.getMonth();
  return ['TradeFlow Records', year, MONTH_NAMES[monthIdx], category];
}

export async function saveBlobToLocalFolder(params: {
  blob: Blob;
  filename: string;
  category: LocalRecordCategory;
  isoDate?: string;
  requestPermissionIfNeeded?: boolean;
}): Promise<SaveLocalResult> {
  if (!isFileSystemAccessSupported() || !storageDb) {
    return {
      ok: false,
      skippedReason: 'unsupported',
      error: 'Browser does not support direct local folder saving. Use standard Download.',
    };
  }

  const rec = await storageDb.handles.get('primary');
  if (!rec) {
    return {
      ok: false,
      skippedReason: 'unconfigured',
      error: 'No local Bill Folder configured in Settings.',
    };
  }

  let perm = await queryHandlePermission(rec.handle);
  if (perm !== 'granted' && params.requestPermissionIfNeeded) {
    const granted = await requestHandlePermission(rec.handle);
    perm = granted ? 'granted' : 'denied';
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      skippedReason: 'permission_denied',
      error: 'Folder permission needs renewal in Settings → Bill Storage.',
    };
  }

  try {
    const segments = buildLocalRecordPathSegments(params.category, params.isoDate);
    let currentDir = rec.handle;
    for (const seg of segments) {
      currentDir = await currentDir.getDirectoryHandle(seg, { create: true });
    }

    // Prevent accidental overwrite of immutable bill identifiers
    let targetName = params.filename;
    const dotIdx = params.filename.lastIndexOf('.');
    const base = dotIdx > 0 ? params.filename.slice(0, dotIdx) : params.filename;
    const ext = dotIdx > 0 ? params.filename.slice(dotIdx) : '';

    let attempt = 0;
    while (attempt < 50) {
      try {
        await currentDir.getFileHandle(targetName, { create: false });
        attempt += 1;
        targetName = `${base}-v${attempt + 1}${ext}`;
      } catch {
        break; // File does not exist yet — safe to create
      }
    }

    const fileHandle = await currentDir.getFileHandle(targetName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(params.blob);
    await writable.close();

    return {
      ok: true,
      savedPath: `${rec.folderName}/${segments.join('/')}/${targetName}`,
    };
  } catch {
    return {
      ok: false,
      skippedReason: 'write_failed',
      error: 'Failed to write file to the local folder. Use standard Download as fallback.',
    };
  }
}
