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
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppCard } from '../components/AppCard';
import { AppDetailSheet } from '../components/AppDetailSheet';
import { SettingsModal } from '../components/SettingsModal';
import { StationHeader } from '../components/StationHeader';
import { COLORS, RADII, SPACING } from '../constants/theme';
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
  ARTDOCK_PACKAGE_ID,
  fetchInstalledAppsMap,
  fetchSelfInstalledRecord,
  fetchSingleInstalledAppRecord,
  getBundledSelfAppRecord,
  hasSelfAppUpdate,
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
import type {
  AppFilterTab,
  AppInstallAction,
  AppInstallProgress,
  ArtDockPreferences,
  InstalledAppRecord,
  InstalledAppsMap,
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

/**
 * Main ArtDock consumer dashboard with automatic background sync,
 * segmented filter pills, sleek app cards, and app detail sheet.
 */
export function DashboardScreen() {
  const [preferences, setPreferences] =
    useState<ArtDockPreferences>(DEFAULT_PREFERENCES);
  const [apps, setApps] = useState<RegistryApp[]>([]);
  const [selfAppEntry, setSelfAppEntry] = useState<RegistryApp | null>(null);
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
        setInstalledApps((prev) => ({
          ...prev,
          [session.app.id]: latestRecord,
        }));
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
        if (reachedTargetBuild) {
          showFeedback(
            `${session.app.name} v${latestRecord.versionName} (build ${latestRecord.installedVersionCode}) siap digunakan.`,
          );
        }
      }
    }
  }, [showFeedback, stopPostInstallPolling]);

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
      void refreshInstalledApps(initial.catalogApps, initial.selfAppEntry);
      void refreshInstallPermission();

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
        void refreshInstalledApps(appsRef.current);
        void refreshInstallPermission();

        if (rescanTimerRef.current) {
          clearTimeout(rescanTimerRef.current);
        }
        rescanTimerRef.current = setTimeout(() => {
          void refreshInstalledApps(appsRef.current);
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

  const filterCounts = useMemo(() => {
    let installed = 0;
    let updates = 0;
    for (const app of apps) {
      const action = resolveAppAction(app, installedApps);
      if (installedApps[app.id]) {
        installed += 1;
      }
      if (action === 'update') {
        updates += 1;
      }
    }
    return {
      all: apps.length,
      installed,
      updates,
    };
  }, [apps, installedApps]);

  const filteredApps = useMemo(() => {
    if (activeFilter === 'installed') {
      return apps.filter((app) => Boolean(installedApps[app.id]));
    }
    if (activeFilter === 'updates') {
      return apps.filter(
        (app) => resolveAppAction(app, installedApps) === 'update',
      );
    }
    return apps;
  }, [activeFilter, apps, installedApps]);

  const handleToggleAutoCheckUpdates = useCallback(
    async (enabled: boolean) => {
      const updated = await savePreferences({
        ...preferencesRef.current,
        autoCheckUpdatesOnLaunch: enabled,
      });
      setPreferences(updated);
      preferencesRef.current = updated;
    },
    [],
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

  const handleAppAction = useCallback(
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
          (progress) => {
            setInstallProgress((prev) =>
              prev && prev.appId === app.id
                ? { ...prev, phase: 'downloading', progress }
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

  const handlePressSelfUpdate = useCallback(
    (app: RegistryApp) => {
      void handleAppAction(app, 'update');
    },
    [handleAppAction],
  );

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
          onPressCard={setSelectedDetailApp}
          onPressAction={handleAppAction}
        />
      );
    },
    [handleAppAction, installProgress, installedApps],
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
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <FlatList
        data={filteredApps}
        extraData={{ installedApps, installProgress }}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={CardSeparator}
        refreshControl={
          <RefreshControl
            refreshing={syncState.status === 'syncing'}
            onRefresh={() => {
              void runSync(true);
            }}
            tintColor={COLORS.accent}
            colors={[COLORS.accent]}
            progressBackgroundColor={COLORS.card}
          />
        }
        ListHeaderComponent={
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
        }
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons
              name={emptyStateCopy.icon}
              size={30}
              color={COLORS.textMuted}
            />
            <Text style={styles.emptyTitle}>{emptyStateCopy.title}</Text>
            <Text style={styles.emptySubtitle}>{emptyStateCopy.subtitle}</Text>
          </View>
        }
      />

      {feedback ? (
        <View
          style={[
            styles.feedbackBanner,
            feedback.tone === 'warning' && styles.feedbackBannerWarning,
          ]}
        >
          <Ionicons
            name={
              feedback.tone === 'warning'
                ? 'alert-circle-outline'
                : 'checkmark-circle-outline'
            }
            size={18}
            color={
              feedback.tone === 'warning' ? COLORS.warningText : COLORS.accent
            }
          />
          <Text style={styles.feedbackText} numberOfLines={3}>
            {feedback.message}
          </Text>
          {feedback.actionLabel && feedback.onPressAction ? (
            <Pressable
              onPress={feedback.onPressAction}
              style={({ pressed }) => [
                styles.feedbackActionButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.feedbackActionText}>
                {feedback.actionLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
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
        onRefreshInstallPermission={refreshInstallPermission}
        onApkCacheCleared={handleApkCacheCleared}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: 96,
  },
  cardSeparator: {
    height: SPACING.md,
  },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  feedbackBanner: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    bottom: SPACING.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  feedbackBannerWarning: {
    borderColor: COLORS.warningBorder,
  },
  feedbackText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    flex: 1,
  },
  feedbackActionButton: {
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  feedbackActionText: {
    color: COLORS.warningText,
    fontSize: 12,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
