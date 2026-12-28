export interface RecentFile {
  path: string;
  name: string;
  openedAt: number;
}

const STORAGE_KEY = "sujian-recent-files";
export const RECENT_LIMIT = 8;

/** 把新条目放到最前、按路径去重并截断到上限。 */
export function pushRecent(list: RecentFile[], entry: RecentFile, limit = RECENT_LIMIT): RecentFile[] {
  return [entry, ...list.filter((item) => item.path !== entry.path)].slice(0, limit);
}

export function loadRecentFiles(): RecentFile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentFile =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as RecentFile).path === "string" &&
        typeof (item as RecentFile).name === "string",
    );
  } catch {
    return [];
  }
}

export function saveRecentFiles(list: RecentFile[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 忽略存储不可用
  }
}

export function addRecentFile(path: string, name?: string): RecentFile[] {
  const entry: RecentFile = {
    path,
    name: name || path.split(/[\\/]/).pop() || path,
    openedAt: Date.now(),
  };
  const next = pushRecent(loadRecentFiles(), entry);
  saveRecentFiles(next);
  return next;
}

export function clearRecentFiles(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略存储不可用
  }
}
