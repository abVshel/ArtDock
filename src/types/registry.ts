/**
 * Release channel status for an application listed in `artdock-registry.json`.
 */
export type AppStatus = 'development' | 'beta' | 'stable' | 'production';

export type AppReleaseChannel = 'stable' | 'beta' | 'internal';

export type AppVisibility = 'public' | 'private';

export interface RegistryAnnouncement {
  message: string;
  active?: boolean;
}

/**
 * Schema for a single application entry in `artdock-registry.json`.
 */
export interface RegistryApp {
  /** Android package name of the target application (e.g. `com.jejak.retroapp`). */
  id: string;
  /** Display name of the application. */
  name: string;
  /** Short summary describing the application's purpose. */
  description: string;
  /** Semantic versioning string (e.g. `1.0.0`). */
  version: string;
  /** Monotonically increasing Android build number. */
  buildNumber: number;
  /** Current release channel status. */
  status: AppStatus;
  /** GitHub repository URL. */
  repoUrl: string;
  /** Direct download URL for the installable `.apk` artifact. */
  apkUrl: string;
  /** Direct URL to the application icon asset. */
  iconUrl: string;
  /** Optional consumer-friendly summary points of new features. */
  whatsNew?: string[] | string;
  /** Release notes / changelog text for the current build. */
  changelog: string;
  /** ISO-8601 timestamp string indicating the latest release update. */
  screenshots?: string[];
  fileSizeBytes?: number;
  sha256?: string;
  channel?: AppReleaseChannel;
  visibility?: AppVisibility;
  passcodeHash?: string;
  updatedAt: string;
}

export type AppEntry = RegistryApp;

/**
 * Root structure of the central `artdock-registry.json` manifest.
 */
export interface ArtDockRegistry {
  schemaVersion: number;
  registryName: string;
  sourceRepo: string;
  lastUpdated: string;
  announcement?: RegistryAnnouncement | null;
  apps: RegistryApp[];
}

/**
 * Dynamic primary action computed by comparing registry build against device state.
 */
export type AppInstallAction = 'install' | 'update' | 'open';

/**
 * Horizontal filter tabs shown on the main dashboard.
 */
export type AppFilterTab = 'all' | 'installed' | 'updates';

/**
 * Locally installed metadata tracked per Android package ID.
 */
export interface InstalledAppRecord {
  packageId: string;
  versionName: string;
  installedVersionCode: number | null;
}

export type InstalledAppsMap = Record<string, InstalledAppRecord>;

/**
 * Synchronization lifecycle state for the remote GitHub/Registry manifest.
 */
export type RegistrySyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'cached'
  | 'offline'
  | 'error';

export interface RegistrySyncState {
  status: RegistrySyncStatus;
  lastSyncedAt: string | null;
  errorMessage?: string;
}

export interface ArtDockPreferences {
  autoCheckUpdatesOnLaunch: boolean;
  includeBeta: boolean;
  developerModeEnabled: boolean;
  developerMenuUnlocked: boolean;
}

export interface CachedRegistryPayload {
  registry: ArtDockRegistry;
  cachedAt: string;
}

export type AppInstallPhase = 'downloading' | 'installing';

export interface AppInstallProgress {
  appId: string;
  phase: AppInstallPhase;
  /** Normalized progress in range `0..1`. */
  progress: number;
  bytesWritten?: number;
  totalBytesExpected?: number;
}
