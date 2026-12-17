import * as BackgroundFetch from 'expo-background-fetch';
import * as FileSystem from 'expo-file-system/legacy';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import {
  fetchInstalledAppsMap,
  fetchSelfInstalledRecord,
  filterVisibleCatalogApps,
  hasSelfAppUpdate,
  resolveAppAction,
  syncRegistryManifest,
} from './registryService';
import { loadPreferences } from './storageService';
import { RegistryApp } from '../types/registry';

export const BACKGROUND_UPDATE_TASK_NAME = 'ARTDOCK_BACKGROUND_UPDATE_CHECK';
export const UPDATE_NOTIFICATION_CHANNEL_ID = 'artdock-updates';
const NOTIFIED_BUILDS_FILENAME = 'artdock-notified-builds.json';
const BACKGROUND_FETCH_INTERVAL_SECONDS = 6 * 60 * 60;

type NotifiedBuildsMap = Record<string, number>;

interface PendingNotificationApp {
  id: string;
  name: string;
  version: string;
  buildNumber: number;
  isSelfApp: boolean;
}

let notificationHandlerConfigured = false;
let initializationPromise: Promise<void> | null = null;

function isSupportedMobilePlatform(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

function getNotifiedBuildsPath(): string | null {
  if (!FileSystem.documentDirectory) {
    return null;
  }
  return `${FileSystem.documentDirectory}${NOTIFIED_BUILDS_FILENAME}`;
}

async function loadNotifiedBuilds(): Promise<NotifiedBuildsMap> {
  const path = getNotifiedBuildsPath();
  if (!path) {
    return {};
  }

  try {
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) {
      return {};
    }
    const raw = await FileSystem.readAsStringAsync(path);
    if (!raw.trim()) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }

    const sanitized: NotifiedBuildsMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        sanitized[key] = value;
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

async function saveNotifiedBuilds(map: NotifiedBuildsMap): Promise<void> {
  const path = getNotifiedBuildsPath();
  if (!path) {
    return;
  }

  try {
    await FileSystem.writeAsStringAsync(path, JSON.stringify(map));
  } catch (error) {
    console.warn('[ArtDockBackground] Failed to persist notified builds:', error);
  }
}

async function ensureNotificationChannelAsync(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }

  try {
    await Notifications.setNotificationChannelAsync(
      UPDATE_NOTIFICATION_CHANNEL_ID,
      {
        name: 'Pembaruan Aplikasi',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200],
        lightColor: '#111317',
      },
    );
  } catch (error) {
    console.warn('[ArtDockBackground] Failed to configure notification channel:', error);
  }
}

function configureNotificationHandler(): void {
  if (notificationHandlerConfigured || !isSupportedMobilePlatform()) {
    return;
  }

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    notificationHandlerConfigured = true;
  } catch (error) {
    console.warn('[ArtDockBackground] Failed to set notification handler:', error);
  }
}

async function hasGrantedNotificationPermission(): Promise<boolean> {
  if (!isSupportedMobilePlatform()) {
    return false;
  }

  try {
    const permissions = await Notifications.getPermissionsAsync();
    return Boolean(permissions.granted);
  } catch {
    return false;
  }
}

async function requestNotificationPermissionIfUndetermined(): Promise<boolean> {
  if (!isSupportedMobilePlatform()) {
    return false;
  }

  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      return true;
    }

    if (current.status === 'undetermined' && current.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      return Boolean(requested.granted);
    }

    return false;
  } catch (error) {
    console.warn('[ArtDockBackground] Notification permission check unavailable:', error);
    return false;
  }
}

async function notifyPendingUpdates(
  updates: PendingNotificationApp[],
): Promise<void> {
  if (updates.length === 0) {
    return;
  }

  const allowed = await hasGrantedNotificationPermission();
  if (!allowed) {
    return;
  }

  await ensureNotificationChannelAsync();

  const first = updates[0];
  const title =
    updates.length === 1
      ? `Pembaruan ${first.name} Tersedia`
      : `${updates.length} Pembaruan Aplikasi Tersedia`;

  const body =
    updates.length === 1
      ? `Versi v${first.version} (Build ${first.buildNumber}) siap dipasang di ArtDock.`
      : `${updates
          .slice(0, 3)
          .map((item) => `${item.name} v${item.version}`)
          .join(', ')}${updates.length > 3 ? ` dan ${updates.length - 3} lainnya` : ''} siap diperbarui.`;

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data: {
        source: 'artdock-background-check',
        appIds: updates.map((item) => item.id),
      },
    },
    trigger:
      Platform.OS === 'android'
        ? { channelId: UPDATE_NOTIFICATION_CHANNEL_ID }
        : null,
  });
}

function toPendingUpdate(
  app: RegistryApp,
  isSelfApp: boolean,
): PendingNotificationApp {
  return {
    id: app.id,
    name: app.name,
    version: app.version,
    buildNumber: app.buildNumber,
    isSelfApp,
  };
}

/**
 * Checks the live registry for updates to installed apps or ArtDock itself
 * and schedules a deduplicated local notification when new builds appear.
 */
export async function checkAndNotifyBackgroundUpdates(): Promise<BackgroundFetch.BackgroundFetchResult> {
  if (!isSupportedMobilePlatform()) {
    return BackgroundFetch.BackgroundFetchResult.NoData;
  }

  try {
    const syncResult = await syncRegistryManifest();
    if (syncResult.status === 'offline') {
      return BackgroundFetch.BackgroundFetchResult.Failed;
    }

    const [preferences, installedApps, selfInstalled, notifiedBuilds] =
      await Promise.all([
        loadPreferences(),
        fetchInstalledAppsMap(syncResult.catalogApps),
        fetchSelfInstalledRecord(),
        loadNotifiedBuilds(),
      ]);

    const visibleApps = filterVisibleCatalogApps(
      syncResult.catalogApps,
      installedApps,
      preferences.includeBeta,
      preferences.developerModeEnabled,
    );

    const pendingUpdates: PendingNotificationApp[] = [];

    for (const app of visibleApps) {
      if (resolveAppAction(app, installedApps) === 'update') {
        const lastNotifiedBuild = notifiedBuilds[app.id] ?? 0;
        if (app.buildNumber > lastNotifiedBuild) {
          pendingUpdates.push(toPendingUpdate(app, false));
        }
      }
    }

    if (
      syncResult.selfAppEntry &&
      hasSelfAppUpdate(syncResult.selfAppEntry, selfInstalled)
    ) {
      const selfApp = syncResult.selfAppEntry;
      const lastNotifiedBuild = notifiedBuilds[selfApp.id] ?? 0;
      if (selfApp.buildNumber > lastNotifiedBuild) {
        pendingUpdates.push(toPendingUpdate(selfApp, true));
      }
    }

    if (pendingUpdates.length === 0) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    await notifyPendingUpdates(pendingUpdates);

    const nextNotifiedBuilds: NotifiedBuildsMap = { ...notifiedBuilds };
    for (const item of pendingUpdates) {
      nextNotifiedBuilds[item.id] = item.buildNumber;
    }
    await saveNotifiedBuilds(nextNotifiedBuilds);

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch (error) {
    console.warn('[ArtDockBackground] Background update check failed:', error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
}

function ensureBackgroundTaskDefined(): void {
  if (!isSupportedMobilePlatform()) {
    return;
  }

  try {
    if (!TaskManager.isTaskDefined(BACKGROUND_UPDATE_TASK_NAME)) {
      TaskManager.defineTask(BACKGROUND_UPDATE_TASK_NAME, async () => {
        return checkAndNotifyBackgroundUpdates();
      });
    }
  } catch (error) {
    console.warn('[ArtDockBackground] Could not define background task:', error);
  }
}

// Register background task at module load time as required by expo-task-manager.
ensureBackgroundTaskDefined();

/**
 * Initializes local notification channel/permissions and registers periodic
 * background update checks, failing safely on Expo Go or unsupported platforms.
 */
export async function initializeBackgroundUpdateNotifications(): Promise<void> {
  if (!isSupportedMobilePlatform()) {
    return;
  }

  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    configureNotificationHandler();
    await ensureNotificationChannelAsync();
    await requestNotificationPermissionIfUndetermined();

    try {
      const taskManagerAvailable = await TaskManager.isAvailableAsync();
      if (!taskManagerAvailable) {
        return;
      }

      const fetchStatus = await BackgroundFetch.getStatusAsync();
      if (
        fetchStatus === BackgroundFetch.BackgroundFetchStatus.Denied ||
        fetchStatus === BackgroundFetch.BackgroundFetchStatus.Restricted
      ) {
        return;
      }

      const isRegistered = await TaskManager.isTaskRegisteredAsync(
        BACKGROUND_UPDATE_TASK_NAME,
      );
      if (!isRegistered) {
        await BackgroundFetch.registerTaskAsync(BACKGROUND_UPDATE_TASK_NAME, {
          minimumInterval: BACKGROUND_FETCH_INTERVAL_SECONDS,
          stopOnTerminate: false,
          startOnBoot: true,
        });
      }
    } catch (error) {
      console.warn(
        '[ArtDockBackground] Background fetch unavailable in current runtime:',
        error,
      );
    }
  })().finally(() => {
    initializationPromise = null;
  });

  return initializationPromise;
}
