import { Linking } from 'react-native';
import appConfig from '../../app.json';
import type {
  AppInstallAction,
  AppStatus,
  ArtDockRegistry,
  InstalledAppRecord,
  InstalledAppsMap,
  RegistryApp,
  RegistrySyncStatus,
} from '../types/registry';
import { getInstalledAppInfo } from './androidPackageBridge';
import { MOCK_REGISTRY } from './mockRegistry';
import {
  REGISTRY_URL,
  loadCachedRegistry,
  saveCachedRegistry,
} from './storageService';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const ARTDOCK_PACKAGE_ID = appConfig.expo.android.package;

/**
 * Returns true if `packageId` corresponds to the running ArtDock app itself.
 */
export function isSelfArtDockApp(packageId: string): boolean {
  return packageId.trim() === ARTDOCK_PACKAGE_ID;
}

const VALID_APP_STATUSES = new Set<AppStatus>([
  'development',
  'beta',
  'stable',
  'production',
]);
const FETCH_TIMEOUT_MS = 12000;

export interface RegistrySyncResult {
  registry: ArtDockRegistry;
  status: RegistrySyncStatus;
  lastSyncedAt: string | null;
  noticeMessage?: string;
  errorMessage?: string;
}

function appendCacheBuster(rawUrl: string): string {
  const separator = rawUrl.includes('?') ? '&' : '?';
  return `${rawUrl}${separator}t=${Date.now()}`;
}

function parseValidBuildNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function isValidRegistryApp(entry: unknown): entry is RegistryApp {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  const app = entry as Record<string, unknown>;
  const buildNumber = parseValidBuildNumber(app.buildNumber);
  const validWhatsNew =
    app.whatsNew === undefined ||
    typeof app.whatsNew === 'string' ||
    (Array.isArray(app.whatsNew) &&
      app.whatsNew.every((item) => typeof item === 'string'));

  return (
    typeof app.id === 'string' &&
    app.id.trim().length > 0 &&
    typeof app.name === 'string' &&
    typeof app.description === 'string' &&
    typeof app.version === 'string' &&
    buildNumber !== null &&
    typeof app.status === 'string' &&
    VALID_APP_STATUSES.has(app.status as AppStatus) &&
    typeof app.repoUrl === 'string' &&
    typeof app.apkUrl === 'string' &&
    typeof app.iconUrl === 'string' &&
    validWhatsNew &&
    typeof app.changelog === 'string' &&
    typeof app.updatedAt === 'string'
  );
}

/**
 * Validates that a parsed JSON payload adheres to the `ArtDockRegistry` schema.
 */
export function isValidArtDockRegistry(data: unknown): data is ArtDockRegistry {
  if (!data || typeof data !== 'object') {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  if (!Array.isArray(candidate.apps)) {
    return false;
  }
  return candidate.apps.every(isValidRegistryApp);
}

function normalizeRegistryPayload(raw: ArtDockRegistry): ArtDockRegistry {
  return {
    schemaVersion:
      typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    registryName:
      typeof raw.registryName === 'string' && raw.registryName.trim()
        ? raw.registryName
        : 'ArtDock Station Registry',
    sourceRepo:
      typeof raw.sourceRepo === 'string' && raw.sourceRepo.trim()
        ? raw.sourceRepo
        : 'abVshel/artdock-registry',
    lastUpdated:
      typeof raw.lastUpdated === 'string' && raw.lastUpdated.trim()
        ? raw.lastUpdated
        : new Date().toISOString(),
    apps: raw.apps.map((app) => ({
      ...app,
      buildNumber: parseValidBuildNumber(app.buildNumber) ?? 1,
    })),
  };
}

/**
 * Resolves the primary action (`Install`, `Update`, or `Buka`) by comparing
 * the installed version code against the registry build number numerically.
 */
export function resolveAppAction(
  app: RegistryApp,
  installedApps: InstalledAppsMap,
): AppInstallAction {
  const installed = installedApps[app.id];
  if (!installed) {
    return 'install';
  }

  const installedCode = installed.installedVersionCode;
  const targetBuildNumber = parseValidBuildNumber(app.buildNumber);

  if (installedCode !== null && targetBuildNumber !== null) {
    if (installedCode < targetBuildNumber) {
      return 'update';
    }
    return 'open';
  }

  return installed.versionName === app.version ? 'open' : 'update';
}

/**
 * Queries the native Android bridge for a single application package.
 */
export async function fetchSingleInstalledAppRecord(
  packageId: string,
): Promise<InstalledAppRecord | null> {
  const info = await getInstalledAppInfo(packageId);
  if (!info.installed) {
    return null;
  }

  const installedVersionCode =
    typeof info.versionCode === 'number' && Number.isFinite(info.versionCode)
      ? info.versionCode
      : null;

  return {
    packageId,
    versionName: info.versionName?.trim() || '0.0.0',
    installedVersionCode,
  };
}

/**
 * Queries the native Android bridge for every app in the registry and builds
 * a real map of installed package versions and build codes.
 */
export async function fetchInstalledAppsMap(
  apps: RegistryApp[],
): Promise<InstalledAppsMap> {
  const entries = await Promise.all(
    apps.map(async (app) => {
      const record = await fetchSingleInstalledAppRecord(app.id);
      return record ? ([app.id, record] as const) : null;
    }),
  );

  const installedMap: InstalledAppsMap = {};
  for (const entry of entries) {
    if (entry) {
      installedMap[entry[0]] = entry[1];
    }
  }
  return installedMap;
}

/**
 * Loads the initial registry on app startup from local cache when available,
 * falling back to `MOCK_REGISTRY` before the first live sync finishes.
 */
export async function loadInitialRegistry(): Promise<RegistrySyncResult> {
  const cached = await loadCachedRegistry();
  if (cached) {
    return {
      registry: cached.registry,
      status: 'cached',
      lastSyncedAt: cached.cachedAt,
    };
  }

  return {
    registry: MOCK_REGISTRY,
    status: 'cached',
    lastSyncedAt: MOCK_REGISTRY.lastUpdated,
  };
}

/**
 * Fetches `artdock-registry.json` from the fixed internal `REGISTRY_URL` with
 * a cache-busting timestamp, persists successful responses locally, and falls
 * back to cached or emergency mock data when offline.
 */
export async function syncRegistryManifest(): Promise<RegistrySyncResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const requestUrl = appendCacheBuster(REGISTRY_URL);
    const response = await fetch(requestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const parsedJson: unknown = await response.json();
    if (!isValidArtDockRegistry(parsedJson)) {
      throw new Error('Format daftar aplikasi tidak valid.');
    }

    const normalizedRegistry = normalizeRegistryPayload(parsedJson);
    const syncedAt = new Date().toISOString();

    await saveCachedRegistry({
      registry: normalizedRegistry,
      cachedAt: syncedAt,
    });

    return {
      registry: normalizedRegistry,
      status: 'synced',
      lastSyncedAt: syncedAt,
      noticeMessage: 'Daftar aplikasi berhasil diperbarui.',
    };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'AbortError'
        ? 'Koneksi habis waktu.'
        : error instanceof Error
          ? error.message
          : 'Tidak dapat terhubung ke server.';

    const cached = await loadCachedRegistry();
    if (cached) {
      return {
        registry: cached.registry,
        status: 'offline',
        lastSyncedAt: cached.cachedAt,
        errorMessage: reason,
        noticeMessage: 'Sedang offline. Menampilkan daftar tersimpan.',
      };
    }

    return {
      registry: MOCK_REGISTRY,
      status: 'offline',
      lastSyncedAt: MOCK_REGISTRY.lastUpdated,
      errorMessage: reason,
      noticeMessage: 'Tidak dapat memuat pembaruan. Menampilkan data lokal.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Cleans a raw changelog line by removing markdown bullets, conventional-commit
 * technical prefixes (`feat:`, `fix:`, `chore(release):`, etc.), and commit hashes.
 */
function cleanFeatureLine(rawLine: string): string {
  let cleaned = rawLine
    .replace(/^[\s•\-*+]+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/^#{1,6}\s+/, '')
    .replace(
      /^(feat|fix|chore|refactor|perf|docs|style|build|ci|test|revert)(\([^)]+\))?!?:\s*/i,
      '',
    )
    .replace(/\s*\(\[[a-f0-9]{6,}\]\([^)]+\)\)\s*$/i, '')
    .replace(/\s*\([a-f0-9]{7,40}\)\s*$/i, '')
    .trim();

  if (!cleaned) {
    return '';
  }

  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

const TECHNICAL_NOISE_PATTERNS: RegExp[] = [
  /^v?\d+\.\d+\.\d+(-[^\s]+)?$/i,
  /\bbump(?:\s+\w+){0,2}\s+version\b/i,
  /\bversion\s+bump\b/i,
  /\bupdate\s+(?:github\s+)?workflows?\b/i,
  /\bmerge\s+(?:branch|pull\s+request)\b/i,
  /\.github\/workflows\b/i,
  /^update\s+artdock-registry(?:\.json)?\b/i,
  /^initial\s+commit$/i,
];

function isTechnicalNoiseLine(rawLine: string, cleanedLine: string): boolean {
  if (!cleanedLine) {
    return true;
  }

  const trimmedRaw = rawLine.replace(/^[\s•\-*+]+/, '').trim();
  if (/^(ci|build|chore\((?:release|deps|ci)\))(?:\([^)]+\))?!?:/i.test(trimmedRaw)) {
    return true;
  }

  return TECHNICAL_NOISE_PATTERNS.some((pattern) => pattern.test(cleanedLine));
}

function collectCleanHighlights(rawLines: string[], maxItems = 5): string[] {
  const uniqueItems: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^---+$/.test(trimmed)) {
      continue;
    }

    const cleaned = cleanFeatureLine(trimmed);
    if (isTechnicalNoiseLine(trimmed, cleaned)) {
      continue;
    }

    if (!uniqueItems.includes(cleaned)) {
      uniqueItems.push(cleaned);
    }
    if (uniqueItems.length >= maxItems) {
      break;
    }
  }

  return uniqueItems;
}

/**
 * Extracts consumer-friendly "Apa Yang Baru" highlight items from `app.whatsNew`,
 * filtering out technical commit/workflow noise and falling back to cleaned
 * bullets from `app.changelog` or a friendly user-facing release summary.
 */
export function extractWhatsNewItems(app: RegistryApp): string[] {
  const rawWhatsNew = Array.isArray(app.whatsNew)
    ? app.whatsNew
    : typeof app.whatsNew === 'string'
      ? app.whatsNew.split(/\r?\n/)
      : [];

  const explicitItems = collectCleanHighlights(rawWhatsNew);
  if (explicitItems.length > 0) {
    return explicitItems;
  }

  const changelogLines = app.changelog.split(/\r?\n/);
  const parsedItems = collectCleanHighlights(changelogLines);
  if (parsedItems.length > 0) {
    return parsedItems;
  }

  return [
    `Pembaruan stabilitas dan peningkatan performa aplikasi ${app.name} ${app.version}.`,
  ];
}

/**
 * Produces a clean single-line summary from multi-line release notes.
 */
export function summarizeChangelogLine(changelog: string): string {
  const firstLine = changelog
    .split(/\r?\n/)
    .map((line) => cleanFeatureLine(line))
    .find((line) => line.length > 0);
  return firstLine || 'Pembaruan aplikasi tersedia.';
}

/**
 * Formats an ISO-8601 date string into a readable short label (e.g. `14 Des 2026`).
 */
export function formatIsoDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }

  const day = parsed.getDate();
  const month = MONTH_NAMES[parsed.getMonth()];
  const year = parsed.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Formats a sync timestamp into a consumer-friendly relative/clock label
 * such as `"Baru saja"`, `"5 mnt lalu"`, or `"18:52"`.
 */
export function formatRelativeSyncTime(isoDate: string | null): string {
  if (!isoDate) {
    return 'Belum dicek';
  }
  const parsed = new Date(isoDate);
  const timestamp = parsed.getTime();
  if (Number.isNaN(timestamp)) {
    return 'Baru saja';
  }

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) {
    return 'Baru saja';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} mnt lalu`;
  }

  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Safely opens an external HTTPS/deep-link URL via React Native Linking.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  try {
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      return false;
    }
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
