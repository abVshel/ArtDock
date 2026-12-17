import { requireOptionalNativeModule } from 'expo-modules-core';
import { Linking, Platform } from 'react-native';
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

export interface PartitionedRegistryApps {
  catalogApps: RegistryApp[];
  selfAppEntry: RegistryApp | null;
}

/**
 * Separates the ArtDock self-release entry (`ARTDOCK_PACKAGE_ID`) from the
 * external catalog applications so self-updates live outside the main list.
 */
export function partitionRegistryApps(
  apps: RegistryApp[],
): PartitionedRegistryApps {
  const catalogApps: RegistryApp[] = [];
  let selfAppEntry: RegistryApp | null = null;

  for (const app of apps) {
    if (isSelfArtDockApp(app.id)) {
      if (!selfAppEntry || app.buildNumber >= selfAppEntry.buildNumber) {
        selfAppEntry = app;
      }
    } else {
      catalogApps.push(app);
    }
  }

  return { catalogApps, selfAppEntry };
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
  catalogApps: RegistryApp[];
  selfAppEntry: RegistryApp | null;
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
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }
  return null;
}

function normalizeVersionLabel(version: string): string {
  return version.trim().replace(/^v/i, '').toLowerCase();
}

function parseSemverParts(version: string): number[] | null {
  const cleaned = normalizeVersionLabel(version).split(/[+-]/)[0]?.trim() || '';
  if (!cleaned || !/^\d+(\.\d+)*$/.test(cleaned)) {
    return null;
  }
  return cleaned.split('.').map((segment) => Number(segment));
}

function compareVersionLabels(installedVersion: string, targetVersion: string): number | null {
  const left = parseSemverParts(installedVersion);
  const right = parseSemverParts(targetVersion);
  if (!left || !right) {
    return null;
  }

  const maxLen = Math.max(left.length, right.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = left[i] ?? 0;
    const b = right[i] ?? 0;
    if (a < b) return -1;
    if (a > b) return 1;
  }
  return 0;
}

function normalizeAppStatus(rawStatus: unknown, appId: string): AppStatus {
  if (
    typeof rawStatus === 'string' &&
    VALID_APP_STATUSES.has(rawStatus as AppStatus)
  ) {
    return rawStatus as AppStatus;
  }

  console.warn(
    `[ArtDock] Status tidak dikenal "${String(rawStatus)}" pada "${appId}", menggunakan fallback "stable".`,
  );
  return 'stable';
}

function sanitizeWhatsNew(raw: unknown): string[] | string | undefined {
  if (typeof raw === 'string') {
    return raw;
  }
  if (Array.isArray(raw)) {
    const items = raw.filter((item): item is string => typeof item === 'string');
    return items.length > 0 ? items : undefined;
  }
  return undefined;
}

/**
 * Validates and normalizes a single registry entry, returning `null` when
 * essential fields are missing so one bad entry does not break other apps.
 */
function sanitizeRegistryApp(entry: unknown, index: number): RegistryApp | null {
  if (!entry || typeof entry !== 'object') {
    console.warn(`[ArtDock] Melewati entri registry bukan objek pada indeks ${index}.`);
    return null;
  }

  const app = entry as Record<string, unknown>;
  const id = typeof app.id === 'string' ? app.id.trim() : '';
  const name = typeof app.name === 'string' ? app.name.trim() : '';
  const version = typeof app.version === 'string' ? app.version.trim() : '';
  const apkUrl = typeof app.apkUrl === 'string' ? app.apkUrl.trim() : '';
  const buildNumber = parseValidBuildNumber(app.buildNumber);

  if (!id || !name || !version || !apkUrl || buildNumber === null) {
    console.warn(
      `[ArtDock] Melewati entri registry tidak lengkap pada indeks ${index} (${id || 'tanpa-id'}).`,
    );
    return null;
  }

  const description =
    typeof app.description === 'string' && app.description.trim().length > 0
      ? app.description.trim()
      : 'Aplikasi Android tersedia melalui ArtDock Station.';
  const iconUrl = typeof app.iconUrl === 'string' ? app.iconUrl.trim() : '';
  const repoUrl =
    typeof app.repoUrl === 'string' && app.repoUrl.trim().length > 0
      ? app.repoUrl.trim()
      : 'https://github.com/abVshel';
  const changelog = typeof app.changelog === 'string' ? app.changelog : '';
  const whatsNew = sanitizeWhatsNew(app.whatsNew);
  const updatedAt =
    typeof app.updatedAt === 'string' && app.updatedAt.trim().length > 0
      ? app.updatedAt.trim()
      : new Date().toISOString();

  const screenshots = normalizeScreenshots(app.screenshots);
  const fileSizeBytes = normalizeFileSizeBytes(app.fileSizeBytes);
  const sha256 = normalizeSha256(app.sha256);
  const channel = normalizeChannel(app.channel);
  const visibility = normalizeVisibility(app.visibility);
  const passcodeHash = normalizePasscodeHash(app.passcodeHash);

  return {
    id,
    name,
    description,
    version,
    buildNumber,
    status: normalizeAppStatus(app.status, id),
    repoUrl,
    apkUrl,
    iconUrl,
    whatsNew,
    changelog,
    ...(screenshots ? { screenshots } : {}),
    ...(fileSizeBytes !== undefined ? { fileSizeBytes } : {}),
    ...(sha256 ? { sha256 } : {}),
    ...(channel ? { channel } : {}),
    ...(visibility ? { visibility } : {}),
    ...(passcodeHash ? { passcodeHash } : {}),
    updatedAt,
  };
}

/**
 * Validates that a parsed JSON payload contains a valid `ArtDockRegistry`
 * root shape (`apps` array with at least one valid entry when non-empty).
 */
export function isValidArtDockRegistry(data: unknown): data is ArtDockRegistry {
  if (!data || typeof data !== 'object') {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  if (!Array.isArray(candidate.apps)) {
    return false;
  }
  if (candidate.apps.length === 0) {
    return true;
  }
  return candidate.apps.some((item, idx) => sanitizeRegistryApp(item, idx) !== null);
}

function parseAndNormalizeRegistry(raw: unknown): ArtDockRegistry {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Gagal parse JSON: root manifest bukan objek.');
  }

  const candidate = raw as Record<string, unknown>;
  if (!Array.isArray(candidate.apps)) {
    throw new Error('Gagal parse JSON: properti "apps" bukan array.');
  }

  const validApps: RegistryApp[] = [];
  for (let i = 0; i < candidate.apps.length; i += 1) {
    const sanitized = sanitizeRegistryApp(candidate.apps[i], i);
    if (sanitized) {
      validApps.push(sanitized);
    }
  }

  if (candidate.apps.length > 0 && validApps.length === 0) {
    throw new Error('Tidak ada entri aplikasi valid di dalam manifest.');
  }

  const registryName =
    typeof candidate.registryName === 'string' && candidate.registryName.trim()
      ? candidate.registryName.trim()
      : typeof candidate.stationName === 'string' && candidate.stationName.trim()
        ? candidate.stationName.trim()
        : 'ArtDock Station Registry';

  const sourceRepo =
    typeof candidate.sourceRepo === 'string' && candidate.sourceRepo.trim()
      ? candidate.sourceRepo.trim()
      : 'abVshel/artdock-registry';

  const lastUpdated =
    typeof candidate.lastUpdated === 'string' && candidate.lastUpdated.trim()
      ? candidate.lastUpdated.trim()
      : typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim()
        ? candidate.updatedAt.trim()
        : new Date().toISOString();

  return {
    schemaVersion:
      typeof candidate.schemaVersion === 'number' ? candidate.schemaVersion : 1,
    registryName,
    sourceRepo,
    lastUpdated,
    announcement: normalizeAnnouncement(candidate.announcement),
    apps: validApps,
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

  const semverOrder = compareVersionLabels(installed.versionName, app.version);
  if (semverOrder !== null) {
    return semverOrder < 0 ? 'update' : 'open';
  }

  return normalizeVersionLabel(installed.versionName) ===
    normalizeVersionLabel(app.version)
    ? 'open'
    : 'update';
}

function normalizeScreenshots(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }

  const urls = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((url) => /^https?:\/\/.+/i.test(url));

  return urls.length > 0 ? urls : undefined;
}

function normalizeFileSizeBytes(raw: unknown): number | undefined {
  const numeric =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim().length > 0
        ? Number(raw.trim())
        : NaN;

  if (!Number.isFinite(numeric) || numeric <= 0) {
    return undefined;
  }

  return Math.round(numeric);
}

function normalizeHexDigest(
  raw: unknown,
  fieldLabel: string,
): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const normalized = raw.trim().replace(/^sha256:/i, '').toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (!/^[a-f0-9]{64}$/.test(normalized)) {
    console.warn(`[ArtDockRegistry] Malformed ${fieldLabel} value encountered in registry.`);
  }

  return normalized;
}

function normalizeSha256(raw: unknown): string | undefined {
  return normalizeHexDigest(raw, 'sha256');
}

function normalizePasscodeHash(raw: unknown): string | undefined {
  return normalizeHexDigest(raw, 'passcodeHash');
}

function normalizeChannel(raw: unknown): RegistryApp['channel'] {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === 'beta' || normalized === 'stable' || normalized === 'internal') {
    return normalized;
  }

  return undefined;
}

function normalizeVisibility(raw: unknown): RegistryApp['visibility'] {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === 'private' || normalized === 'public') {
    return normalized;
  }

  return undefined;
}

function normalizeAnnouncement(raw: unknown): ArtDockRegistry['announcement'] {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  const message =
    typeof candidate.message === 'string' ? candidate.message.trim() : '';

  if (!message) {
    return null;
  }

  return {
    message,
    active: typeof candidate.active === 'boolean' ? candidate.active : true,
  };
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
    typeof info.versionCode === 'number' &&
    Number.isFinite(info.versionCode) &&
    info.versionCode > 0
      ? Math.trunc(info.versionCode)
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
 * Returns bundled fallback version metadata from `app.json` for ArtDock itself.
 */
export function getBundledSelfAppRecord(): InstalledAppRecord {
  const rawCode = appConfig.expo.android?.versionCode;
  const installedVersionCode =
    typeof rawCode === 'number' && Number.isFinite(rawCode) && rawCode > 0
      ? rawCode
      : null;

  return {
    packageId: ARTDOCK_PACKAGE_ID,
    versionName: appConfig.expo.version || '1.0.0',
    installedVersionCode,
  };
}

interface ExpoApplicationNativeModule {
  applicationId?: string | null;
  nativeApplicationVersion?: string | null;
  nativeBuildVersion?: string | null;
}

function getRunningExpoApplicationRecord(
  packageId: string,
): InstalledAppRecord | null {
  if (Platform.OS !== 'android') {
    return null;
  }

  try {
    const expoAppModule =
      requireOptionalNativeModule<ExpoApplicationNativeModule>(
        'ExpoApplication',
      );
    if (!expoAppModule) {
      return null;
    }

    const runningId = expoAppModule.applicationId?.trim();
    if (!runningId || runningId !== packageId.trim()) {
      return null;
    }

    const installedVersionCode = parseValidBuildNumber(
      expoAppModule.nativeBuildVersion,
    );
    const versionName =
      typeof expoAppModule.nativeApplicationVersion === 'string' &&
      expoAppModule.nativeApplicationVersion.trim().length > 0
        ? expoAppModule.nativeApplicationVersion.trim()
        : '';

    if (installedVersionCode === null && !versionName) {
      return null;
    }

    return {
      packageId,
      versionName: versionName || '0.0.0',
      installedVersionCode,
    };
  } catch {
    return null;
  }
}

/**
 * Queries native Android package metadata (`AndroidPackageBridge` and
 * `ExpoApplication`) for the running ArtDock app, falling back to bundled
 * `app.json` metadata in non-native environments or when native build code is missing.
 */
export async function fetchSelfInstalledRecord(
  packageId: string = ARTDOCK_PACKAGE_ID,
): Promise<InstalledAppRecord> {
  const [nativeRecord, runningAppRecord] = await Promise.all([
    fetchSingleInstalledAppRecord(packageId),
    Promise.resolve(getRunningExpoApplicationRecord(packageId)),
  ]);
  const bundled = getBundledSelfAppRecord();

  const resolvedNative = nativeRecord ?? runningAppRecord;
  if (resolvedNative) {
    const candidates = [
      nativeRecord?.installedVersionCode ?? null,
      runningAppRecord?.installedVersionCode ?? null,
    ].filter((code): code is number => code !== null && code > 0);

    let resolvedVersionCode =
      candidates.length > 0 ? Math.max(...candidates) : null;

    const resolvedVersionName =
      nativeRecord?.versionName && nativeRecord.versionName !== '0.0.0'
        ? nativeRecord.versionName
        : runningAppRecord?.versionName && runningAppRecord.versionName !== '0.0.0'
          ? runningAppRecord.versionName
          : bundled.versionName;

    if (
      resolvedVersionCode === null &&
      normalizeVersionLabel(resolvedVersionName) ===
        normalizeVersionLabel(bundled.versionName)
    ) {
      resolvedVersionCode = bundled.installedVersionCode;
    }

    return {
      packageId,
      versionName: resolvedVersionName,
      installedVersionCode: resolvedVersionCode,
    };
  }

  return bundled;
}

/**
 * Returns true when a newer ArtDock release build is available in the
 * registry compared to the currently installed ArtDock build.
 */
export function hasSelfAppUpdate(
  selfAppEntry: RegistryApp | null,
  selfInstalledRecord: InstalledAppRecord,
): boolean {
  if (!selfAppEntry) {
    return false;
  }
  return (
    resolveAppAction(selfAppEntry, {
      [selfAppEntry.id]: selfInstalledRecord,
    }) === 'update'
  );
}

/**
 * Returns `true` when an entry is private or restricted to the internal
 * developer channel and therefore hidden unless Developer Mode is enabled.
 */
export function isPrivateApp(app: RegistryApp): boolean {
  return app.visibility === 'private' || app.channel === 'internal';
}

/**
 * Returns the monochrome badge label for private/internal apps, or `null`
 * for public catalog entries.
 */
export function getPrivateAppBadgeLabel(
  app: RegistryApp,
): 'PRIVATE' | 'INTERNAL' | null {
  if (app.visibility === 'private') {
    return 'PRIVATE';
  }
  if (app.channel === 'internal') {
    return 'INTERNAL';
  }
  return null;
}

/**
 * Filters registry entries for visibility:
 * - Private/internal apps are hidden whenever Developer Mode is off.
 * - Beta-channel apps are hidden when `includeBeta` is off unless already installed.
 */
export function filterVisibleCatalogApps(
  catalogApps: RegistryApp[],
  installedApps: InstalledAppsMap,
  includeBeta: boolean,
  developerModeEnabled: boolean = false,
): RegistryApp[] {
  return catalogApps.filter((app) => {
    if (isPrivateApp(app) && !developerModeEnabled) {
      return false;
    }
    if (!includeBeta && app.channel === 'beta' && !installedApps[app.id]) {
      return false;
    }
    return true;
  });
}

/**
 * Loads the initial registry on app startup from local cache when available,
 * falling back to `MOCK_REGISTRY` before the first live sync finishes.
 */
export async function loadInitialRegistry(): Promise<RegistrySyncResult> {
  const cached = await loadCachedRegistry();
  const registry = cached ? cached.registry : MOCK_REGISTRY;
  const lastSyncedAt = cached ? cached.cachedAt : MOCK_REGISTRY.lastUpdated;
  const { catalogApps, selfAppEntry } = partitionRegistryApps(registry.apps);

  return {
    registry,
    catalogApps,
    selfAppEntry,
    status: 'cached',
    lastSyncedAt,
  };
}

function classifySyncError(error: unknown): string {
  if (error instanceof SyntaxError) {
    return 'Gagal parse JSON dari server registry.';
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return 'Koneksi ke GitHub habis waktu (timeout).';
    }
    const lower = error.message.toLowerCase();
    if (
      lower.includes('network request failed') ||
      lower.includes('failed to fetch') ||
      lower.includes('enotfound') ||
      lower.includes('network')
    ) {
      return 'Gagal jaringan: tidak dapat menjangkau GitHub.';
    }
    return error.message;
  }
  return 'Tidak dapat terhubung ke server registry.';
}

/**
 * Fetches `artdock-registry.json` from `REGISTRY_URL` with an anti-cache
 * timestamp, filters valid entries resiliently, saves successful responses to
 * local cache, and classifies errors cleanly for offline diagnostics.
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
      throw new Error(`Server registry mengembalikan HTTP ${response.status}.`);
    }

    let parsedJson: unknown;
    try {
      parsedJson = await response.json();
    } catch {
      throw new SyntaxError('Respons bukan JSON yang valid.');
    }

    const normalizedRegistry = parseAndNormalizeRegistry(parsedJson);
    const syncedAt = new Date().toISOString();
    const { catalogApps, selfAppEntry } = partitionRegistryApps(
      normalizedRegistry.apps,
    );

    await saveCachedRegistry({
      registry: normalizedRegistry,
      cachedAt: syncedAt,
    });

    return {
      registry: normalizedRegistry,
      catalogApps,
      selfAppEntry,
      status: 'synced',
      lastSyncedAt: syncedAt,
      noticeMessage: 'Daftar aplikasi berhasil diperbarui.',
    };
  } catch (error) {
    const reason = classifySyncError(error);

    const cached = await loadCachedRegistry();
    const fallbackRegistry = cached ? cached.registry : MOCK_REGISTRY;
    const lastSyncedAt = cached ? cached.cachedAt : MOCK_REGISTRY.lastUpdated;
    const { catalogApps, selfAppEntry } = partitionRegistryApps(
      fallbackRegistry.apps,
    );

    return {
      registry: fallbackRegistry,
      catalogApps,
      selfAppEntry,
      status: 'offline',
      lastSyncedAt,
      errorMessage: reason,
      noticeMessage: `Offline (${reason})`,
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
 * Formats a sync timestamp into a concise relative/clock label
 * such as `"Baru saja"`, `"5m lalu"`, or `"18:52"`.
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
    return `${diffMinutes}m lalu`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}j lalu`;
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
