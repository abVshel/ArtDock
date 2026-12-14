import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import appConfig from '../../app.json';
import { COLORS, RADII, SPACING } from '../constants/theme';
import { canRequestPackageInstalls } from '../services/androidPackageBridge';
import {
  type ApkCacheStats,
  clearApkCache,
  formatBytes,
  getApkCacheStats,
  openUnknownAppsSettings,
} from '../services/apkInstallerService';
import type {
  AppInstallProgress,
  ArtDockPreferences,
  InstalledAppRecord,
  RegistryApp,
} from '../types/registry';
import { ArtDockLogo } from './ArtDockLogo';

interface SettingsModalProps {
  visible: boolean;
  preferences: ArtDockPreferences;
  installPermissionGranted: boolean | null;
  selfAppEntry: RegistryApp | null;
  selfInstalledRecord: InstalledAppRecord;
  hasSelfUpdate: boolean;
  selfInstallProgress: AppInstallProgress | null;
  isAnotherInstallBusy: boolean;
  selfUpdateError?: string | null;
  onPressSelfUpdate: (app: RegistryApp) => void;
  onClose: () => void;
  onToggleAutoCheckUpdates: (enabled: boolean) => Promise<void>;
  onRefreshInstallPermission: () => Promise<void>;
  onApkCacheCleared: (deletedCount: number, freedBytes: number) => void;
}

/**
 * Consumer-focused Settings sheet presenting ArtDock self-update controls,
 * APK installation permission status, general update/cache preferences, and metadata.
 */
export function SettingsModal({
  visible,
  preferences,
  installPermissionGranted,
  selfAppEntry,
  selfInstalledRecord,
  hasSelfUpdate,
  selfInstallProgress,
  isAnotherInstallBusy,
  selfUpdateError,
  onPressSelfUpdate,
  onClose,
  onToggleAutoCheckUpdates,
  onRefreshInstallPermission,
  onApkCacheCleared,
}: SettingsModalProps) {
  const insets = useSafeAreaInsets();
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [localPermissionGranted, setLocalPermissionGranted] = useState<
    boolean | null
  >(installPermissionGranted);
  const [cacheStats, setCacheStats] = useState<ApkCacheStats>({
    fileCount: 0,
    totalBytes: 0,
    fileNames: [],
  });

  useEffect(() => {
    setLocalPermissionGranted(installPermissionGranted);
  }, [installPermissionGranted]);

  const refreshModalData = useCallback(async () => {
    const [stats, permissionState] = await Promise.all([
      getApkCacheStats(),
      canRequestPackageInstalls(),
    ]);
    setCacheStats(stats);
    setLocalPermissionGranted(permissionState);
  }, []);

  useEffect(() => {
    if (visible) {
      setPermissionNotice(null);
      void refreshModalData();
      void onRefreshInstallPermission();
    }
  }, [onRefreshInstallPermission, refreshModalData, visible]);

  const handleOpenPermissionSettings = async () => {
    setPermissionNotice(null);
    const opened = await openUnknownAppsSettings(appConfig.expo.android.package);
    if (!opened) {
      setPermissionNotice(
        Platform.OS === 'android'
          ? 'Tidak dapat membuka pengaturan sistem. Aktifkan secara manual di Pengaturan > Aplikasi > Akses aplikasi khusus > Instal aplikasi tidak dikenal.'
          : 'Izin instalasi APK hanya berlaku pada perangkat Android.',
      );
    }
  };

  const handleClearCachePress = async () => {
    setIsClearingCache(true);
    try {
      const result = await clearApkCache();
      const updatedStats = await getApkCacheStats();
      setCacheStats(updatedStats);
      onApkCacheCleared(result.deletedCount, result.freedBytes);
    } finally {
      setIsClearingCache(false);
    }
  };

  const isPermissionActive = localPermissionGranted === true;
  const packageName = appConfig.expo.android.package;
  const installedVersionLabel = `v${selfInstalledRecord.versionName} • Build ${
    selfInstalledRecord.installedVersionCode ?? '-'
  }`;
  const isSelfBusy = Boolean(selfInstallProgress);
  const selfPercentage = selfInstallProgress
    ? Math.round(selfInstallProgress.progress * 100)
    : 0;
  const selfUpdateDisabled = isSelfBusy || isAnotherInstallBusy;
  const selfUpdateButtonLabel = isSelfBusy
    ? selfInstallProgress?.phase === 'downloading'
      ? `Mengunduh ${selfPercentage}%`
      : 'Membuka Installer...'
    : selfAppEntry
      ? `Perbarui ke v${selfAppEntry.version}`
      : 'Perbarui';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Tutup pengaturan"
        />

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
          ]}
        >
          <View style={styles.handleBar} />

          <View style={styles.header}>
            <View style={styles.headerTitleGroup}>
              <Ionicons
                name="settings-outline"
                size={20}
                color={COLORS.accent}
              />
              <Text style={styles.title}>Pengaturan</Text>
            </View>

            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Tutup pengaturan"
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* 1. Pembaruan ArtDock */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Pembaruan ArtDock</Text>
                {hasSelfUpdate && selfAppEntry ? (
                  <View style={styles.updateBadgeAvailable}>
                    <View style={styles.updateBadgeDot} />
                    <Text style={styles.updateBadgeText}>Versi Baru</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.updateMetaList}>
                <View style={styles.aboutMetaRow}>
                  <Text style={styles.aboutMetaLabel}>Terpasang</Text>
                  <Text style={styles.aboutMetaValue}>
                    {installedVersionLabel}
                  </Text>
                </View>

                {hasSelfUpdate && selfAppEntry ? (
                  <View style={styles.aboutMetaRow}>
                    <Text style={styles.aboutMetaLabel}>Tersedia</Text>
                    <Text style={styles.updateTargetVersion}>
                      {`v${selfAppEntry.version} • Build ${selfAppEntry.buildNumber}`}
                    </Text>
                  </View>
                ) : null}
              </View>

              {hasSelfUpdate && selfAppEntry ? (
                <>
                  <Pressable
                    onPress={() => onPressSelfUpdate(selfAppEntry)}
                    disabled={selfUpdateDisabled}
                    accessibilityRole="button"
                    accessibilityLabel={selfUpdateButtonLabel}
                    style={({ pressed }) => [
                      styles.selfUpdateButton,
                      pressed && !selfUpdateDisabled && styles.pressed,
                      selfUpdateDisabled && styles.disabled,
                    ]}
                  >
                    {isSelfBusy ? (
                      <ActivityIndicator
                        size="small"
                        color={COLORS.accentText}
                      />
                    ) : (
                      <Ionicons
                        name="arrow-up-circle-outline"
                        size={17}
                        color={COLORS.accentText}
                      />
                    )}
                    <Text style={styles.selfUpdateButtonText} numberOfLines={1}>
                      {selfUpdateButtonLabel}
                    </Text>
                  </Pressable>

                  {isSelfBusy ? (
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${selfPercentage}%` },
                        ]}
                      />
                    </View>
                  ) : null}
                </>
              ) : (
                <Text style={styles.sectionHint}>Versi terbaru terpasang.</Text>
              )}

              {selfUpdateError ? (
                <Text style={styles.selfUpdateErrorText}>{selfUpdateError}</Text>
              ) : null}
            </View>

            {/* 2. Status Izin Instalasi APK */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Izin Instalasi APK</Text>
                {isPermissionActive ? (
                  <View style={styles.permissionBadgeActive}>
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color={COLORS.successText}
                    />
                    <Text style={styles.permissionBadgeActiveText}>
                      Izin Instalasi Aktif
                    </Text>
                  </View>
                ) : (
                  <View style={styles.permissionBadgeInactive}>
                    <Ionicons
                      name="alert-circle"
                      size={14}
                      color={COLORS.warningText}
                    />
                    <Text style={styles.permissionBadgeInactiveText}>
                      {localPermissionGranted === false
                        ? 'Belum Aktif'
                        : 'Perlu Izin'}
                    </Text>
                  </View>
                )}
              </View>

              {!isPermissionActive ? (
                <>
                  <Text style={styles.sectionHint}>
                    Aktifkan izin instalasi agar pembaruan dapat dipasang langsung.
                  </Text>
                  <Pressable
                    onPress={handleOpenPermissionSettings}
                    accessibilityRole="button"
                    accessibilityLabel="Aktifkan Izin Instalasi"
                    style={({ pressed }) => [
                      styles.activatePermissionButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={16}
                      color={COLORS.accentText}
                    />
                    <Text style={styles.activatePermissionText}>
                      Aktifkan Izin Instalasi
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {permissionNotice ? (
                <Text style={styles.noticeText}>{permissionNotice}</Text>
              ) : null}
            </View>

            {/* 3. Preferensi Umum & Cache */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Preferensi Umum</Text>

              <View style={styles.preferenceRow}>
                <View style={styles.preferenceTextBlock}>
                  <Text style={styles.preferenceLabel}>
                    Pembaruan otomatis
                  </Text>
                  <Text style={styles.preferenceSublabel}>
                    Periksa versi baru saat aplikasi dibuka.
                  </Text>
                </View>

                <Switch
                  value={preferences.autoCheckUpdatesOnLaunch}
                  onValueChange={(value) => {
                    void onToggleAutoCheckUpdates(value);
                  }}
                  trackColor={{
                    false: COLORS.borderStrong,
                    true: COLORS.accentBorder,
                  }}
                  thumbColor={
                    preferences.autoCheckUpdatesOnLaunch
                      ? COLORS.accent
                      : COLORS.textMuted
                  }
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.cacheSummaryRow}>
                <View style={styles.cacheInfoBlock}>
                  <Text style={styles.preferenceLabel}>Cache Unduhan APK</Text>
                  <Text style={styles.preferenceSublabel}>
                    {cacheStats.fileCount > 0
                      ? `${cacheStats.fileCount} file tersimpan`
                      : 'Tidak ada file tersimpan'}
                  </Text>
                </View>
                <View style={styles.cacheSizePill}>
                  <Text style={styles.cacheSizeText}>
                    {formatBytes(cacheStats.totalBytes)}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={handleClearCachePress}
                disabled={isClearingCache || cacheStats.fileCount === 0}
                accessibilityRole="button"
                accessibilityLabel="Bersihkan Cache Unduhan APK"
                style={({ pressed }) => [
                  styles.clearCacheButton,
                  pressed &&
                    !isClearingCache &&
                    cacheStats.fileCount > 0 &&
                    styles.pressed,
                  (isClearingCache || cacheStats.fileCount === 0) &&
                    styles.disabled,
                ]}
              >
                {isClearingCache ? (
                  <ActivityIndicator size="small" color={COLORS.warningText} />
                ) : (
                  <Ionicons
                    name="trash-outline"
                    size={16}
                    color={
                      cacheStats.fileCount > 0
                        ? COLORS.warningText
                        : COLORS.textMuted
                    }
                  />
                )}
                <Text
                  style={[
                    styles.clearCacheButtonText,
                    cacheStats.fileCount === 0 && styles.clearCacheDisabledText,
                  ]}
                >
                  {isClearingCache
                    ? 'Membersihkan...'
                    : cacheStats.fileCount > 0
                      ? 'Bersihkan Cache Unduhan APK'
                      : 'Cache Unduhan Bersih'}
                </Text>
              </Pressable>
            </View>

            {/* 4. Tentang ArtDock */}
            <View style={styles.sectionCard}>
              <View style={styles.aboutHero}>
                <ArtDockLogo size={48} />
                <View style={styles.aboutHeroText}>
                  <Text style={styles.aboutTitle}>{appConfig.expo.name}</Text>
                  <Text style={styles.aboutSubtitle}>
                    Station Aplikasi Android
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.aboutMetaRow}>
                <Text style={styles.aboutMetaLabel}>Paket</Text>
                <Text style={styles.aboutMetaValue}>{packageName}</Text>
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.backdrop,
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    maxHeight: '86%',
    gap: SPACING.md,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.borderStrong,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  sectionCard: {
    backgroundColor: COLORS.cardElevated,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  sectionTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHint: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  permissionBadgeActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.successSoft,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  permissionBadgeActiveText: {
    color: COLORS.successText,
    fontSize: 11.5,
    fontWeight: '700',
  },
  permissionBadgeInactive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  permissionBadgeInactiveText: {
    color: COLORS.warningText,
    fontSize: 11.5,
    fontWeight: '700',
  },
  activatePermissionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    paddingVertical: 11,
    paddingHorizontal: SPACING.md,
  },
  activatePermissionText: {
    color: COLORS.accentText,
    fontSize: 13,
    fontWeight: '700',
  },
  noticeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  preferenceTextBlock: {
    flex: 1,
    gap: 2,
  },
  preferenceLabel: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  preferenceSublabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  cacheSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  cacheInfoBlock: {
    flex: 1,
    gap: 2,
  },
  cacheSizePill: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
  },
  cacheSizeText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  clearCacheButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
  },
  clearCacheButtonText: {
    color: COLORS.warningText,
    fontSize: 13,
    fontWeight: '700',
  },
  clearCacheDisabledText: {
    color: COLORS.textMuted,
  },
  aboutHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  aboutHeroText: {
    flex: 1,
    gap: 2,
  },
  aboutTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  aboutSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  updateBadgeAvailable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  updateBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.accent,
  },
  updateBadgeText: {
    color: COLORS.accent,
    fontSize: 11.5,
    fontWeight: '700',
  },
  updateMetaList: {
    gap: SPACING.xs,
  },
  updateTargetVersion: {
    color: COLORS.accent,
    fontSize: 12.5,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  selfUpdateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    paddingVertical: 11,
    paddingHorizontal: SPACING.md,
  },
  selfUpdateButtonText: {
    color: COLORS.accentText,
    fontSize: 13.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 5,
    borderRadius: RADII.full,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.full,
    backgroundColor: COLORS.accent,
  },
  selfUpdateErrorText: {
    color: COLORS.warningText,
    fontSize: 12,
    lineHeight: 17,
  },
  aboutMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aboutMetaLabel: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  aboutMetaValue: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontFamily: 'monospace',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.52,
  },
});
