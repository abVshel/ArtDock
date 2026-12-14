import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export interface InstalledAppInfo {
  installed: boolean;
  versionName?: string;
  versionCode?: number;
}

interface RawInstalledAppInfo {
  installed?: unknown;
  versionName?: unknown;
  versionCode?: unknown;
}

interface AndroidPackageBridgeNativeModule {
  getInstalledAppInfo(packageName: string): Promise<RawInstalledAppInfo>;
  launchApp(packageName: string): Promise<boolean>;
  canRequestPackageInstalls(): Promise<boolean>;
}

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<AndroidPackageBridgeNativeModule>(
        'AndroidPackageBridge',
      )
    : null;

function parseNumericVersionCode(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }
  return undefined;
}

/**
 * Returns true when running inside a native Android build that includes the
 * `AndroidPackageBridge` module (false on Expo Go, iOS, or Web).
 */
export function isNativePackageBridgeAvailable(): boolean {
  return nativeModule !== null;
}

/**
 * Queries Android's `PackageManager` for an installed package's version info.
 * Gracefully falls back to `{ installed: false }` on non-native environments.
 */
export async function getInstalledAppInfo(
  packageName: string,
): Promise<InstalledAppInfo> {
  if (!nativeModule || !packageName.trim()) {
    return { installed: false };
  }

  try {
    const raw = await nativeModule.getInstalledAppInfo(packageName);
    if (!raw || raw.installed !== true) {
      return { installed: false };
    }

    const versionName =
      typeof raw.versionName === 'string' && raw.versionName.trim().length > 0
        ? raw.versionName.trim()
        : undefined;
    const versionCode = parseNumericVersionCode(raw.versionCode);

    return {
      installed: true,
      versionName,
      versionCode,
    };
  } catch {
    return { installed: false };
  }
}

/**
 * Launches a target Android application using its package launch intent.
 * Gracefully returns `false` when unavailable or if the app cannot be opened.
 */
export async function launchApp(packageName: string): Promise<boolean> {
  if (!nativeModule || !packageName.trim()) {
    return false;
  }

  try {
    return await nativeModule.launchApp(packageName);
  } catch {
    return false;
  }
}

/**
 * Checks whether the Android system "Install unknown apps" permission is granted
 * for ArtDock. Returns `null` when unavailable (Expo Go, iOS, or Web).
 */
export async function canRequestPackageInstalls(): Promise<boolean | null> {
  if (!nativeModule?.canRequestPackageInstalls) {
    return null;
  }

  try {
    return await nativeModule.canRequestPackageInstalls();
  } catch {
    return null;
  }
}
