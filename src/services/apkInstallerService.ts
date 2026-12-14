import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import appConfig from '../../app.json';
import type { RegistryApp } from '../types/registry';

export type DownloadProgressHandler = (progress: number) => void;

export type ApkInstallErrorCode =
  | 'UNSUPPORTED_PLATFORM'
  | 'CACHE_UNAVAILABLE'
  | 'DOWNLOAD_FAILED'
  | 'PERMISSION_DENIED'
  | 'INSTALLER_FAILED';

export interface ApkCacheStats {
  fileCount: number;
  totalBytes: number;
  fileNames: string[];
}

export interface ApkCacheCleanupResult {
  deletedCount: number;
  freedBytes: number;
}

/**
 * Typed error representing failures across APK download, URI conversion,
 * or Android system PackageInstaller invocation.
 */
export class ApkInstallError extends Error {
  readonly code: ApkInstallErrorCode;

  constructor(message: string, code: ApkInstallErrorCode) {
    super(message);
    this.name = 'ApkInstallError';
    this.code = code;
  }
}

function getNormalizedCacheDir(): string | null {
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) {
    return null;
  }
  return cacheDir.endsWith('/') ? cacheDir : `${cacheDir}/`;
}

function buildCacheApkUri(app: RegistryApp): string {
  const cacheDir = getNormalizedCacheDir();
  if (!cacheDir) {
    throw new ApkInstallError(
      'Direktori cache perangkat tidak tersedia untuk menyimpan file APK.',
      'CACHE_UNAVAILABLE',
    );
  }
  const safePackage = app.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${cacheDir}${safePackage}-b${app.buildNumber}.apk`;
}

function normalizeDownloadProgress(
  totalBytesWritten: number,
  totalBytesExpectedToWrite: number,
): number {
  if (totalBytesExpectedToWrite <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, totalBytesWritten / totalBytesExpectedToWrite));
}

function classifyInstallerError(error: unknown): ApkInstallError {
  if (error instanceof ApkInstallError) {
    return error;
  }

  const rawMessage =
    error instanceof Error ? error.message : String(error ?? '');
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('request_install_packages') ||
    lower.includes('unknown') ||
    lower.includes('permission') ||
    lower.includes('securityexception') ||
    lower.includes('not allowed')
  ) {
    return new ApkInstallError(
      'Izin "Install unknown apps" belum diaktifkan untuk ArtDock. Aktifkan di Pengaturan Android lalu coba lagi.',
      'PERMISSION_DENIED',
    );
  }

  if (lower.includes('fileuriexposed')) {
    return new ApkInstallError(
      'Konfigurasi FileProvider tidak valid untuk membagikan file APK ke installer sistem.',
      'INSTALLER_FAILED',
    );
  }

  return new ApkInstallError(
    rawMessage || 'Gagal membuka installer paket Android.',
    'INSTALLER_FAILED',
  );
}

/**
 * Formats byte counts into a compact readable size label (e.g. `24.5 MB`).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const decimals = unitIndex === 0 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

/**
 * Inspects cached `.apk` files inside `FileSystem.cacheDirectory` and returns
 * their count and aggregate size.
 */
export async function getApkCacheStats(): Promise<ApkCacheStats> {
  const cacheDir = getNormalizedCacheDir();
  if (!cacheDir) {
    return { fileCount: 0, totalBytes: 0, fileNames: [] };
  }

  try {
    const entries = await FileSystem.readDirectoryAsync(cacheDir);
    const apkNames = entries.filter((name) =>
      name.toLowerCase().endsWith('.apk'),
    );

    let totalBytes = 0;
    await Promise.all(
      apkNames.map(async (name) => {
        const info = await FileSystem.getInfoAsync(`${cacheDir}${name}`);
        if (info.exists && !info.isDirectory && typeof info.size === 'number') {
          totalBytes += info.size;
        }
      }),
    );

    return {
      fileCount: apkNames.length,
      totalBytes,
      fileNames: apkNames,
    };
  } catch {
    return { fileCount: 0, totalBytes: 0, fileNames: [] };
  }
}

/**
 * Removes cached `.apk` files from `FileSystem.cacheDirectory` to reclaim
 * device storage before new downloads or on manual cleanup.
 */
export async function clearApkCache(): Promise<ApkCacheCleanupResult> {
  const cacheDir = getNormalizedCacheDir();
  if (!cacheDir) {
    return { deletedCount: 0, freedBytes: 0 };
  }

  try {
    const stats = await getApkCacheStats();
    await Promise.all(
      stats.fileNames.map((name) =>
        FileSystem.deleteAsync(`${cacheDir}${name}`, {
          idempotent: true,
        }).catch(() => undefined),
      ),
    );

    return {
      deletedCount: stats.fileCount,
      freedBytes: stats.totalBytes,
    };
  } catch {
    return { deletedCount: 0, freedBytes: 0 };
  }
}

/**
 * Opens Android's "Install unknown apps" settings screen for ArtDock.
 */
export async function openUnknownAppsSettings(
  packageName = appConfig.expo.android.package,
): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.MANAGE_UNKNOWN_APP_SOURCES,
      { data: `package:${packageName}` },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Cleans stale cached `.apk` files, downloads the target `.apk` into
 * `FileSystem.cacheDirectory`, reports progress from `0` to `1`, converts the
 * path into a `content://` URI, and launches the Android system package installer.
 */
export async function downloadAndInstallApk(
  app: RegistryApp,
  onProgress?: DownloadProgressHandler,
  onInstallerOpening?: () => void,
): Promise<IntentLauncher.IntentLauncherResult> {
  if (Platform.OS !== 'android') {
    throw new ApkInstallError(
      'Instalasi APK langsung hanya didukung pada perangkat Android.',
      'UNSUPPORTED_PLATFORM',
    );
  }

  const localApkUri = buildCacheApkUri(app);
  onProgress?.(0);

  // Remove stale APK installers from cache before downloading a fresh package.
  await clearApkCache();

  let downloadedUri: string;
  try {
    const downloadResumable = FileSystem.createDownloadResumable(
      app.apkUrl,
      localApkUri,
      {},
      ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
        onProgress?.(
          normalizeDownloadProgress(
            totalBytesWritten,
            totalBytesExpectedToWrite,
          ),
        );
      },
    );

    const downloadResult = await downloadResumable.downloadAsync();
    if (
      !downloadResult ||
      downloadResult.status < 200 ||
      downloadResult.status >= 300
    ) {
      await FileSystem.deleteAsync(localApkUri, { idempotent: true }).catch(
        () => undefined,
      );
      const statusSuffix = downloadResult?.status
        ? ` (HTTP ${downloadResult.status})`
        : '';
      throw new ApkInstallError(
        `Gagal mengunduh file APK${statusSuffix}. Pastikan URL rilis tersedia.`,
        'DOWNLOAD_FAILED',
      );
    }

    downloadedUri = downloadResult.uri;
    onProgress?.(1);
  } catch (error) {
    if (error instanceof ApkInstallError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : 'Kesalahan jaringan';
    throw new ApkInstallError(
      `Unduhan APK gagal: ${detail}`,
      'DOWNLOAD_FAILED',
    );
  }

  try {
    onInstallerOpening?.();
    const contentUri = await FileSystem.getContentUriAsync(downloadedUri);
    return await IntentLauncher.startActivityAsync(
      'android.intent.action.VIEW',
      {
        data: contentUri,
        flags: 1,
        type: 'application/vnd.android.package-archive',
      },
    );
  } catch (error) {
    throw classifyInstallerError(error);
  }
}
