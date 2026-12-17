import * as FileSystem from 'expo-file-system/legacy';
import type {
  ArtDockPreferences,
  CachedRegistryPayload,
} from '../types/registry';

/**
 * Fixed production registry manifest endpoint for ArtDock.
 */
export const REGISTRY_URL =
  'https://raw.githubusercontent.com/abVshel/artdock-registry/main/artdock-registry.json';

const REGISTRY_CACHE_FILENAME = 'artdock-registry-cache.json';
const PREFERENCES_FILENAME = 'artdock-preferences.json';

export const DEFAULT_PREFERENCES: ArtDockPreferences = {
  autoCheckUpdatesOnLaunch: true,
  includeBeta: false,
  developerModeEnabled: false,
  developerMenuUnlocked: false,
};

function getDocumentFileUri(fileName: string): string | null {
  const dir = FileSystem.documentDirectory;
  if (!dir) {
    return null;
  }
  const normalized = dir.endsWith('/') ? dir : `${dir}/`;
  return `${normalized}${fileName}`;
}

export async function readJsonStorage<T>(fileName: string): Promise<T | null> {
  const fileUri = getDocumentFileUri(fileName);
  if (fileUri) {
    try {
      const info = await FileSystem.getInfoAsync(fileUri);
      if (!info.exists) {
        return null;
      }
      const raw = await FileSystem.readAsStringAsync(fileUri);
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  // Web fallback when native documentDirectory is unavailable.
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const raw = globalThis.localStorage.getItem(fileName);
      return raw ? (JSON.parse(raw) as T) : null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function writeJsonStorage<T>(fileName: string, data: T): Promise<void> {
  const serialized = JSON.stringify(data, null, 2);
  const fileUri = getDocumentFileUri(fileName);
  if (fileUri) {
    await FileSystem.writeAsStringAsync(fileUri, serialized);
    return;
  }

  if (typeof globalThis.localStorage !== 'undefined') {
    globalThis.localStorage.setItem(fileName, serialized);
  }
}

/**
 * Loads consumer preferences, defaulting to automatic update checks enabled.
 */
export async function loadPreferences(): Promise<ArtDockPreferences> {
  const stored = await readJsonStorage<Partial<ArtDockPreferences>>(
    PREFERENCES_FILENAME,
  );
  const developerModeEnabled =
    typeof stored?.developerModeEnabled === 'boolean'
      ? stored.developerModeEnabled
      : DEFAULT_PREFERENCES.developerModeEnabled;

  return {
    autoCheckUpdatesOnLaunch:
      typeof stored?.autoCheckUpdatesOnLaunch === 'boolean'
        ? stored.autoCheckUpdatesOnLaunch
        : DEFAULT_PREFERENCES.autoCheckUpdatesOnLaunch,
    includeBeta:
      typeof stored?.includeBeta === 'boolean'
        ? stored.includeBeta
        : DEFAULT_PREFERENCES.includeBeta,
    developerModeEnabled,
    developerMenuUnlocked:
      typeof stored?.developerMenuUnlocked === 'boolean'
        ? stored.developerMenuUnlocked || developerModeEnabled
        : developerModeEnabled,
  };
}

/**
 * Persists user preferences locally in `FileSystem.documentDirectory`.
 */
export async function savePreferences(
  preferences: ArtDockPreferences,
): Promise<ArtDockPreferences> {
  await writeJsonStorage(PREFERENCES_FILENAME, preferences);
  return preferences;
}

/**
 * Reads the cached remote registry JSON from `documentDirectory/artdock-registry-cache.json`.
 */
export async function loadCachedRegistry(): Promise<CachedRegistryPayload | null> {
  const payload = await readJsonStorage<CachedRegistryPayload>(
    REGISTRY_CACHE_FILENAME,
  );
  if (!payload || !payload.registry || !Array.isArray(payload.registry.apps)) {
    return null;
  }
  return payload;
}

/**
 * Persists a freshly fetched registry manifest into `documentDirectory/artdock-registry-cache.json`.
 */
export async function saveCachedRegistry(
  payload: CachedRegistryPayload,
): Promise<void> {
  await writeJsonStorage(REGISTRY_CACHE_FILENAME, payload);
}
