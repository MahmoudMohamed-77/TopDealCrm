import {
  IMG_FACADE,
  IMG_HALF,
  IMG_LIVING,
  IMG_VILLA,
  type SeedUnitItem,
} from '../data/topdealDefaults';
import type { FinishingType, LocationCategory, OrientationType } from '../types';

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
  coverPhotoUrl?: string;
}

export interface DriveCatalogScanResult {
  rootFolderId: string;
  rootFolderName: string;
  discoveredSpreadsheets: Array<{ id: string; name: string; webViewLink: string }>;
  unitFoldersByCode: Map<string, DriveUnitFolderEntry>;
  unitFoldersById: Map<string, DriveUnitFolderEntry>;
  totalFoldersScanned: number;
  totalPhotosIndexed: number;
  driveUnits: SeedUnitItem[];
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

// Strictly in-memory caches for Drive folder photos and blob object URLs
const folderPhotosCache = new Map<string, { photoIds: string[]; photoUrls: string[] }>();
const blobUrlCache = new Map<string, string>();
const inFlightBlobPromises = new Map<string, Promise<string | null>>();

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
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function extractUnitCodeFromFolderName(name: string): string | null {
  const trimmed = name.trim();
  // Match Top Deal codes like FA100352, KF300705, FDK400051, V100101, A100103, 100102, F100053, D100222, CO100012
  const m = trimmed.match(/\b([A-Za-z]{0,4}\d{4,7})\b/);
  if (m) return m[1].toUpperCase();
  const compact = trimmed.replace(/\s+/g, '');
  if (/^[A-Za-z]{0,4}\d{3,7}$/.test(compact)) return compact.toUpperCase();
  return null;
}

export function toDriveImageSrc(file: DriveFileMeta): string {
  // Prefer authenticated gdrive:// reference which <DriveImage /> loads with Bearer token (works on private folders)
  // and falls back cleanly to high-res thumbnailLink if needed.
  return `gdrive://${file.id}`;
}

export function upgradeDriveThumbnail(thumbnailLink?: string): string | null {
  if (!thumbnailLink) return null;
  return thumbnailLink.replace(/=s\d+.*$/, '=s1200');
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
        'لا توجد صلاحية لقراءة هذا المجلد من Google Drive. تأكد من اختيار الحساب الذي يملك صلاحية الوصول للمجلد.'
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
      fields: 'nextPageToken,files(id,name,mimeType,thumbnailLink,webViewLink,parents)',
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
      files.push(...data.files);
    }
    pageToken = data.nextPageToken;
    guard++;
  } while (pageToken && guard < 10);

  return files;
}

export async function fetchPhotosInDriveFolder(
  folderId: string,
  accessToken: string
): Promise<{ photoIds: string[]; photoUrls: string[] }> {
  const cached = folderPhotosCache.get(folderId);
  if (cached) return cached;

  const images = await listDriveFolderChildren(
    folderId,
    accessToken,
    "mimeType contains 'image/'"
  );

  // If no direct images, check 1 level of subfolder (some units store images inside a nested folder)
  let finalImages = images;
  if (finalImages.length === 0) {
    const subFolders = await listDriveFolderChildren(
      folderId,
      accessToken,
      `mimeType = '${FOLDER_MIME}'`
    );
    if (subFolders.length > 0) {
      finalImages = await listDriveFolderChildren(
        subFolders[0].id,
        accessToken,
        "mimeType contains 'image/'"
      );
    }
  }

  const photoIds = finalImages.map((f) => f.id);
  const photoUrls = finalImages.map((f) => toDriveImageSrc(f));
  const result = { photoIds, photoUrls };
  folderPhotosCache.set(folderId, result);
  return result;
}

export async function loadAuthenticatedDriveImage(
  fileId: string,
  accessToken: string | null
): Promise<string | null> {
  if (!fileId) return null;
  const cached = blobUrlCache.get(fileId);
  if (cached) return cached;

  if (!accessToken) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1000`;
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
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1000`;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      blobUrlCache.set(fileId, objUrl);
      return objUrl;
    } catch {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1000`;
    } finally {
      inFlightBlobPromises.delete(fileId);
    }
  })();

  inFlightBlobPromises.set(fileId, promise);
  return promise;
}

export function clearDrivePhotoCaches() {
  folderPhotosCache.clear();
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
}

function classifyUnitFromDrivePathAndCode(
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
  const combined = `${categoryPath} ${folderName}`.toLowerCase();
  const cUpper = code.toUpperCase();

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
    combined.includes('سوبر') ||
    combined.includes('finished') ||
    cUpper.startsWith('F') ||
    cUpper.startsWith('KF')
  ) {
    finishing = 'متشطب';
  } else if (/^(A|K|D|H|V)?[12345678]00/.test(cUpper) && !cUpper.includes('F')) {
    finishing = 'نصف تشطيب';
  }

  let location_category: LocationCategory = 'أحياء';
  if (combined.includes('كمبوند') || cUpper.startsWith('K') || cUpper.includes('DK')) {
    location_category = 'كمبوند';
  } else if (combined.includes('إسكان') || combined.includes('اسكان') || cUpper.startsWith('H') || cUpper.startsWith('FH')) {
    location_category = 'إسكان';
  } else if (combined.includes('مناطق') || combined.includes('منطقة') || /^F?[12]00/.test(cUpper)) {
    location_category = 'مناطق';
  }

  let orientation: OrientationType = 'أمامي';
  if (combined.includes('خلفي')) orientation = 'خلفي';

  let unit_type = 'شقة سكنية';
  if (combined.includes('فيلا') || combined.includes('فيلات') || cUpper.startsWith('V')) {
    unit_type = 'فيلا مستقلة';
  } else if (combined.includes('دوبلكس') || cUpper.startsWith('D') || cUpper.startsWith('FD')) {
    unit_type = 'دوبلكس';
  } else if (combined.includes('تجاري') || cUpper.startsWith('CO')) {
    unit_type = 'تجاري';
  } else if (combined.includes('أرض') || combined.includes('اراضي') || cUpper.startsWith('G')) {
    unit_type = 'أرض';
  } else if (combined.includes('عمارة') || combined.includes('عمارات') || cUpper.startsWith('P')) {
    unit_type = 'عمارة كاملة';
  }

  const is_featured =
    combined.includes('مميز') ||
    combined.includes('featured') ||
    combined.includes('لقطة') ||
    (location_category === 'كمبوند' && finishing === 'متشطب') ||
    unit_type === 'فيلا مستقلة';

  const district =
    location_category === 'كمبوند'
      ? 'كمبوندات الشروق'
      : location_category === 'مناطق'
        ? 'مناطق الشروق'
        : location_category === 'إسكان'
          ? 'إسكان الشروق'
          : 'أحياء مدينة الشروق';

  return { finishing, is_featured, location_category, orientation, unit_type, district };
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
 * Scans the user's Google Drive folder (up to 3 levels deep) to discover:
 * 1) Any Google Sheets (e.g. Admin Master Mother Database) inside the folder
 * 2) Every unit subfolder (by unit code) and its real photos
 * 3) Builds ready-to-display catalog units directly from Drive folders as well
 */
export async function scanTopDealDriveCatalog(
  rootFolderUrlOrId: string,
  accessToken: string,
  onProgress?: (status: string) => void
): Promise<DriveCatalogScanResult> {
  const rootFolderId = extractDriveFolderId(rootFolderUrlOrId) || DEFAULT_DRIVE_PHOTOS_FOLDER_ID;
  onProgress?.('جاري قراءة مجلد Google Drive الرئيسي...');

  let rootFolderName = 'Top Deal Google Drive';
  try {
    const meta = await driveFetchJson<{ id: string; name: string }>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rootFolderId)}?fields=id,name&supportsAllDrives=true`,
      accessToken
    );
    if (meta.name) rootFolderName = meta.name;
  } catch {
    // Keep default folder name if metadata call fails while children succeed
  }

  const discoveredSpreadsheets: Array<{ id: string; name: string; webViewLink: string }> = [];
  const unitFoldersByCode = new Map<string, DriveUnitFolderEntry>();
  const unitFoldersById = new Map<string, DriveUnitFolderEntry>();
  let totalFoldersScanned = 1;
  let totalPhotosIndexed = 0;

  const registerUnitFolder = (
    folder: DriveFileMeta,
    categoryPath: string,
    directImages: DriveFileMeta[]
  ) => {
    const extracted = extractUnitCodeFromFolderName(folder.name) || folder.name.trim();
    const codeKey = normalizeUnitCodeKey(extracted);
    if (!codeKey) return;

    const photoIds = directImages.map((img) => img.id);
    const photoUrls = directImages.map((img) => toDriveImageSrc(img));
    totalPhotosIndexed += photoIds.length;

    const entry: DriveUnitFolderEntry = {
      codeKey,
      displayCode: extracted,
      folderId: folder.id,
      folderName: folder.name,
      categoryPath,
      webViewLink:
        folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`,
      photoIds,
      photoUrls,
      coverPhotoUrl: photoUrls[0],
    };

    if (photoIds.length > 0) {
      folderPhotosCache.set(folder.id, { photoIds, photoUrls });
    }
    unitFoldersByCode.set(codeKey, entry);
    unitFoldersById.set(folder.id, entry);
  };

  // Level 1: Children of root folder
  const level1 = await listDriveFolderChildren(rootFolderId, accessToken);
  const level1Folders: DriveFileMeta[] = [];

  for (const item of level1) {
    if (item.mimeType === SHEET_MIME) {
      discoveredSpreadsheets.push({
        id: item.id,
        name: item.name,
        webViewLink:
          item.webViewLink || `https://docs.google.com/spreadsheets/d/${item.id}/edit`,
      });
    } else if (item.mimeType === FOLDER_MIME) {
      level1Folders.push(item);
    }
  }

  // Check each Level 1 folder: either it's a direct unit folder (has unit code / images) or a category folder (contains unit subfolders)
  onProgress?.(`تم العثور على ${level1Folders.length} مجلد فرعي — جاري الفحص...`);

  const categorySubfoldersToScan: Array<{ folder: DriveFileMeta; path: string }> = [];

  await runBatched(level1Folders, 8, async (folder) => {
    totalFoldersScanned++;
    const children = await listDriveFolderChildren(folder.id, accessToken);
    const images = children.filter((c) => c.mimeType.startsWith('image/'));
    const subFolders = children.filter((c) => c.mimeType === FOLDER_MIME);
    const sheets = children.filter((c) => c.mimeType === SHEET_MIME);

    for (const s of sheets) {
      discoveredSpreadsheets.push({
        id: s.id,
        name: s.name,
        webViewLink: s.webViewLink || `https://docs.google.com/spreadsheets/d/${s.id}/edit`,
      });
    }

    const codeInName = extractUnitCodeFromFolderName(folder.name);
    if (images.length > 0 || (codeInName && subFolders.length === 0)) {
      registerUnitFolder(folder, rootFolderName, images);
    }

    for (const sub of subFolders) {
      categorySubfoldersToScan.push({
        folder: sub,
        path: `${rootFolderName} / ${folder.name}`,
      });
    }
  });

  // Level 2: Unit folders inside category folders (or sub-categories)
  if (categorySubfoldersToScan.length > 0) {
    onProgress?.(
      `جاري فحص ${categorySubfoldersToScan.length} مجلد وحدة وتحميل روابط الصور من Drive...`
    );

    const level3Queue: Array<{ folder: DriveFileMeta; path: string }> = [];

    await runBatched(categorySubfoldersToScan, 10, async ({ folder, path }) => {
      totalFoldersScanned++;
      const codeInName = extractUnitCodeFromFolderName(folder.name);

      // Fast path: if there are hundreds of unit folders, fetch their first few images or subfolders
      const children = await listDriveFolderChildren(folder.id, accessToken);
      const images = children.filter((c) => c.mimeType.startsWith('image/'));
      const subFolders = children.filter((c) => c.mimeType === FOLDER_MIME);
      const sheets = children.filter((c) => c.mimeType === SHEET_MIME);

      for (const s of sheets) {
        discoveredSpreadsheets.push({
          id: s.id,
          name: s.name,
          webViewLink: s.webViewLink || `https://docs.google.com/spreadsheets/d/${s.id}/edit`,
        });
      }

      if (images.length > 0 || (codeInName && subFolders.length === 0)) {
        registerUnitFolder(folder, path, images);
      } else if (subFolders.length > 0) {
        for (const sub of subFolders) {
          level3Queue.push({
            folder: sub,
            path: `${path} / ${folder.name}`,
          });
        }
      }
    });

    // Level 3: Deep unit folders (e.g., Root -> Category -> SubCategory -> UnitCode)
    if (level3Queue.length > 0) {
      onProgress?.(`جاري فهرسة ${level3Queue.length} مجلد وحدة إضافي من Drive...`);
      await runBatched(level3Queue, 12, async ({ folder, path }) => {
        totalFoldersScanned++;
        const images = await listDriveFolderChildren(
          folder.id,
          accessToken,
          "mimeType contains 'image/'"
        );
        registerUnitFolder(folder, path, images);
      });
    }
  }

  // Build ready-to-display catalog items for every unit folder discovered in Drive
  const driveUnits: SeedUnitItem[] = [];
  let seqId = 5000;
  for (const entry of unitFoldersByCode.values()) {
    const meta = classifyUnitFromDrivePathAndCode(
      entry.categoryPath,
      entry.folderName,
      entry.displayCode
    );
    const fallbackCover =
      meta.unit_type === 'فيلا مستقلة'
        ? IMG_VILLA
        : meta.finishing === 'نصف تشطيب'
          ? IMG_HALF
          : meta.location_category === 'كمبوند'
            ? IMG_FACADE
            : IMG_LIVING;

    const coverUrl = entry.coverPhotoUrl || fallbackCover;
    const gallery = entry.photoUrls.length > 0 ? entry.photoUrls : [fallbackCover];

    driveUnits.push({
      doc_id: `drive_${entry.folderId}`,
      id: seqId++,
      code: entry.displayCode,
      title: `${meta.unit_type} ${meta.finishing} — ${entry.folderName}`,
      unit_type: meta.unit_type,
      location_category: meta.location_category,
      orientation: meta.orientation,
      district: meta.district,
      finishing: meta.finishing,
      is_featured: meta.is_featured,
      status: 'متاح',
      price_rating: 'سعر عادي (في المتوسط)',
      area_sqm: 180,
      floor: 'متكرر',
      rooms: 3,
      bathrooms: 2,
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
      public_notes: `وحدة محمّلة مباشرةً من مجلد Google Drive (${entry.categoryPath}) — عدد الصور: ${entry.photoIds.length}`,
      private_admin_notes: `مجلد Google Drive: ${entry.webViewLink}`,
      owner_name: 'من شيت Admin Master Mother',
      owner_phone: 'مخفي — اربط شيت Master Mother',
      assigned_sales_id: 'drive_sync',
      assigned_sales_email: 'topdealrealestate1@gmail.com',
      assigned_sales_name: 'قاعدة بيانات توب ديل',
      cover_image_url: coverUrl,
      gallery_urls: gallery,
      drive_folder_url: entry.webViewLink,
      drive_folder_id: entry.folderId,
      drive_photo_ids: entry.photoIds,
      created_at: new Date().toISOString(),
    });
  }

  return {
    rootFolderId,
    rootFolderName,
    discoveredSpreadsheets,
    unitFoldersByCode,
    unitFoldersById,
    totalFoldersScanned,
    totalPhotosIndexed,
    driveUnits,
  };
}
