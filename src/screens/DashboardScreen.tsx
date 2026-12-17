import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCard } from '../components/AppCard';
import { AppDetailSheet } from '../components/AppDetailSheet';
import { NeumorphicBox, NeumorphicButton } from '../components/Neumorphic';
import { PasscodePromptModal } from '../components/PasscodePromptModal';
import { SettingsModal } from '../components/SettingsModal';
import { StationHeader } from '../components/StationHeader';
import {
  COLORS,
  RADII,
  SPACING,
} from '../theme/theme';
import {
  canRequestPackageInstalls,
  isNativePackageBridgeAvailable,
  launchApp,
} from '../services/androidPackageBridge';
import {
  ApkInstallError,
  downloadAndInstallApk,
  formatBytes,
  openUnknownAppsSettings,
} from '../services/apkInstallerService';
import {
  isAppPasscodeUnlocked,
  lockDeveloperSession,
  verifyAppPasscode,
} from '../services/developerSecurityService';
import {
  ARTDOCK_PACKAGE_ID,
  fetchInstalledAppsMap,
  fetchSelfInstalledRecord,
  fetchSingleInstalledAppRecord,
  filterVisibleCatalogApps,
  formatRelativeSyncTime,
  getBundledSelfAppRecord,
  hasSelfAppUpdate,
  isPrivateApp,
  isSelfArtDockApp,
  loadInitialRegistry,
  openExternalUrl,
  resolveAppAction,
  syncRegistryManifest,
} from '../services/registryService';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '../services/storageService';
import { initializeBackgroundUpdateNotifications } from '../services/backgroundUpdateService';
import type {
  AppFilterTab,
  AppInstallAction,
  AppInstallProgress,
  ArtDockPreferences,
  InstalledAppRecord,
  InstalledAppsMap,
  RegistryAnnouncement,
  RegistryApp,
  RegistrySyncState,
} from '../types/registry';

const POST_INSTALL_POLL_INTERVAL_MS = 1500;
const POST_INSTALL_POLL_MAX_DURATION_MS = 45000;

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface FeedbackBannerState {
  message: string;
  tone: 'accent' | 'warning';
  actionLabel?: string;
  onPressAction?: () => void;
}

function CardSeparator() {
  return <View style={styles.cardSeparator} />;
}

function formatCatalogSyncLabel(syncState: RegistrySyncState): string {
  if (!syncState.lastSyncedAt) {
    return syncState.status === 'syncing'
      ? 'Memeriksa pembaruan...'
      : 'Belum diperbarui';
  }
  const relative = formatRelativeSyncTime(syncState.lastSyncedAt);
  const normalized = relative.charAt(0).toLowerCase() + relative.slice(1);
  return `Diperbarui ${normalized}`;
}

/**
 * Main ArtDock consumer dashboard with automatic background sync,
 * segmented filter pills, sleek app cards, and app detail sheet.
 */
export function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const [preferences, setPreferences] =
    useState<ArtDockPreferences>(DEFAULT_PREFERENCES);
  const [apps, setApps] = useState<RegistryApp[]>([]);
  const [selfAppEntry, setSelfAppEntry] = useState<RegistryApp | null>(null);
  const [announcement, setAnnouncement] =
    useState<RegistryAnnouncement | null>(null);
  const [dismissedAnnouncementMessage, setDismissedAnnouncementMessage] =
    useState<string | null>(null);
  const [installedApps, setInstalledApps] = useState<InstalledAppsMap>({});
  const [selfInstalledRecord, setSelfInstalledRecord] =
    useState<InstalledAppRecord>(getBundledSelfAppRecord);
  const [activeFilter, setActiveFilter] = useState<AppFilterTab>('all');
  const [installPermissionGranted, setInstallPermissionGranted] = useState<
    boolean | null
  >(null);
  const [syncState, setSyncState] = useState<RegistrySyncState>({
    status: 'idle',
    lastSyncedAt: null,
  });
  const [installProgress, setInstallProgress] =
    useState<AppInstallProgress | null>(null);
  const [selfUpdateError, setSelfUpdateError] = useState<string | null>(null);
  const [selectedDetailApp, setSelectedDetailApp] =
    useState<RegistryApp | null>(null);
  const [pendingAppChallenge, setPendingAppChallenge] = useState<{
    app: RegistryApp;
    intent: 'detail' | 'action';
    action?: AppInstallAction;
  } | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBannerState | null>(null);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rescanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const postInstallPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const postInstallSessionRef = useRef<{
    app: RegistryApp;
    previousRecord: InstalledAppRecord | null;
    startedAt: number;
  } | null>(null);
  const appsRef = useRef<RegistryApp[]>(apps);
  const selfAppEntryRef = useRef<RegistryApp | null>(selfAppEntry);
  const installedAppsRef = useRef<InstalledAppsMap>(installedApps);
  const selfInstalledRecordRef =
    useRef<InstalledAppRecord>(selfInstalledRecord);
  const preferencesRef = useRef<ArtDockPreferences>(preferences);
  const isSyncingRef = useRef(false);
  const installedCheckSeqRef = useRef(0);
  const nativeBridgeAvailable = isNativePackageBridgeAvailable();

  useEffect(() => {
    appsRef.current = apps;
  }, [apps]);

  useEffect(() => {
    selfAppEntryRef.current = selfAppEntry;
  }, [selfAppEntry]);

  useEffect(() => {
    installedAppsRef.current = installedApps;
  }, [installedApps]);

  useEffect(() => {
    selfInstalledRecordRef.current = selfInstalledRecord;
  }, [selfInstalledRecord]);

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  const stopPostInstallPolling = useCallback(() => {
    if (postInstallPollTimerRef.current) {
      clearInterval(postInstallPollTimerRef.current);
      postInstallPollTimerRef.current = null;
    }
    postInstallSessionRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      if (rescanTimerRef.current) {
        clearTimeout(rescanTimerRef.current);
      }
      stopPostInstallPolling();
    };
  }, [stopPostInstallPolling]);

  const showFeedback = useCallback(
    (
      message: string,
      tone: FeedbackBannerState['tone'] = 'accent',
      options?: Pick<FeedbackBannerState, 'actionLabel' | 'onPressAction'>,
    ) => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      setFeedback({
        message,
        tone,
        actionLabel: options?.actionLabel,
        onPressAction: options?.onPressAction,
      });
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback(null);
      }, 4200);
    },
    [],
  );

  const refreshInstalledApps = useCallback(
    async (
      targetApps: RegistryApp[],
      targetSelfApp: RegistryApp | null = selfAppEntryRef.current,
    ) => {
      const seq = ++installedCheckSeqRef.current;
      const [nextMap, nextSelfRecord] = await Promise.all([
        fetchInstalledAppsMap(targetApps),
        fetchSelfInstalledRecord(targetSelfApp?.id ?? ARTDOCK_PACKAGE_ID),
      ]);
      if (seq === installedCheckSeqRef.current) {
        setInstalledApps(nextMap);
        installedAppsRef.current = nextMap;
        setSelfInstalledRecord(nextSelfRecord);
        selfInstalledRecordRef.current = nextSelfRecord;
      }
    },
    [],
  );

  const refreshInstallPermission = useCallback(async () => {
    const granted = await canRequestPackageInstalls();
    setInstallPermissionGranted(granted);
  }, []);

  const pollPendingInstallOnce = useCallback(async () => {
    const session = postInstallSessionRef.current;
    if (!session) {
      stopPostInstallPolling();
      return;
    }

    if (Date.now() - session.startedAt >= POST_INSTALL_POLL_MAX_DURATION_MS) {
      stopPostInstallPolling();
      return;
    }

    const latestRecord = await fetchSingleInstalledAppRecord(session.app.id);
    if (
      !postInstallSessionRef.current ||
      postInstallSessionRef.current.app.id !== session.app.id
    ) {
      return;
    }

    if (latestRecord) {
      if (isSelfArtDockApp(session.app.id)) {
        setSelfInstalledRecord(latestRecord);
        selfInstalledRecordRef.current = latestRecord;
      } else {
        setInstalledApps((prev) => {
          const next = {
            ...prev,
            [session.app.id]: latestRecord,
          };
          installedAppsRef.current = next;
          return next;
        });
      }

      const targetBuild = Number(session.app.buildNumber);
      const reachedTargetBuild =
        latestRecord.installedVersionCode !== null &&
        Number.isFinite(targetBuild) &&
        latestRecord.installedVersionCode >= targetBuild;

      const versionChangedFromPrevious =
        session.previousRecord !== null &&
        (latestRecord.installedVersionCode !==
          session.previousRecord.installedVersionCode ||
          latestRecord.versionName !== session.previousRecord.versionName);

      if (reachedTargetBuild || versionChangedFromPrevious) {
        stopPostInstallPolling();
        void refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
        if (reachedTargetBuild) {
          showFeedback(
            `${session.app.name} v${latestRecord.versionName} (build ${latestRecord.installedVersionCode}) siap digunakan.`,
          );
        }
      }
    }
  }, [refreshInstalledApps, showFeedback, stopPostInstallPolling]);

  const startPostInstallPolling = useCallback(
    (app: RegistryApp, previousRecord: InstalledAppRecord | null) => {
      stopPostInstallPolling();
      postInstallSessionRef.current = {
        app,
        previousRecord,
        startedAt: Date.now(),
      };
      void pollPendingInstallOnce();
      postInstallPollTimerRef.current = setInterval(() => {
        void pollPendingInstallOnce();
      }, POST_INSTALL_POLL_INTERVAL_MS);
    },
    [pollPendingInstallOnce, stopPostInstallPolling],
  );

  const runSync = useCallback(
    async (showNoticeBanner: boolean) => {
      if (isSyncingRef.current) {
        return;
      }
      isSyncingRef.current = true;
      setSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        errorMessage: undefined,
      }));

      try {
        const result = await syncRegistryManifest();
        setApps(result.catalogApps);
        appsRef.current = result.catalogApps;
        setSelfAppEntry(result.selfAppEntry);
        selfAppEntryRef.current = result.selfAppEntry;
        setAnnouncement(result.registry.announcement ?? null);
        await refreshInstalledApps(result.catalogApps, result.selfAppEntry);

        setSyncState({
          status: result.status,
          lastSyncedAt: result.lastSyncedAt,
          errorMessage: result.errorMessage,
        });

        if (showNoticeBanner && result.noticeMessage) {
          showFeedback(
            result.noticeMessage,
            result.status === 'offline' ? 'warning' : 'accent',
          );
        }
      } finally {
        isSyncingRef.current = false;
      }
    },
    [refreshInstalledApps, showFeedback],
  );

  // Hydrate preferences and cached apps immediately on mount, then auto-sync if enabled.
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const [loadedPrefs, initial] = await Promise.all([
        loadPreferences(),
        loadInitialRegistry(),
      ]);
      if (cancelled) {
        return;
      }

      setPreferences(loadedPrefs);
      preferencesRef.current = loadedPrefs;

      setApps(initial.catalogApps);
      appsRef.current = initial.catalogApps;
      setSelfAppEntry(initial.selfAppEntry);
      selfAppEntryRef.current = initial.selfAppEntry;
      setAnnouncement(initial.registry.announcement ?? null);
      void refreshInstalledApps(initial.catalogApps, initial.selfAppEntry);
      void refreshInstallPermission();
      void initializeBackgroundUpdateNotifications();

      setSyncState({
        status: initial.status,
        lastSyncedAt: initial.lastSyncedAt,
      });

      if (loadedPrefs.autoCheckUpdatesOnLaunch) {
        await runSync(false);
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [refreshInstallPermission, refreshInstalledApps, runSync]);

  // Re-check installed apps, permissions, and background updates when returning to foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
        void refreshInstallPermission();

        if (rescanTimerRef.current) {
          clearTimeout(rescanTimerRef.current);
        }
        rescanTimerRef.current = setTimeout(() => {
          void refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
        }, 1000);

        if (postInstallSessionRef.current) {
          postInstallSessionRef.current.startedAt = Date.now();
          void pollPendingInstallOnce();
        }

        if (preferencesRef.current.autoCheckUpdatesOnLaunch) {
          void runSync(false);
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [
    pollPendingInstallOnce,
    refreshInstallPermission,
    refreshInstalledApps,
    runSync,
  ]);

  const hasSelfUpdate = useMemo(
    () => hasSelfAppUpdate(selfAppEntry, selfInstalledRecord),
    [selfAppEntry, selfInstalledRecord],
  );

  useEffect(() => {
    if (!hasSelfUpdate) {
      setSelfUpdateError(null);
    }
  }, [hasSelfUpdate]);

  const visibleCatalogApps = useMemo(
    () =>
      filterVisibleCatalogApps(
        apps,
        installedApps,
        preferences.includeBeta,
        preferences.developerModeEnabled,
      ),
    [
      apps,
      installedApps,
      preferences.developerModeEnabled,
      preferences.includeBeta,
    ],
  );

  const visibleAnnouncement = useMemo(() => {
    if (
      !announcement?.active ||
      !announcement.message.trim() ||
      dismissedAnnouncementMessage === announcement.message
    ) {
      return null;
    }
    return announcement;
  }, [announcement, dismissedAnnouncementMessage]);

  const filterCounts = useMemo(() => {
    let installed = 0;
    let updates = 0;
    for (const app of visibleCatalogApps) {
      const action = resolveAppAction(app, installedApps);
      if (installedApps[app.id]) {
        installed += 1;
      }
      if (action === 'update') {
        updates += 1;
      }
    }
    return {
      all: visibleCatalogApps.length,
      installed,
      updates,
    };
  }, [installedApps, visibleCatalogApps]);

  const filteredApps = useMemo(() => {
    if (activeFilter === 'installed') {
      return visibleCatalogApps.filter((app) =>
        Boolean(installedApps[app.id]),
      );
    }
    if (activeFilter === 'updates') {
      return visibleCatalogApps.filter(
        (app) => resolveAppAction(app, installedApps) === 'update',
      );
    }
    return visibleCatalogApps;
  }, [activeFilter, installedApps, visibleCatalogApps]);

  const updatePreferences = useCallback(
    async (patch: Partial<ArtDockPreferences>) => {
      const updated = await savePreferences({
        ...preferencesRef.current,
        ...patch,
      });
      setPreferences(updated);
      preferencesRef.current = updated;
    },
    [],
  );

  const handleToggleAutoCheckUpdates = useCallback(
    async (enabled: boolean) => {
      await updatePreferences({ autoCheckUpdatesOnLaunch: enabled });
    },
    [updatePreferences],
  );

  const handleToggleIncludeBeta = useCallback(
    async (enabled: boolean) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      await updatePreferences({ includeBeta: enabled });
    },
    [updatePreferences],
  );

  const handleUnlockDeveloperMenu = useCallback(async () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    await updatePreferences({ developerMenuUnlocked: true });
  }, [updatePreferences]);

  const handleSetDeveloperModeEnabled = useCallback(
    async (enabled: boolean) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      if (!enabled) {
        lockDeveloperSession();
        setPendingAppChallenge(null);
        setSelectedDetailApp((current) =>
          current && isPrivateApp(current) ? null : current,
        );
      }
      await updatePreferences({
        developerModeEnabled: enabled,
        ...(enabled ? { developerMenuUnlocked: true } : {}),
      });
      if (enabled) {
        void refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
      }
    },
    [refreshInstalledApps, updatePreferences],
  );

  const handleSelectFilter = useCallback((nextFilter: AppFilterTab) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveFilter(nextFilter);
  }, []);

  const handleApkCacheCleared = useCallback(
    (deletedCount: number, freedBytes: number) => {
      if (deletedCount > 0) {
        showFeedback(
          `Membersihkan ${deletedCount} file APK (${formatBytes(freedBytes)}).`,
        );
      } else {
        showFeedback('Cache unduhan APK sudah bersih.');
      }
    },
    [showFeedback],
  );

  const executeAppAction = useCallback(
    async (app: RegistryApp, action: AppInstallAction) => {
      if (action === 'open') {
        if (isSelfArtDockApp(app.id)) {
          return;
        }
        const launched = await launchApp(app.id);
        if (!launched) {
          showFeedback(
            nativeBridgeAvailable
              ? `Gagal membuka ${app.name}. Pastikan aplikasi masih terpasang.`
              : 'Peluncuran aplikasi memerlukan build native Android.',
            'warning',
          );
        }
        return;
      }

      const isSelfUpdate = isSelfArtDockApp(app.id);
      const previousRecord = isSelfUpdate
        ? selfInstalledRecordRef.current
        : (installedAppsRef.current[app.id] ?? null);

      if (isSelfUpdate) {
        setSelfUpdateError(null);
      }

      setInstallProgress({
        appId: app.id,
        phase: 'downloading',
        progress: 0,
      });

      try {
        await downloadAndInstallApk(
          app,
          (progress, bytesWritten, totalBytesExpected) => {
            setInstallProgress((prev) =>
              prev && prev.appId === app.id
                ? {
                    ...prev,
                    phase: 'downloading',
                    progress,
                    bytesWritten,
                    totalBytesExpected,
                  }
                : prev,
            );
          },
          () => {
            setInstallProgress({
              appId: app.id,
              phase: 'installing',
              progress: 1,
            });
            startPostInstallPolling(app, previousRecord);
          },
        );

        if (postInstallSessionRef.current?.app.id === app.id) {
          postInstallSessionRef.current.startedAt = Date.now();
        }
        await refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
        await pollPendingInstallOnce();
      } catch (error) {
        stopPostInstallPolling();
        if (error instanceof ApkInstallError && error.code === 'PERMISSION_DENIED') {
          if (isSelfUpdate) {
            setSelfUpdateError(error.message);
            void refreshInstallPermission();
          }
          showFeedback(error.message, 'warning', {
            actionLabel: 'Izinkan',
            onPressAction: () => {
              void openUnknownAppsSettings();
            },
          });
        } else {
          const message =
            error instanceof Error
              ? error.message
              : `Gagal memasang ${app.name}.`;
          if (isSelfUpdate) {
            setSelfUpdateError(message);
          }
          showFeedback(message, 'warning');
        }
      } finally {
        setInstallProgress(null);
      }
    },
    [
      nativeBridgeAvailable,
      pollPendingInstallOnce,
      refreshInstallPermission,
      refreshInstalledApps,
      showFeedback,
      startPostInstallPolling,
      stopPostInstallPolling,
    ],
  );

  const handlePressCard = useCallback((app: RegistryApp) => {
    if (isPrivateApp(app) && !preferencesRef.current.developerModeEnabled) {
      showFeedback('Aktifkan Mode Developer untuk mengakses aplikasi privat.', 'warning');
      return;
    }
    if (app.passcodeHash && !isAppPasscodeUnlocked(app)) {
      setPendingAppChallenge({ app, intent: 'detail' });
      return;
    }
    setSelectedDetailApp(app);
  }, [showFeedback]);

  const handleAppAction = useCallback(
    async (app: RegistryApp, action: AppInstallAction) => {
      if (isPrivateApp(app) && !preferencesRef.current.developerModeEnabled) {
        showFeedback('Aktifkan Mode Developer untuk mengakses aplikasi privat.', 'warning');
        return;
      }
      if (app.passcodeHash && !isAppPasscodeUnlocked(app)) {
        setPendingAppChallenge({ app, intent: 'action', action });
        return;
      }
      await executeAppAction(app, action);
    },
    [executeAppAction, showFeedback],
  );

  const handleAppChallengeSubmit = useCallback(
    async (passcode: string): Promise<string | null> => {
      if (!pendingAppChallenge) {
        return null;
      }
      const { app, intent, action } = pendingAppChallenge;
      const valid = verifyAppPasscode(app, passcode);
      if (!valid) {
        return 'Sandi aplikasi tidak sesuai.';
      }

      setPendingAppChallenge(null);
      if (intent === 'detail') {
        setSelectedDetailApp(app);
      } else {
        await executeAppAction(app, action ?? 'install');
      }
      return null;
    },
    [executeAppAction, pendingAppChallenge],
  );

  const handlePressSelfUpdate = useCallback(
    (app: RegistryApp) => {
      void handleAppAction(app, 'update');
    },
    [handleAppAction],
  );

  const handleRefreshSelfStatus = useCallback(async () => {
    await refreshInstalledApps(appsRef.current, selfAppEntryRef.current);
  }, [refreshInstalledApps]);

  const handleOpenRepo = useCallback(
    async (app: RegistryApp) => {
      const opened = await openExternalUrl(app.repoUrl);
      if (!opened) {
        showFeedback(`Tidak dapat membuka tautan ${app.repoUrl}`, 'warning');
      }
    },
    [showFeedback],
  );

  const renderItem = useCallback(
    ({ item }: { item: RegistryApp }) => {
      const action = resolveAppAction(item, installedApps);
      const cardProgress =
        installProgress && installProgress.appId === item.id
          ? installProgress
          : null;

      return (
        <AppCard
          app={item}
          action={action}
          installProgress={cardProgress}
          isAnyBusy={installProgress !== null}
          onPressCard={handlePressCard}
          onPressAction={handleAppAction}
        />
      );
    },
    [handleAppAction, handlePressCard, installProgress, installedApps],
  );

  const selectedDetailProgress =
    selectedDetailApp &&
    installProgress &&
    installProgress.appId === selectedDetailApp.id
      ? installProgress
      : null;

  const selfInstallProgress =
    installProgress && isSelfArtDockApp(installProgress.appId)
      ? installProgress
      : null;

  const isAnotherInstallBusy =
    installProgress !== null && !isSelfArtDockApp(installProgress.appId);

  const catalogSyncLabel = useMemo(
    () => formatCatalogSyncLabel(syncState),
    [syncState],
  );

  const emptyStateCopy =
    activeFilter === 'updates'
      ? {
          icon: 'checkmark-done-circle-outline' as const,
          title: 'Semua Mutakhir',
          subtitle: 'Semua aplikasi sudah menggunakan versi terbaru.',
        }
      : activeFilter === 'installed'
        ? {
            icon: 'apps-outline' as const,
            title: 'Belum Ada Aplikasi',
            subtitle: 'Aplikasi yang sudah terpasang akan muncul di sini.',
          }
        : {
            icon: 'cloud-offline-outline' as const,
            title: 'Daftar Aplikasi Kosong',
            subtitle: 'Tarik ke bawah untuk memuat ulang daftar.',
          };

  return (
    <View style={styles.screenRoot}>
      <StationHeader
        syncState={syncState}
        activeFilter={activeFilter}
        counts={filterCounts}
        hasSelfUpdate={hasSelfUpdate}
        onSelectFilter={handleSelectFilter}
        onPressRefresh={() => {
          void runSync(true);
        }}
        onPressSettings={() => setIsSettingsOpen(true)}
      />

      <View style={styles.darkBody}>
        <FlatList
          data={filteredApps}
          extraData={{ installedApps, installProgress }}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, SPACING.lg) + 76 },
          ]}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={CardSeparator}
          refreshControl={
            <RefreshControl
              refreshing={syncState.status === 'syncing'}
              onRefresh={() => {
                void runSync(true);
              }}
              tintColor={COLORS.textOnDark}
              colors={[COLORS.textOnDark]}
              progressBackgroundColor={COLORS.darkSurface}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeaderContainer}>
              {visibleAnnouncement ? (
                <View style={styles.announcementBanner}>
                  <Ionicons
                    name="megaphone-outline"
                    size={15}
                    color={COLORS.textOnDark}
                  />
                  <Text style={styles.announcementText} numberOfLines={2}>
                    {visibleAnnouncement.message}
                  </Text>
                  <Pressable
                    onPress={() =>
                      setDismissedAnnouncementMessage(
                        visibleAnnouncement.message,
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Tutup pengumuman"
                    hitSlop={8}
                    style={styles.announcementDismissButton}
                  >
                    <Ionicons
                      name="close"
                      size={15}
                      color={COLORS.textOnDarkSecondary}
                    />
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.listHeader}>
                <Text style={styles.listSectionTitle}>Daftar Aplikasi</Text>
                <Text style={styles.listSyncTime} numberOfLines={1}>
                  {catalogSyncLabel}
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <NeumorphicBox
              tone="dark"
              variant="raised"
              borderRadius={RADII.lg}
              style={styles.emptyCardOuter}
              contentStyle={styles.emptyCard}
            >
              <Ionicons
                name={emptyStateCopy.icon}
                size={30}
                color={COLORS.textOnDarkSecondary}
              />
              <Text style={styles.emptyTitle}>{emptyStateCopy.title}</Text>
              <Text style={styles.emptySubtitle}>
                {emptyStateCopy.subtitle}
              </Text>
            </NeumorphicBox>
          }
        />
      </View>

      {feedback ? (
        <NeumorphicBox
          tone={feedback.tone === 'warning' ? 'dark' : 'light'}
          variant="raised"
          borderRadius={RADII.lg}
          borderColor={feedback.tone === 'warning' ? COLORS.danger : undefined}
          style={[
            styles.feedbackWrapper,
            { bottom: Math.max(insets.bottom, SPACING.md) + SPACING.md },
          ]}
          contentStyle={styles.feedbackBanner}
        >
          <Ionicons
            name={
              feedback.tone === 'warning'
                ? 'alert-circle-outline'
                : 'checkmark-circle-outline'
            }
            size={18}
            color={
              feedback.tone === 'warning' ? COLORS.danger : COLORS.textOnLight
            }
          />
          <Text
            style={[
              styles.feedbackText,
              feedback.tone === 'warning' && styles.feedbackTextWarning,
            ]}
            numberOfLines={3}
          >
            {feedback.message}
          </Text>
          {feedback.actionLabel && feedback.onPressAction ? (
            <NeumorphicButton
              onPress={feedback.onPressAction}
              accessibilityLabel={feedback.actionLabel}
              tone="dark"
              variant="raised"
              backgroundColor={COLORS.danger}
              borderWidth={0}
              borderRadius={RADII.pill}
              contentStyle={styles.feedbackActionButton}
            >
              <Text style={styles.feedbackActionText}>
                {feedback.actionLabel}
              </Text>
            </NeumorphicButton>
          ) : null}
        </NeumorphicBox>
      ) : null}

      <AppDetailSheet
        app={selectedDetailApp}
        action={
          selectedDetailApp
            ? resolveAppAction(selectedDetailApp, installedApps)
            : 'install'
        }
        installedRecord={
          selectedDetailApp ? installedApps[selectedDetailApp.id] : undefined
        }
        installProgress={selectedDetailProgress}
        onClose={() => setSelectedDetailApp(null)}
        onPressAction={handleAppAction}
        onPressRepo={handleOpenRepo}
      />

      <SettingsModal
        visible={isSettingsOpen}
        preferences={preferences}
        installPermissionGranted={installPermissionGranted}
        selfAppEntry={selfAppEntry}
        selfInstalledRecord={selfInstalledRecord}
        hasSelfUpdate={hasSelfUpdate}
        selfInstallProgress={selfInstallProgress}
        isAnotherInstallBusy={isAnotherInstallBusy}
        selfUpdateError={selfUpdateError}
        onPressSelfUpdate={handlePressSelfUpdate}
        onClose={() => {
          setIsSettingsOpen(false);
          setSelfUpdateError(null);
        }}
        onToggleAutoCheckUpdates={handleToggleAutoCheckUpdates}
        onToggleIncludeBeta={handleToggleIncludeBeta}
        onUnlockDeveloperMenu={handleUnlockDeveloperMenu}
        onSetDeveloperModeEnabled={handleSetDeveloperModeEnabled}
        onRefreshInstallPermission={refreshInstallPermission}
        onRefreshSelfStatus={handleRefreshSelfStatus}
        onApkCacheCleared={handleApkCacheCleared}
      />

      <PasscodePromptModal
        visible={pendingAppChallenge !== null}
        mode="verify-app"
        appName={pendingAppChallenge?.app.name}
        onCancel={() => setPendingAppChallenge(null)}
        onSubmit={handleAppChallengeSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: COLORS.canvasDark,
  },
  darkBody: {
    flex: 1,
    backgroundColor: COLORS.canvasDark,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    marginTop: -28,
    overflow: 'hidden',
  },
  listContent: {
    flexGrow: 1,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  listSectionTitle: {
    color: COLORS.textOnDark,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  listSyncTime: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  cardSeparator: {
    height: SPACING.md,
  },
  emptyCardOuter: {
    marginTop: SPACING.md,
  },
  emptyCard: {
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    color: COLORS.textOnDark,
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  feedbackWrapper: {
    position: 'absolute',
    left: SPACING.xl,
    right: SPACING.xl,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  feedbackText: {
    color: COLORS.textOnLight,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    flex: 1,
  },
  feedbackTextWarning: {
    color: COLORS.textOnDark,
  },
  feedbackActionButton: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  feedbackActionText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  listHeaderContainer: {
    gap: SPACING.md,
  },
  announcementBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.darkSurface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  announcementText: {
    flex: 1,
    color: COLORS.textOnDark,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  announcementDismissButton: {
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
