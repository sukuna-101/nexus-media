import { AutoImportRulesConfig, MediaCategory, MediaFolder, MediaItem } from '../types/media';
import { getFileExtension } from '../utils/classifier';

export function shouldSkipAutoImportByRules(
  fileName: string,
  category: MediaCategory,
  allowedCategories: MediaCategory[],
  rules: AutoImportRulesConfig
): { skip: boolean; reason?: string } {
  const ext = getFileExtension(fileName).toLowerCase();
  const normalizedIgnored = new Set(
    (rules.ignoredExtensions ?? []).map((e) => e.replace(/^\./, '').trim().toLowerCase()).filter(Boolean)
  );
  if (ext && normalizedIgnored.has(ext)) {
    return { skip: true, reason: `Extensão .${ext} ignorada pelas regras de importação automática.` };
  }
  if (!allowedCategories.includes(category)) {
    return { skip: true, reason: `Categoria "${category}" desativada para importação automática.` };
  }
  return { skip: false };
}

export function isItemHiddenByFolderOrFlag(item: MediaItem, hiddenFolders: string[]): boolean {
  if (item.hidden) return true;
  if (!hiddenFolders.length) return false;
  const folderSet = new Set(hiddenFolders);
  if (item.folderId && folderSet.has(item.folderId)) return true;
  if (item.relativePath) {
    const dir = item.relativePath.includes('/')
      ? item.relativePath.slice(0, item.relativePath.lastIndexOf('/'))
      : '';
    if (dir && folderSet.has(dir)) return true;
  }
  return false;
}

export interface DirectoryGroupSummary {
  key: string;
  name: string;
  folderId?: string;
  trackCount: number;
  totalBytes: number;
  hidden: boolean;
  items: MediaItem[];
}

export function groupMusicByDirectory(
  musicItems: MediaItem[],
  folders: MediaFolder[],
  hiddenFolders: string[],
  includeHidden = false
): DirectoryGroupSummary[] {
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const hiddenSet = new Set(hiddenFolders);
  const groups = new Map<string, DirectoryGroupSummary>();

  for (const item of musicItems) {
    if (!includeHidden && item.hidden) continue;

    let key = 'root';
    let name = 'Biblioteca Principal';
    let folderId = item.folderId;

    if (item.folderId && folderById.has(item.folderId)) {
      const f = folderById.get(item.folderId)!;
      key = `folder:${f.id}`;
      name = f.name;
    } else if (item.relativePath && item.relativePath.includes('/')) {
      const dirPath = item.relativePath.slice(0, item.relativePath.lastIndexOf('/'));
      key = `path:${dirPath}`;
      name = dirPath.split('/').pop() || dirPath;
      folderId = undefined;
    }

    const isHidden = hiddenSet.has(key) || (folderId ? hiddenSet.has(folderId) : false);
    if (!includeHidden && isHidden) continue;

    const existing = groups.get(key) ?? {
      key,
      name,
      folderId,
      trackCount: 0,
      totalBytes: 0,
      hidden: isHidden,
      items: [],
    };
    existing.trackCount += 1;
    existing.totalBytes += item.sizeBytes;
    existing.items.push(item);
    groups.set(key, existing);
  }

  return Array.from(groups.values()).sort((a, b) => b.trackCount - a.trackCount);
}
