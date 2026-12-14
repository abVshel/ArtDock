import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export interface InstalledAppInfo {
  installed: boolean;
  versionName?: string;
  versionCode?: number;
}

interface AndroidPackageBridgeNativeModule {
  getInstalledAppInfo(packageName: string): Promise<InstalledAppInfo>;
  launchApp(packageName: string): Promise<boolean>;
  canRequestPackageInstalls(): Promise<boolean>;
}

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<AndroidPackageBridgeNativeModule>(
        'AndroidPackageBridge',
      )
    : null;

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
    return await nativeModule.getInstalledAppInfo(packageName);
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
