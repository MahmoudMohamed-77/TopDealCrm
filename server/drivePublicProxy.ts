export const DEFAULT_PUBLIC_DRIVE_FOLDER_ID = '1iqpKJEJ-JcyJWaYGTHTUKHfoV_zJNwx4';

export interface PublicDriveMediaItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  thumbnailUrl: string;
  fullImageUrl: string;
  previewUrl: string;
  webViewLink: string;
}

export interface PublicDriveUnitEntry {
  folderId: string;
  code: string;
  folderName: string;
  categoryPath: string;
  topCategory: string;
  subCategory: string;
  webViewLink: string;
}

export interface PublicDriveCatalogResponse {
  rootFolderId: string;
  rootFolderName: string;
  fetchedAt: string;
  categoriesSummary: Array<{ path: string; count: number }>;
  totalUnits: number;
  units: PublicDriveUnitEntry[];
}

export interface PublicDriveFolderMediaResponse {
  folderId: string;
  photos: PublicDriveMediaItem[];
  videos: PublicDriveMediaItem[];
  media: PublicDriveMediaItem[];
  partial?: boolean;
  fetchedAt: string;
}

interface RawEmbedItem {
  type: 'folder' | 'file';
  id: string;
  name: string;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|jfif|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|avi|mkv|3gp|wmv|flv|mpeg|mpg)$/i;
// Top Deal real unit code patterns: FA100352, A100001, KF300165, VF100002, DFA600101, FH1001052, CO100351, P10001, G10001, 100102
const UNIT_CODE_FOLDER_RE = /^[A-Za-z]{0,4}[-_\s]?\d{3,8}(?:[-_\s]?[A-Za-z0-9]{0,3})?$/;
const KNOWN_CATEGORY_KEYWORDS = [
  'احياء',
  'أحياء',
  'مناطق',
  'كمبوند',
  'دوبلكس',
  'فيلا',
  'فيلل',
  'عمارات',
  'اراضي',
  'أراضي',
  'الاراضي',
  'إسكان',
  'اسكان',
  'تجاري',
  'متشطب',
  'متشطيب',
  'معشطب',
  'نصف',
  'نص تشطيب',
  'امامي',
  'أمامي',
  'خلفي',
  'ريسيل',
  'مميز',
];

const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;
const MEDIA_CACHE_TTL_MS = 20 * 60 * 1000;

const catalogCache = new Map<string, { expiresAt: number; data: PublicDriveCatalogResponse }>();
const catalogInFlight = new Map<string, Promise<PublicDriveCatalogResponse>>();
const mediaCache = new Map<string, { expiresAt: number; data: PublicDriveFolderMediaResponse }>();
const fastMediaCache = new Map<string, { expiresAt: number; data: PublicDriveFolderMediaResponse }>();
const mediaInFlight = new Map<string, Promise<PublicDriveFolderMediaResponse>>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
}

export function sanitizeDriveFolderId(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const folderMatch = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const idMatch = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idMatch) return idMatch[1];
  if (/^[a-zA-Z0-9_-]{10,80}$/.test(s)) return s;
  return null;
}

async function fetchEmbeddedFolderHtml(
  folderId: string,
  retries = 2,
  timeoutMs = 14000
): Promise<string> {
  const url = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
        },
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`Google Drive returned HTTP ${res.status}`);
      }
      return await res.text();
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch Google Drive folder');
}

function parseEmbeddedFolderPage(html: string): { title: string; items: RawEmbedItem[] } {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : 'Google Drive';
  const title = rawTitle
    .replace(/[\u200E\u200F\u202A-\u202E]/g, '')
    .replace(/\s*[–—-]\s*Google Drive\s*$/i, '')
    .trim();

  const items: RawEmbedItem[] = [];
  const seen = new Set<string>();
  const entryRegex =
    /href="https:\/\/drive\.google\.com\/(drive\/folders|file\/d)\/([^"/\s?]+)(?:\/[^"]*)?"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;

  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(html)) !== null) {
    const kind = match[1] === 'drive/folders' ? 'folder' : 'file';
    const id = match[2];
    const name = decodeHtmlEntities(match[3]).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ type: kind, id, name });
  }

  return { title, items };
}

function isLikelyCategoryFolder(name: string): boolean {
  const compact = name.replace(/\s+/g, '');
  if (UNIT_CODE_FOLDER_RE.test(compact)) return false;
  const lower = name.toLowerCase();
  return KNOWN_CATEGORY_KEYWORDS.some((kw) => lower.includes(kw));
}

function isLikelyUnitFolder(name: string): boolean {
  const compact = name.replace(/\s+/g, '');
  if (UNIT_CODE_FOLDER_RE.test(compact)) return true;
  // Match unit code embedded inside folder name (e.g. "FA100352 - الحي الاول" or "كود KF300165")
  if (/\b[A-Za-z]{1,4}\d{4,8}\b/.test(name)) return true;
  return false;
}

function extractDisplayCode(folderName: string): string {
  const m = folderName.match(/\b([A-Za-z]{0,4}\d{4,8})\b/);
  if (m) return m[1].toUpperCase();
  const compact = folderName.replace(/\s+/g, '');
  if (UNIT_CODE_FOLDER_RE.test(compact)) return compact.toUpperCase();
  return folderName.trim();
}

function classifyMediaKind(fileName: string): 'image' | 'video' | null {
  if (VIDEO_EXT_RE.test(fileName)) return 'video';
  if (IMAGE_EXT_RE.test(fileName)) return 'image';
  const lower = fileName.toLowerCase();
  if (lower.startsWith('vid') || lower.includes('video') || lower.includes('فيديو')) return 'video';
  if (lower.startsWith('img') || lower.includes('image') || lower.includes('photo')) return 'image';
  return null;
}

function isFacadeFolderName(name: string): boolean {
  const norm = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/\s+/g, ' ');
  return (
    norm.includes('واجهه') ||
    norm.includes('واجهات') ||
    norm.includes('وجهه') ||
    norm.includes('وجهات') ||
    norm.includes('facade') ||
    norm.includes('exterior')
  );
}

function toMediaItem(file: RawEmbedItem, kind: 'image' | 'video'): PublicDriveMediaItem {
  return {
    id: file.id,
    name: file.name,
    kind,
    // w480 thumbnails are ~4-6x smaller & load dramatically faster on catalog cards; modal uses fullImageUrl
    thumbnailUrl: `https://drive.google.com/thumbnail?id=${encodeURIComponent(file.id)}&sz=w480`,
    fullImageUrl: `https://drive.google.com/thumbnail?id=${encodeURIComponent(file.id)}&sz=w1400`,
    previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(file.id)}/preview`,
    webViewLink: `https://drive.google.com/file/d/${encodeURIComponent(file.id)}/view`,
  };
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

export async function crawlPublicDriveCatalog(
  rootFolderId: string,
  forceRefresh = false
): Promise<PublicDriveCatalogResponse> {
  const cached = catalogCache.get(rootFolderId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!forceRefresh) {
    const existing = catalogInFlight.get(rootFolderId);
    if (existing) return existing;
  }

  const task = (async (): Promise<PublicDriveCatalogResponse> => {
    const rootHtml = await fetchEmbeddedFolderHtml(rootFolderId);
    const rootParsed = parseEmbeddedFolderPage(rootHtml);
    const rootName = rootParsed.title || 'ريسيل';

    const unitsById = new Map<string, PublicDriveUnitEntry>();
    const categoryCounts = new Map<string, number>();

    const registerUnit = (folder: RawEmbedItem, pathParts: string[]) => {
      if (unitsById.has(folder.id)) return;
      const categoryPath = pathParts.join(' / ');
      const topCategory = pathParts[1] || pathParts[0] || rootName;
      const subCategory = pathParts[pathParts.length - 1] || topCategory;
      unitsById.set(folder.id, {
        folderId: folder.id,
        code: extractDisplayCode(folder.name),
        folderName: folder.name,
        categoryPath,
        topCategory,
        subCategory,
        webViewLink: `https://drive.google.com/drive/folders/${folder.id}`,
      });
      categoryCounts.set(categoryPath, (categoryCounts.get(categoryPath) || 0) + 1);
    };

    const walkLevel = async (
      items: RawEmbedItem[],
      pathParts: string[],
      depth: number
    ): Promise<void> => {
      const folders = items.filter((it) => it.type === 'folder');
      const unitFolders: RawEmbedItem[] = [];
      const categoryFolders: RawEmbedItem[] = [];

      for (const f of folders) {
        if (isFacadeFolderName(f.name) || /^sours?e?$/i.test(f.name.trim())) {
          continue;
        }
        if (isLikelyUnitFolder(f.name)) {
          unitFolders.push(f);
        } else if (depth < 4 && (isLikelyCategoryFolder(f.name) || depth <= 2)) {
          categoryFolders.push(f);
        } else {
          // Non-standard unit folder name inside a deep leaf category (e.g., Arabic unit title)
          unitFolders.push(f);
        }
      }

      for (const uf of unitFolders) {
        registerUnit(uf, pathParts);
      }

      if (categoryFolders.length === 0 || depth >= 4) return;

      await runPool(categoryFolders, 4, async (catFolder) => {
        try {
          const html = await fetchEmbeddedFolderHtml(catFolder.id);
          const parsed = parseEmbeddedFolderPage(html);
          const childFolders = parsed.items.filter((x) => x.type === 'folder');
          const childMedia = parsed.items.filter(
            (x) => x.type === 'file' && classifyMediaKind(x.name) !== null
          );

          // If this folder itself directly contains media files and no category subfolders, treat IT as a unit folder!
          if (childMedia.length > 0 && childFolders.length === 0) {
            registerUnit(catFolder, pathParts);
            // Also warm mediaCache right away since we already have its exact files!
            const photos = childMedia
              .filter((f) => classifyMediaKind(f.name) === 'image')
              .map((f) => toMediaItem(f, 'image'));
            const videos = childMedia
              .filter((f) => classifyMediaKind(f.name) === 'video')
              .map((f) => toMediaItem(f, 'video'));
            mediaCache.set(catFolder.id, {
              expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
              data: {
                folderId: catFolder.id,
                photos,
                videos,
                media: [...photos, ...videos],
                fetchedAt: new Date().toISOString(),
              },
            });
            return;
          }

          await walkLevel(parsed.items, [...pathParts, catFolder.name], depth + 1);
        } catch {
          // Skip transient individual folder errors so the rest of the catalog still succeeds
        }
      });
    };

    await walkLevel(rootParsed.items, [rootName], 1);

    const units = Array.from(unitsById.values());
    const categoriesSummary = Array.from(categoryCounts.entries())
      .map(([path, count]) => ({ path, count }))
      .sort((a, b) => b.count - a.count);

    const response: PublicDriveCatalogResponse = {
      rootFolderId,
      rootFolderName: rootName,
      fetchedAt: new Date().toISOString(),
      categoriesSummary,
      totalUnits: units.length,
      units,
    };

    if (units.length > 0) {
      catalogCache.set(rootFolderId, {
        expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
        data: response,
      });
    }

    return response;
  })();

  catalogInFlight.set(rootFolderId, task);
  try {
    return await task;
  } finally {
    catalogInFlight.delete(rootFolderId);
  }
}

export async function fetchPublicDriveFolderMedia(
  folderId: string,
  fast = false
): Promise<PublicDriveFolderMediaResponse> {
  const fullCached = mediaCache.get(folderId);
  if (fullCached && fullCached.expiresAt > Date.now()) {
    return fullCached.data;
  }

  if (fast) {
    const fastCached = fastMediaCache.get(folderId);
    if (fastCached && fastCached.expiresAt > Date.now()) {
      return fastCached.data;
    }
  }

  const inFlightKey = `${fast ? 'fast' : 'full'}:${folderId}`;
  const existing = mediaInFlight.get(inFlightKey);
  if (existing) return existing;

  const task = (async (): Promise<PublicDriveFolderMediaResponse> => {
    const html = await fetchEmbeddedFolderHtml(folderId, fast ? 1 : 2, fast ? 7500 : 12000);
    const parsed = parseEmbeddedFolderPage(html);

    const photos: PublicDriveMediaItem[] = [];
    const videos: PublicDriveMediaItem[] = [];
    const seenIds = new Set<string>();

    const collectFiles = (items: RawEmbedItem[]) => {
      for (const item of items) {
        if (item.type !== 'file' || seenIds.has(item.id)) continue;
        const kind = classifyMediaKind(item.name);
        if (!kind) continue;
        seenIds.add(item.id);
        const mediaItem = toMediaItem(item, kind);
        if (kind === 'image') photos.push(mediaItem);
        else videos.push(mediaItem);
      }
    };

    collectFiles(parsed.items);

    const subFolders = parsed.items.filter((i) => i.type === 'folder').slice(0, 3);
    // Fast card-grid mode: if root already has photos/videos, skip extra subfolder roundtrips until modal opens
    const skipSubfolders = fast && subFolders.length > 0 && (photos.length > 0 || videos.length > 0);

    if (!skipSubfolders && subFolders.length > 0) {
      await runPool(subFolders, 3, async (sub) => {
        try {
          const subHtml = await fetchEmbeddedFolderHtml(sub.id, fast ? 0 : 1, fast ? 6000 : 10000);
          const subParsed = parseEmbeddedFolderPage(subHtml);
          collectFiles(subParsed.items);
        } catch {
          // Ignore inaccessible subfolder
        }
      });
    }

    const result: PublicDriveFolderMediaResponse = {
      folderId,
      photos,
      videos,
      media: [...photos, ...videos],
      partial: skipSubfolders,
      fetchedAt: new Date().toISOString(),
    };

    if (skipSubfolders) {
      fastMediaCache.set(folderId, {
        expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
        data: result,
      });
    } else {
      mediaCache.set(folderId, {
        expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
        data: result,
      });
      fastMediaCache.delete(folderId);
    }
    return result;
  })();

  mediaInFlight.set(inFlightKey, task);
  try {
    return await task;
  } finally {
    mediaInFlight.delete(inFlightKey);
  }
}

export async function fetchPublicDriveMediaBatch(
  folderIds: string[],
  fast = false
): Promise<Record<string, PublicDriveFolderMediaResponse>> {
  const uniqueIds = Array.from(
    new Set(folderIds.map((id) => sanitizeDriveFolderId(id)).filter((x): x is string => Boolean(x)))
  ).slice(0, 24);

  const out: Record<string, PublicDriveFolderMediaResponse> = {};
  await runPool(uniqueIds, 10, async (fid) => {
    try {
      out[fid] = await fetchPublicDriveFolderMedia(fid, fast);
    } catch {
      out[fid] = {
        folderId: fid,
        photos: [],
        videos: [],
        media: [],
        partial: false,
        fetchedAt: new Date().toISOString(),
      };
    }
  });
  return out;
}
