import type { SeedUnitItem } from '../data/topdealDefaults';
import type {
  DriveMediaItem,
  FinishingType,
  LocationCategory,
  OrientationType,
} from '../types';

export const DEFAULT_DRIVE_PHOTOS_FOLDER_URL =
  'https://drive.google.com/drive/folders/1iqpKJEJ-JcyJWaYGTHTUKHfoV_zJNwx4?usp=drive_link';
export const DEFAULT_DRIVE_PHOTOS_FOLDER_ID = '1iqpKJEJ-JcyJWaYGTHTUKHfoV_zJNwx4';

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parents?: string[];
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

export interface DriveUnitFolderEntry {
  codeKey: string;
  displayCode: string;
  folderId: string;
  folderName: string;
  categoryPath: string;
  webViewLink: string;
  photoIds: string[];
  photoUrls: string[];
  videoIds: string[];
  media: DriveMediaItem[];
  coverPhotoUrl?: string;
}

export interface DriveCatalogScanResult {
  rootFolderId: string;
  rootFolderName: string;
  discoveredSpreadsheets: Array<{ id: string; name: string; webViewLink: string }>;
  unitFoldersByCode: Map<string, DriveUnitFolderEntry>;
  unitFoldersById: Map<string, DriveUnitFolderEntry>;
  categoriesSummary: Array<{ path: string; count: number }>;
  totalFoldersScanned: number;
  totalPhotosIndexed: number;
  driveUnits: SeedUnitItem[];
}

export interface FolderMediaPayload {
  folderId: string;
  photos: DriveMediaItem[];
  videos: DriveMediaItem[];
  media: DriveMediaItem[];
  partial?: boolean;
  photoIds: string[];
  videoIds: string[];
  photoUrls: string[];
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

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

// In-memory + sessionStorage TTL cache (30 min) for fast tab switching & instant repeat views
const MEDIA_SESSION_STORAGE_KEY = 'topdeal_drive_media_cache_v2';
const MEDIA_SESSION_TTL_MS = 30 * 60 * 1000;
const MEDIA_SESSION_MAX_ENTRIES = 320;

const folderMediaCache = new Map<string, FolderMediaPayload>();
const blobUrlCache = new Map<string, string>();
const inFlightBlobPromises = new Map<string, Promise<string | null>>();

let sessionCacheHydrated = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function hydrateFolderMediaCacheFromSession() {
  if (sessionCacheHydrated || typeof window === 'undefined') return;
  sessionCacheHydrated = true;
  try {
    const raw = window.sessionStorage.getItem(MEDIA_SESSION_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      entries?: Record<string, FolderMediaPayload>;
    };
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > MEDIA_SESSION_TTL_MS) {
      window.sessionStorage.removeItem(MEDIA_SESSION_STORAGE_KEY);
      return;
    }
    if (parsed.entries && typeof parsed.entries === 'object') {
      for (const [fid, payload] of Object.entries(parsed.entries)) {
        if (
          fid &&
          payload &&
          Array.isArray(payload.photos) &&
          (payload.photos.length > 0 || (Array.isArray(payload.videos) && payload.videos.length > 0))
        ) {
          folderMediaCache.set(fid, payload);
        }
      }
    }
  } catch {
    // Ignore storage quota or malformed JSON
  }
}

function schedulePersistFolderMediaCache() {
  if (typeof window === 'undefined') return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const entries: Record<string, FolderMediaPayload> = {};
      const all = Array.from(folderMediaCache.entries());
      const recent = all.slice(Math.max(0, all.length - MEDIA_SESSION_MAX_ENTRIES));
      for (const [fid, payload] of recent) {
        // Only persist public URL payloads (never transient gdrive:// blob references)
        const hasPrivateRef = payload.photos.some((p) => p.url.startsWith('gdrive://'));
        if (!hasPrivateRef) {
          entries[fid] = payload;
        }
      }
      window.sessionStorage.setItem(
        MEDIA_SESSION_STORAGE_KEY,
        JSON.stringify({ savedAt: Date.now(), entries })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, 500);
}

export function getCachedFolderMedia(folderId: string): FolderMediaPayload | undefined {
  hydrateFolderMediaCacheFromSession();
  return folderMediaCache.get(folderId);
}

function setCachedFolderMedia(folderId: string, payload: FolderMediaPayload) {
  hydrateFolderMediaCacheFromSession();
  if (payload.photos.length === 0 && payload.videos.length === 0) {
    return;
  }
  folderMediaCache.set(folderId, payload);
  schedulePersistFolderMediaCache();
}

export function extractDriveFolderId(urlOrId: string | null | undefined): string | null {
  const raw = String(urlOrId ?? '').trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idMatch) return idMatch[1];
  const fileMatch = raw.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];
  if (/^[a-zA-Z0-9_-]{18,}$/.test(raw)) return raw;
  return null;
}

export function normalizeUnitCodeKey(raw: string): string {
  const ascii = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (ascii) return ascii;
  // Preserve Arabic / non-ASCII folder names instead of returning empty string
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function extractUnitCodeFromFolderName(name: string): string | null {
  const trimmed = name.trim();
  const m = trimmed.match(/\b([A-Za-z]{0,4}\d{4,8})\b/);
  if (m) return m[1].toUpperCase();
  const compact = trimmed.replace(/\s+/g, '');
  if (UNIT_CODE_FOLDER_RE.test(compact)) return compact.toUpperCase();
  return null;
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
  if (/\b[A-Za-z]{1,4}\d{4,8}\b/.test(name)) return true;
  return false;
}

export function isFacadeFolderName(name: string): boolean {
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

export function toDriveImageSrc(file: DriveFileMeta): string {
  return `gdrive://${file.id}`;
}

export function upgradeDriveThumbnail(thumbnailLink?: string, size = 480): string | null {
  if (!thumbnailLink) return null;
  return thumbnailLink.replace(/=s\d+.*$/, `=s${size}`);
}

export function classifyUnitFromDrivePathAndCode(
  categoryPath: string,
  folderName: string,
  code: string
): {
  finishing: FinishingType;
  is_featured: boolean;
  location_category: LocationCategory;
  orientation: OrientationType;
  unit_type: string;
  district: string;
} {
  const combined = `${categoryPath} ${folderName}`.replace(/\s+/g, ' ').toLowerCase();
  const cUpper = code.toUpperCase();

  // Handle Arabic spelling variations in real Drive folder names:
  // "فيلا  متشطيب", "فيلا نصف  متشطب", "احياء - معشطب - امامي", "نصف تشطيب", "متشطب"
  let finishing: FinishingType = 'متشطب';
  if (
    combined.includes('نصف') ||
    combined.includes('نص تشطيب') ||
    combined.includes('half') ||
    combined.includes('طوب')
  ) {
    finishing = 'نصف تشطيب';
  } else if (
    combined.includes('متشطب') ||
    combined.includes('متشطيب') ||
    combined.includes('معشطب') ||
    combined.includes('سوبر') ||
    combined.includes('finished') ||
    cUpper.includes('F')
  ) {
    finishing = 'متشطب';
  } else if (/^(A|K|D|H|V|DA|DK|DM)?[12345678]00/.test(cUpper) && !cUpper.includes('F')) {
    finishing = 'نصف تشطيب';
  }

  let location_category: LocationCategory = 'أحياء';
  if (combined.includes('كمبوند') || cUpper.startsWith('K') || cUpper.includes('DK')) {
    location_category = 'كمبوند';
  } else if (
    combined.includes('إسكان') ||
    combined.includes('اسكان') ||
    cUpper.startsWith('H') ||
    cUpper.startsWith('FH')
  ) {
    location_category = 'إسكان';
  } else if (
    combined.includes('مناطق') ||
    combined.includes('منطقة') ||
    /^F?[12]00/.test(cUpper)
  ) {
    location_category = 'مناطق';
  }

  let orientation: OrientationType = 'أمامي';
  if (combined.includes('خلفي')) orientation = 'خلفي';

  let unit_type = 'شقة سكنية';
  if (
    combined.includes('فيلا') ||
    combined.includes('فيلات') ||
    combined.includes('فيلل') ||
    cUpper.startsWith('V')
  ) {
    unit_type = 'فيلا مستقلة';
  } else if (
    combined.includes('دوبلكس') ||
    cUpper.startsWith('D') ||
    cUpper.startsWith('FD')
  ) {
    unit_type = 'دوبلكس';
  } else if (combined.includes('تجاري') || cUpper.startsWith('CO')) {
    unit_type = 'تجاري';
  } else if (
    combined.includes('أرض') ||
    combined.includes('اراضي') ||
    combined.includes('الاراضي') ||
    cUpper.startsWith('G')
  ) {
    unit_type = 'أرض';
  } else if (combined.includes('عمارة') || combined.includes('عمارات') || cUpper.startsWith('P')) {
    unit_type = 'عمارة كاملة';
  }

  // Featured units: Compounds (finished), Villas, Commercial, or explicitly tagged مميز/لقطة
  const is_featured =
    combined.includes('مميز') ||
    combined.includes('featured') ||
    combined.includes('لقطة') ||
    (location_category === 'كمبوند' && finishing === 'متشطب') ||
    unit_type === 'فيلا مستقلة';

  const parts = categoryPath
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  const leafCat = parts.length > 1 ? parts[parts.length - 1] : '';

  const district =
    leafCat ||
    (location_category === 'كمبوند'
      ? 'كمبوندات الشروق'
      : location_category === 'مناطق'
        ? 'مناطق الشروق'
        : location_category === 'إسكان'
          ? 'إسكان الشروق'
          : 'أحياء مدينة الشروق');

  return { finishing, is_featured, location_category, orientation, unit_type, district };
}

export function buildSeedUnitFromDriveFolder(
  entry: {
    folderId: string;
    code: string;
    folderName: string;
    categoryPath: string;
    webViewLink: string;
    media?: DriveMediaItem[];
  },
  numericId: number
): SeedUnitItem {
  const meta = classifyUnitFromDrivePathAndCode(
    entry.categoryPath,
    entry.folderName,
    entry.code
  );
  const media = entry.media ?? [];
  const photos = media.filter((m) => m.kind === 'image');
  const videos = media.filter((m) => m.kind === 'video');
  const cover = photos[0]?.url || videos[0]?.thumbnailUrl || '';
  const gallery =
    photos.length > 0
      ? photos.map((p) => p.url)
      : videos.length > 0
        ? videos.map((v) => v.thumbnailUrl)
        : [];

  return {
    doc_id: `drive_${entry.folderId}`,
    id: numericId,
    code: entry.code,
    title: `${meta.unit_type} ${meta.finishing} (${meta.orientation}) — ${entry.code}`,
    unit_type: meta.unit_type,
    location_category: meta.location_category,
    orientation: meta.orientation,
    district: meta.district,
    finishing: meta.finishing,
    is_featured: meta.is_featured,
    status: 'متاح',
    price_rating: 'سعر عادي (في المتوسط)',
    area_sqm: 0,
    floor: '—',
    rooms: 0,
    bathrooms: 0,
    price_egp: 0,
    down_payment_egp: 0,
    installment_years: 0,
    utilities: {
      water: true,
      water_meter_type: 'عداد عمومي',
      electricity: true,
      gas: false,
      elevator: false,
      garage: false,
    },
    public_notes: `مجلد Google Drive الفعلي: ${entry.categoryPath} / ${entry.folderName}`,
    private_admin_notes: `رابط مجلد الصور والفيديوهات في Google Drive: ${entry.webViewLink}`,
    owner_name: 'من قاعدة بيانات توب ديل',
    owner_phone: '',
    assigned_sales_id: 'drive_sync',
    assigned_sales_email: 'topdealrealestate1@gmail.com',
    assigned_sales_name: 'قاعدة بيانات ريسيل (Drive)',
    cover_image_url: cover,
    gallery_urls: gallery,
    drive_folder_url: entry.webViewLink,
    drive_folder_id: entry.folderId,
    drive_category_path: entry.categoryPath,
    drive_photo_ids: photos.map((p) => p.id),
    drive_video_ids: videos.map((v) => v.id),
    drive_media: media.length > 0 ? media : undefined,
    created_at: new Date().toISOString(),
  };
}

/**
 * Fetches the EXACT real unit list from the publicly shared Google Drive folder via our Express proxy
 * (walks all 5 levels including دوبلكسات, احياء, مناطق, كمبوندات, فيلات, إسكان, تجاري in ~2-4 seconds).
 */
export async function fetchPublicDriveCatalogFromServer(
  folderUrlOrId: string,
  forceRefresh = false
): Promise<{
  rootFolderId: string;
  rootFolderName: string;
  totalUnits: number;
  categoriesSummary: Array<{ path: string; count: number }>;
  units: SeedUnitItem[];
  unitFoldersByCode: Map<string, DriveUnitFolderEntry>;
  unitFoldersById: Map<string, DriveUnitFolderEntry>;
}> {
  const folderId = extractDriveFolderId(folderUrlOrId) || DEFAULT_DRIVE_PHOTOS_FOLDER_ID;
  const params = new URLSearchParams({ folderId });
  if (forceRefresh) params.set('refresh', '1');

  const res = await fetch(`/api/drive/public-catalog?${params.toString()}`);
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `تعذر تحميل كتالوج Google Drive (${res.status})`);
  }

  const data = (await res.json()) as {
    rootFolderId: string;
    rootFolderName: string;
    totalUnits: number;
    categoriesSummary: Array<{ path: string; count: number }>;
    units: Array<{
      folderId: string;
      code: string;
      folderName: string;
      categoryPath: string;
      topCategory: string;
      subCategory: string;
      webViewLink: string;
    }>;
  };

  const unitFoldersByCode = new Map<string, DriveUnitFolderEntry>();
  const unitFoldersById = new Map<string, DriveUnitFolderEntry>();
  const seedUnits: SeedUnitItem[] = [];

  data.units.forEach((raw, index) => {
    const entry: DriveUnitFolderEntry = {
      codeKey: normalizeUnitCodeKey(raw.code),
      displayCode: raw.code,
      folderId: raw.folderId,
      folderName: raw.folderName,
      categoryPath: raw.categoryPath,
      webViewLink: raw.webViewLink,
      photoIds: [],
      photoUrls: [],
      videoIds: [],
      media: [],
    };
    unitFoldersById.set(raw.folderId, entry);
    if (!unitFoldersByCode.has(entry.codeKey)) {
      unitFoldersByCode.set(entry.codeKey, entry);
    }
    seedUnits.push(buildSeedUnitFromDriveFolder(raw, 10000 + index));
  });

  return {
    rootFolderId: data.rootFolderId,
    rootFolderName: data.rootFolderName,
    totalUnits: data.totalUnits,
    categoriesSummary: data.categoriesSummary,
    units: seedUnits,
    unitFoldersByCode,
    unitFoldersById,
  };
}

type RawServerMediaEntry = {
  id: string;
  name: string;
  kind: 'image' | 'video';
  thumbnailUrl: string;
  fullImageUrl: string;
  previewUrl: string;
  webViewLink?: string;
};

function mapServerMediaToPayload(raw: {
  folderId: string;
  photos: RawServerMediaEntry[];
  videos: RawServerMediaEntry[];
  partial?: boolean;
}): FolderMediaPayload {
  const photos: DriveMediaItem[] = (raw.photos || []).map((p) => ({
    id: p.id,
    name: p.name,
    kind: 'image',
    url: p.fullImageUrl || p.thumbnailUrl,
    thumbnailUrl: p.thumbnailUrl,
    previewUrl: p.previewUrl,
    webViewLink: p.webViewLink,
  }));
  const videos: DriveMediaItem[] = (raw.videos || []).map((v) => ({
    id: v.id,
    name: v.name,
    kind: 'video',
    url: v.previewUrl,
    thumbnailUrl: v.thumbnailUrl,
    previewUrl: v.previewUrl,
    webViewLink: v.webViewLink,
  }));
  const payload: FolderMediaPayload = {
    folderId: raw.folderId,
    photos,
    videos,
    media: [...photos, ...videos],
    partial: Boolean(raw.partial),
    photoIds: photos.map((p) => p.id),
    videoIds: videos.map((v) => v.id),
    photoUrls: photos.map((p) => p.url),
  };
  setCachedFolderMedia(raw.folderId, payload);
  return payload;
}

export async function fetchPublicDriveMediaBatchFromServer(
  folderIds: string[],
  options?: { fast?: boolean }
): Promise<Record<string, FolderMediaPayload>> {
  hydrateFolderMediaCacheFromSession();
  const out: Record<string, FolderMediaPayload> = {};
  const missing: string[] = [];

  for (const fid of folderIds) {
    const cached = folderMediaCache.get(fid);
    if (cached) {
      out[fid] = cached;
    } else if (fid) {
      missing.push(fid);
    }
  }

  if (missing.length === 0) return out;

  const fast = options?.fast !== false;
  const batchIds = Array.from(new Set(missing)).slice(0, 24).sort();
  const params = new URLSearchParams({
    ids: batchIds.join(','),
    ...(fast ? { fast: '1' } : {}),
  });

  // Use cacheable GET so Vercel Edge CDN & browser HTTP cache serve repeat batches in <50ms
  const res = await fetch(`/api/drive/public-media-batch?${params.toString()}`);

  if (!res.ok) return out;
  const data = (await res.json()) as {
    results?: Record<
      string,
      {
        folderId: string;
        photos: RawServerMediaEntry[];
        videos: RawServerMediaEntry[];
        partial?: boolean;
      }
    >;
  };

  for (const [fid, item] of Object.entries(data.results || {})) {
    out[fid] = mapServerMediaToPayload(item);
  }
  return out;
}

async function driveFetchJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 401) {
      throw new Error('انتهت جلسة Google Drive. اضغط على "Sign in with Google" لتجديد الاتصال.');
    }
    if (res.status === 403) {
      throw new Error(
        'لا توجد صلاحية لقراءة هذا المجلد من Google Drive. تأكد من الموافقة على صلاحية Google Drive عند تسجيل الدخول.'
      );
    }
    if (res.status === 404) {
      throw new Error('لم يتم العثور على مجلد Google Drive. تأكد من صحة رابط المجلد.');
    }
    throw new Error(`تعذر القراءة من Google Drive (${res.status}): ${body.slice(0, 140)}`);
  }
  return (await res.json()) as T;
}

export async function listDriveFolderChildren(
  folderId: string,
  accessToken: string,
  extraQuery = ''
): Promise<DriveFileMeta[]> {
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;
  let guard = 0;

  do {
    const qParts = [`'${folderId}' in parents`, 'trashed = false'];
    if (extraQuery) qParts.push(extraQuery);
    const params = new URLSearchParams({
      q: qParts.join(' and '),
      fields:
        'nextPageToken,files(id,name,mimeType,thumbnailLink,webViewLink,parents,shortcutDetails)',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      orderBy: 'folder,name',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await driveFetchJson<{
      nextPageToken?: string;
      files?: DriveFileMeta[];
    }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, accessToken);

    if (data.files?.length) {
      // Resolve shortcuts transparently so shortcut folders & sheets work seamlessly
      for (const f of data.files) {
        if (f.mimeType === SHORTCUT_MIME && f.shortcutDetails?.targetId) {
          files.push({
            ...f,
            id: f.shortcutDetails.targetId,
            mimeType: f.shortcutDetails.targetMimeType || f.mimeType,
          });
        } else {
          files.push(f);
        }
      }
    }
    pageToken = data.nextPageToken;
    guard++;
  } while (pageToken && guard < 10);

  return files;
}

/**
 * Fetches ALL real photos AND videos inside a unit's Google Drive folder.
 * Uses authenticated Google Drive v3 API when signed in, or falls back to the public Drive proxy.
 */
export async function fetchMediaInDriveFolder(
  folderId: string,
  accessToken: string | null,
  options?: { full?: boolean }
): Promise<FolderMediaPayload> {
  hydrateFolderMediaCacheFromSession();
  const cached = folderMediaCache.get(folderId);
  const requireFull = Boolean(options?.full);
  if (cached && (!requireFull || !cached.partial)) return cached;

  if (accessToken) {
    try {
      const children = await listDriveFolderChildren(folderId, accessToken);
      const allFiles: DriveFileMeta[] = [...children];

      // Only scan subfolders if full mode OR no direct media in root
      const hasDirectMedia = children.some(
        (c) => c.mimeType.startsWith('image/') || c.mimeType.startsWith('video/')
      );
      const subFolders = children.filter((c) => c.mimeType === FOLDER_MIME).slice(0, 3);
      const skipSubfolders = !requireFull && hasDirectMedia && subFolders.length > 0;

      if (!skipSubfolders && subFolders.length > 0) {
        const subChunks = await Promise.all(
          subFolders.map((sub) => listDriveFolderChildren(sub.id, accessToken).catch(() => []))
        );
        for (const subChildren of subChunks) {
          allFiles.push(...subChildren);
        }
      }

      const photos: DriveMediaItem[] = [];
      const videos: DriveMediaItem[] = [];
      const seen = new Set<string>();

      for (const f of allFiles) {
        if (seen.has(f.id)) continue;
        if (f.mimeType.startsWith('image/')) {
          seen.add(f.id);
          const thumb =
            upgradeDriveThumbnail(f.thumbnailLink, 480) ||
            `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w480`;
          photos.push({
            id: f.id,
            name: f.name,
            kind: 'image',
            url: toDriveImageSrc(f),
            thumbnailUrl: thumb,
            previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
            webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
          });
        } else if (f.mimeType.startsWith('video/')) {
          seen.add(f.id);
          const thumb =
            upgradeDriveThumbnail(f.thumbnailLink, 480) ||
            `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w480`;
          videos.push({
            id: f.id,
            name: f.name,
            kind: 'video',
            url: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
            thumbnailUrl: thumb,
            previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
            webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
          });
        }
      }

      const result: FolderMediaPayload = {
        folderId,
        photos,
        videos,
        media: [...photos, ...videos],
        partial: skipSubfolders,
        photoIds: photos.map((p) => p.id),
        videoIds: videos.map((v) => v.id),
        photoUrls: photos.map((p) => p.url),
      };
      setCachedFolderMedia(folderId, result);
      return result;
    } catch {
      // Fall back to public Drive proxy if OAuth call fails on a public folder
    }
  }

  const res = await fetch(`/api/drive/public-folder-media/${encodeURIComponent(folderId)}`);
  if (!res.ok) {
    return {
      folderId,
      photos: [],
      videos: [],
      media: [],
      partial: false,
      photoIds: [],
      videoIds: [],
      photoUrls: [],
    };
  }
  const raw = await res.json();
  return mapServerMediaToPayload(raw);
}

// Backwards-compatible helper alias
export async function fetchPhotosInDriveFolder(
  folderId: string,
  accessToken: string | null
): Promise<FolderMediaPayload> {
  return fetchMediaInDriveFolder(folderId, accessToken);
}

export async function loadAuthenticatedDriveImage(
  fileId: string,
  accessToken: string | null
): Promise<string | null> {
  if (!fileId) return null;
  const cached = blobUrlCache.get(fileId);
  if (cached) return cached;

  if (!accessToken) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1200`;
  }

  const existing = inFlightBlobPromises.get(fileId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!res.ok) {
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1200`;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      blobUrlCache.set(fileId, objUrl);
      return objUrl;
    } catch {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1200`;
    } finally {
      inFlightBlobPromises.delete(fileId);
    }
  })();

  inFlightBlobPromises.set(fileId, promise);
  return promise;
}

export function clearDrivePhotoCaches() {
  folderMediaCache.clear();
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(MEDIA_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
}

async function runBatched<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkRes = await Promise.all(chunk.map(fn));
    results.push(...chunkRes);
  }
  return results;
}

/**
 * Authenticated Google Drive catalog scanner (depth up to 5 levels).
 * Fast: only walks category folders (~25 requests), registers EVERY real unit folder without
 * dropping Arabic names or timing out on 1,000+ inner photo folders, and discovers any Google Sheets.
 */
export async function scanTopDealDriveCatalog(
  rootFolderUrlOrId: string,
  accessToken: string,
  onProgress?: (status: string) => void
): Promise<DriveCatalogScanResult> {
  const rootFolderId = extractDriveFolderId(rootFolderUrlOrId) || DEFAULT_DRIVE_PHOTOS_FOLDER_ID;
  onProgress?.('جاري قراءة مجلد Google Drive الرئيسي...');

  let rootFolderName = 'ريسيل';
  try {
    const meta = await driveFetchJson<{ id: string; name: string }>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rootFolderId)}?fields=id,name&supportsAllDrives=true`,
      accessToken
    );
    if (meta.name) rootFolderName = meta.name;
  } catch {
    // Keep default name
  }

  const discoveredSpreadsheets: Array<{ id: string; name: string; webViewLink: string }> = [];
  const unitFoldersByCode = new Map<string, DriveUnitFolderEntry>();
  const unitFoldersById = new Map<string, DriveUnitFolderEntry>();
  const categoryCounts = new Map<string, number>();
  let totalFoldersScanned = 1;
  let totalPhotosIndexed = 0;

  const registerUnitFolder = (
    folder: DriveFileMeta,
    categoryPath: string,
    directFiles: DriveFileMeta[] = []
  ) => {
    if (unitFoldersById.has(folder.id)) return;
    const extracted = extractUnitCodeFromFolderName(folder.name) || folder.name.trim();
    const codeKey = normalizeUnitCodeKey(extracted);

    const photos: DriveMediaItem[] = directFiles
      .filter((f) => f.mimeType.startsWith('image/'))
      .map((f) => ({
        id: f.id,
        name: f.name,
        kind: 'image',
        url: toDriveImageSrc(f),
        thumbnailUrl:
          upgradeDriveThumbnail(f.thumbnailLink) ||
          `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w1000`,
        previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
        webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
      }));
    const videos: DriveMediaItem[] = directFiles
      .filter((f) => f.mimeType.startsWith('video/'))
      .map((f) => ({
        id: f.id,
        name: f.name,
        kind: 'video',
        url: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
        thumbnailUrl:
          upgradeDriveThumbnail(f.thumbnailLink) ||
          `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w800`,
        previewUrl: `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/preview`,
        webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
      }));

    const media = [...photos, ...videos];
    totalPhotosIndexed += photos.length + videos.length;

    const entry: DriveUnitFolderEntry = {
      codeKey,
      displayCode: extracted,
      folderId: folder.id,
      folderName: folder.name,
      categoryPath,
      webViewLink:
        folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`,
      photoIds: photos.map((p) => p.id),
      photoUrls: photos.map((p) => p.url),
      videoIds: videos.map((v) => v.id),
      media,
      coverPhotoUrl: photos[0]?.url || videos[0]?.thumbnailUrl,
    };

    if (media.length > 0) {
      folderMediaCache.set(folder.id, {
        folderId: folder.id,
        photos,
        videos,
        media,
        photoIds: entry.photoIds,
        videoIds: entry.videoIds,
        photoUrls: entry.photoUrls,
      });
    }

    unitFoldersById.set(folder.id, entry);
    if (codeKey && !unitFoldersByCode.has(codeKey)) {
      unitFoldersByCode.set(codeKey, entry);
    }
    categoryCounts.set(categoryPath, (categoryCounts.get(categoryPath) || 0) + 1);
  };

  const walkCategory = async (
    children: DriveFileMeta[],
    pathParts: string[],
    depth: number
  ): Promise<void> => {
    const folders: DriveFileMeta[] = [];
    for (const item of children) {
      if (item.mimeType === SHEET_MIME) {
        discoveredSpreadsheets.push({
          id: item.id,
          name: item.name,
          webViewLink:
            item.webViewLink || `https://docs.google.com/spreadsheets/d/${item.id}/edit`,
        });
      } else if (item.mimeType === FOLDER_MIME) {
        folders.push(item);
      }
    }

    const unitFolders: DriveFileMeta[] = [];
    const categoryFolders: DriveFileMeta[] = [];
    const pathStr = pathParts.join(' / ');

    for (const f of folders) {
      if (isFacadeFolderName(f.name) || /^sours?e?$/i.test(f.name.trim())) {
        continue;
      }
      if (isLikelyUnitFolder(f.name)) {
        unitFolders.push(f);
      } else if (depth < 4 && (isLikelyCategoryFolder(f.name) || depth <= 2)) {
        categoryFolders.push(f);
      } else {
        unitFolders.push(f);
      }
    }

    for (const uf of unitFolders) {
      registerUnitFolder(uf, pathStr);
    }

    if (categoryFolders.length === 0 || depth >= 4) return;

    onProgress?.(
      `جاري فحص أقسام ${pathParts[pathParts.length - 1]} (${unitFoldersById.size} وحدة مكتشفة حتى الآن)...`
    );

    await runBatched(categoryFolders, 5, async (catFolder) => {
      totalFoldersScanned++;
      const subChildren = await listDriveFolderChildren(catFolder.id, accessToken);
      const subFolders = subChildren.filter((c) => c.mimeType === FOLDER_MIME);
      const subMedia = subChildren.filter(
        (c) => c.mimeType.startsWith('image/') || c.mimeType.startsWith('video/')
      );

      if (subMedia.length > 0 && subFolders.length === 0) {
        registerUnitFolder(catFolder, pathStr, subMedia);
        return;
      }

      await walkCategory(subChildren, [...pathParts, catFolder.name], depth + 1);
    });
  };

  const rootChildren = await listDriveFolderChildren(rootFolderId, accessToken);
  await walkCategory(rootChildren, [rootFolderName], 1);

  const driveUnits: SeedUnitItem[] = [];
  let seqId = 10000;
  for (const entry of unitFoldersById.values()) {
    driveUnits.push(
      buildSeedUnitFromDriveFolder(
        {
          folderId: entry.folderId,
          code: entry.displayCode,
          folderName: entry.folderName,
          categoryPath: entry.categoryPath,
          webViewLink: entry.webViewLink,
          media: entry.media,
        },
        seqId++
      )
    );
  }

  const categoriesSummary = Array.from(categoryCounts.entries())
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count);

  return {
    rootFolderId,
    rootFolderName,
    discoveredSpreadsheets,
    unitFoldersByCode,
    unitFoldersById,
    categoriesSummary,
    totalFoldersScanned,
    totalPhotosIndexed,
    driveUnits,
  };
}
