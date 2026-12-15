import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import appConfig from '../../app.json';
import { canRequestPackageInstalls } from '../services/androidPackageBridge';
import {
  type ApkCacheStats,
  clearApkCache,
  formatBytes,
  formatInstallProgressLabel,
  getApkCacheStats,
  openUnknownAppsSettings,
} from '../services/apkInstallerService';
import { COLORS, FONTS, RADII, SPACING } from '../theme/theme';
import type {
  AppInstallProgress,
  ArtDockPreferences,
  InstalledAppRecord,
  RegistryApp,
} from '../types/registry';
import { ArtDockLogo } from './ArtDockLogo';
import { NeumorphicBox, NeumorphicButton } from './Neumorphic';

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
  onToggleIncludeBeta: (enabled: boolean) => Promise<void>;
  onRefreshInstallPermission: () => Promise<void>;
  onApkCacheCleared: (deletedCount: number, freedBytes: number) => void;
}

interface EditorialPillSwitchProps {
  value: boolean;
  onValueChange: (nextValue: boolean) => void;
  accessibilityLabel: string;
}

const KNOB_TRAVEL_PX = 20;

function EditorialPillSwitch({
  value,
  onValueChange,
  accessibilityLabel,
}: EditorialPillSwitchProps) {
  const knobX = useRef(new Animated.Value(value ? KNOB_TRAVEL_PX : 0)).current;

  useEffect(() => {
    Animated.spring(knobX, {
      toValue: value ? KNOB_TRAVEL_PX : 0,
      useNativeDriver: true,
      damping: 22,
      stiffness: 260,
      mass: 0.85,
    }).start();
  }, [knobX, value]);

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      style={[
        styles.toggleTrack,
        value ? styles.toggleTrackActive : styles.toggleTrackInactive,
      ]}
    >
      <Animated.View
        style={[
          styles.toggleThumb,
          value ? styles.toggleThumbOn : styles.toggleThumbOff,
          { transform: [{ translateX: knobX }] },
        ]}
      />
    </Pressable>
  );
}

/**
 * Crisp Editorial Monochrome two-tone Settings sheet featuring a seamless
 * `#F4F5F7` header flowing into a `#111317` panel with `#1A1D24` cards.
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
  onToggleIncludeBeta,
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
    ? Math.max(0, Math.min(100, Math.round(selfInstallProgress.progress * 100)))
    : 0;
  const selfUpdateDisabled = isSelfBusy || isAnotherInstallBusy;
  const selfUpdateButtonLabel = selfInstallProgress
    ? formatInstallProgressLabel(selfInstallProgress, {
        installing: 'Membuka Installer...',
      })
    : selfAppEntry
      ? `Perbarui ke v${selfAppEntry.version}`
      : 'Perbarui';

  const canClearCache = !isClearingCache && cacheStats.fileCount > 0;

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

        <View style={styles.sheetContainer}>
          {/* Light Editorial Header */}
          <View style={styles.lightHeader}>
            <View style={styles.handleBar} />

            <View style={styles.headerRow}>
              <View style={styles.headerTitleGroup}>
                <Ionicons
                  name="settings-outline"
                  size={20}
                  color={COLORS.textOnLight}
                />
                <Text style={styles.title}>Pengaturan</Text>
              </View>

              <NeumorphicButton
                onPress={onClose}
                accessibilityLabel="Tutup pengaturan"
                tone="light"
                variant="raised"
                borderRadius={RADII.pill}
                contentStyle={styles.closeButton}
              >
                <Ionicons name="close" size={18} color={COLORS.textOnLight} />
              </NeumorphicButton>
            </View>
          </View>

          {/* Seam-free Dark Content Panel */}
          <View
            style={[
              styles.darkPanel,
              { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {/* 1. Pembaruan ArtDock */}
              <NeumorphicBox
                tone="dark"
                variant="raised"
                borderRadius={RADII.lg}
                contentStyle={styles.sectionCard}
              >
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Pembaruan ArtDock</Text>
                  {hasSelfUpdate && selfAppEntry ? (
                    <View style={styles.updateBadgeAvailable}>
                      <View style={styles.updateBadgeDot} />
                      <Text style={styles.updateBadgeText}>Versi Baru</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.metaList}>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Terpasang</Text>
                    <Text style={styles.metaValue}>
                      {installedVersionLabel}
                    </Text>
                  </View>

                  {hasSelfUpdate && selfAppEntry ? (
                    <>
                      <View style={styles.divider} />
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Tersedia</Text>
                        <Text style={styles.metaValue}>
                          {`v${selfAppEntry.version} • Build ${selfAppEntry.buildNumber}`}
                        </Text>
                      </View>
                    </>
                  ) : null}
                </View>

                {hasSelfUpdate && selfAppEntry ? (
                  <>
                    <NeumorphicButton
                      onPress={() => onPressSelfUpdate(selfAppEntry)}
                      disabled={selfUpdateDisabled}
                      accessibilityLabel={selfUpdateButtonLabel}
                      tone="dark"
                      variant="raised"
                      backgroundColor={COLORS.textOnDark}
                      borderWidth={0}
                      borderRadius={RADII.pill}
                      contentStyle={styles.primaryActionButton}
                    >
                      {isSelfBusy ? (
                        <ActivityIndicator
                          size="small"
                          color={COLORS.canvasDark}
                        />
                      ) : (
                        <Ionicons
                          name="arrow-up-circle-outline"
                          size={17}
                          color={COLORS.canvasDark}
                        />
                      )}
                      <Text
                        style={styles.primaryActionButtonText}
                        numberOfLines={1}
                      >
                        {selfUpdateButtonLabel}
                      </Text>
                    </NeumorphicButton>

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
                  <Text style={styles.sectionHint}>
                    Versi terbaru terpasang.
                  </Text>
                )}

                {selfUpdateError ? (
                  <NeumorphicBox
                    tone="dark"
                    variant="inset"
                    borderRadius={RADII.sm}
                    borderColor={COLORS.danger}
                    contentStyle={styles.inlineErrorBox}
                  >
                    <Ionicons
                      name="alert-circle-outline"
                      size={16}
                      color={COLORS.danger}
                    />
                    <Text style={styles.selfUpdateErrorText}>
                      {selfUpdateError}
                    </Text>
                  </NeumorphicBox>
                ) : null}
              </NeumorphicBox>

              {/* 2. Status Izin Instalasi APK */}
              <NeumorphicBox
                tone="dark"
                variant="raised"
                borderRadius={RADII.lg}
                contentStyle={styles.sectionCard}
              >
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Izin Instalasi APK</Text>
                  {isPermissionActive ? (
                    <NeumorphicBox
                      tone="dark"
                      variant="inset"
                      borderRadius={RADII.pill}
                      contentStyle={styles.permissionBadgeActive}
                    >
                      <Ionicons
                        name="checkmark-circle"
                        size={14}
                        color={COLORS.textOnDark}
                      />
                      <Text style={styles.permissionBadgeActiveText}>
                        Izin Instalasi Aktif
                      </Text>
                    </NeumorphicBox>
                  ) : (
                    <View style={styles.permissionBadgeInactive}>
                      <Ionicons
                        name="alert-circle"
                        size={14}
                        color={COLORS.textOnDark}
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
                      Aktifkan izin instalasi agar pembaruan dapat dipasang
                      langsung.
                    </Text>
                    <NeumorphicButton
                      onPress={handleOpenPermissionSettings}
                      accessibilityLabel="Aktifkan Izin Instalasi"
                      tone="dark"
                      variant="raised"
                      backgroundColor={COLORS.textOnDark}
                      borderWidth={0}
                      borderRadius={RADII.pill}
                      contentStyle={styles.primaryActionButton}
                    >
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={16}
                        color={COLORS.canvasDark}
                      />
                      <Text style={styles.primaryActionButtonText}>
                        Aktifkan Izin Instalasi
                      </Text>
                    </NeumorphicButton>
                  </>
                ) : null}

                {permissionNotice ? (
                  <Text style={styles.noticeText}>{permissionNotice}</Text>
                ) : null}
              </NeumorphicBox>

              {/* 3. Preferensi Umum & Cache */}
              <NeumorphicBox
                tone="dark"
                variant="raised"
                borderRadius={RADII.lg}
                contentStyle={styles.sectionCard}
              >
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

                  <EditorialPillSwitch
                    value={preferences.autoCheckUpdatesOnLaunch}
                    onValueChange={(value) => {
                      void onToggleAutoCheckUpdates(value);
                    }}
                    accessibilityLabel="Periksa pembaruan otomatis"
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.preferenceRow}>
                  <View style={styles.preferenceTextBlock}>
                    <Text style={styles.preferenceLabel}>Ikuti rilis beta</Text>
                    <Text style={styles.preferenceSublabel}>
                      Tampilkan versi uji coba lebih awal.
                    </Text>
                  </View>

                  <EditorialPillSwitch
                    value={preferences.includeBeta}
                    onValueChange={(value) => {
                      void onToggleIncludeBeta(value);
                    }}
                    accessibilityLabel="Ikuti rilis beta"
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.cacheSummaryRow}>
                  <View style={styles.cacheInfoBlock}>
                    <Text style={styles.preferenceLabel}>
                      Cache Unduhan APK
                    </Text>
                    <Text style={styles.preferenceSublabel}>
                      {cacheStats.fileCount > 0
                        ? `${cacheStats.fileCount} file tersimpan`
                        : 'Tidak ada file tersimpan'}
                    </Text>
                  </View>
                  <NeumorphicBox
                    tone="dark"
                    variant="inset"
                    borderRadius={RADII.pill}
                    contentStyle={styles.cacheSizePill}
                  >
                    <Text style={styles.cacheSizeText}>
                      {formatBytes(cacheStats.totalBytes)}
                    </Text>
                  </NeumorphicBox>
                </View>

                <NeumorphicButton
                  onPress={handleClearCachePress}
                  disabled={!canClearCache}
                  accessibilityLabel="Bersihkan Cache Unduhan APK"
                  tone="dark"
                  variant="inset"
                  borderRadius={RADII.pill}
                  borderColor={
                    cacheStats.fileCount > 0 ? COLORS.danger : undefined
                  }
                  contentStyle={styles.clearCacheButton}
                >
                  {isClearingCache ? (
                    <ActivityIndicator size="small" color={COLORS.danger} />
                  ) : (
                    <Ionicons
                      name="trash-outline"
                      size={15}
                      color={
                        cacheStats.fileCount > 0
                          ? COLORS.danger
                          : COLORS.textOnDarkSecondary
                      }
                    />
                  )}
                  <Text
                    style={[
                      styles.clearCacheButtonText,
                      cacheStats.fileCount === 0 &&
                        styles.clearCacheDisabledText,
                    ]}
                  >
                    {isClearingCache
                      ? 'Membersihkan...'
                      : cacheStats.fileCount > 0
                        ? 'Bersihkan Cache Unduhan APK'
                        : 'Cache Unduhan Bersih'}
                  </Text>
                </NeumorphicButton>
              </NeumorphicBox>

              {/* 4. Tentang ArtDock */}
              <NeumorphicBox
                tone="dark"
                variant="raised"
                borderRadius={RADII.lg}
                contentStyle={styles.sectionCard}
              >
                <View style={styles.aboutHero}>
                  <ArtDockLogo size={42} tone="dark" />
                  <View style={styles.aboutHeroText}>
                    <Text style={styles.aboutTitle}>
                      {appConfig.expo.name}
                    </Text>
                    <Text style={styles.aboutSubtitle}>
                      Station Aplikasi Android
                    </Text>
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Paket</Text>
                  <Text style={styles.metaValueMono}>{packageName}</Text>
                </View>
              </NeumorphicBox>
            </ScrollView>
          </View>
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
  sheetContainer: {
    backgroundColor: COLORS.canvasDark,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    maxHeight: '88%',
    overflow: 'hidden',
  },
  lightHeader: {
    backgroundColor: COLORS.canvasLight,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg + 28,
    gap: SPACING.md,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.lightBorder,
    alignSelf: 'center',
  },
  headerRow: {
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
    color: COLORS.textOnLight,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  closeButton: {
    width: 36,
    height: 36,
  },
  darkPanel: {
    backgroundColor: COLORS.canvasDark,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    marginTop: -28,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    flexShrink: 1,
  },
  scrollContent: {
    gap: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  sectionCard: {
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
    color: COLORS.textOnDark,
    fontSize: 14.5,
    fontWeight: '700',
  },
  sectionHint: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  updateBadgeAvailable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.textOnDark,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  updateBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.canvasDark,
  },
  updateBadgeText: {
    color: COLORS.canvasDark,
    fontSize: 11,
    fontWeight: '700',
  },
  metaList: {
    gap: SPACING.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  metaLabel: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12.5,
  },
  metaValue: {
    color: COLORS.textOnDark,
    fontSize: 12.5,
    fontWeight: '600',
  },
  metaValueMono: {
    color: COLORS.textOnDark,
    fontFamily: FONTS.mono,
    fontSize: 12,
  },
  primaryActionButton: {
    gap: SPACING.sm,
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
  },
  primaryActionButtonText: {
    color: COLORS.canvasDark,
    fontSize: 13.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.canvasDark,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
    backgroundColor: COLORS.textOnDark,
  },
  inlineErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  selfUpdateErrorText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  permissionBadgeActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  permissionBadgeActiveText: {
    color: COLORS.textOnDark,
    fontSize: 11.5,
    fontWeight: '600',
  },
  permissionBadgeInactive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.danger,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  permissionBadgeInactiveText: {
    color: COLORS.textOnDark,
    fontSize: 11.5,
    fontWeight: '700',
  },
  noticeText: {
    color: COLORS.textOnDarkSecondary,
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
    color: COLORS.textOnDark,
    fontSize: 13.5,
    fontWeight: '600',
  },
  preferenceSublabel: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  toggleTrack: {
    width: 52,
    height: 30,
    borderRadius: RADII.pill,
    padding: 4,
    justifyContent: 'center',
  },
  toggleTrackActive: {
    backgroundColor: COLORS.textOnDark,
    borderWidth: 1,
    borderColor: COLORS.textOnDark,
  },
  toggleTrackInactive: {
    backgroundColor: COLORS.darkSwitchTrackOff,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
  },
  toggleThumbOn: {
    backgroundColor: COLORS.canvasDark,
  },
  toggleThumbOff: {
    backgroundColor: COLORS.switchThumbOff,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.darkBorder,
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
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  cacheSizeText: {
    color: COLORS.textOnDark,
    fontSize: 12,
    fontWeight: '600',
  },
  clearCacheButton: {
    gap: SPACING.sm,
    paddingVertical: 11,
    paddingHorizontal: SPACING.md,
  },
  clearCacheButtonText: {
    color: COLORS.textOnDark,
    fontSize: 12.5,
    fontWeight: '600',
  },
  clearCacheDisabledText: {
    color: COLORS.textOnDarkSecondary,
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
    color: COLORS.textOnDark,
    fontSize: 16,
    fontWeight: '700',
  },
  aboutSubtitle: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12.5,
  },
});
