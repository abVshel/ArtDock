import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ACTION_BUTTON_THEMES,
  COLORS,
  RADII,
  SPACING,
} from '../constants/theme';
import {
  extractWhatsNewItems,
  formatIsoDate,
  isSelfArtDockApp,
} from '../services/registryService';
import type {
  AppInstallAction,
  AppInstallProgress,
  InstalledAppRecord,
  RegistryApp,
} from '../types/registry';
import { StatusBadge } from './StatusBadge';

interface AppDetailSheetProps {
  app: RegistryApp | null;
  action: AppInstallAction;
  installedRecord?: InstalledAppRecord;
  installProgress?: AppInstallProgress | null;
  onClose: () => void;
  onPressAction: (app: RegistryApp, action: AppInstallAction) => void;
  onPressRepo: (app: RegistryApp) => void;
}

/**
 * Smoothly animated bottom sheet displaying "Apa Yang Baru?", full description,
 * technical release notes, version comparison metadata, and action buttons.
 */
export function AppDetailSheet({
  app,
  action,
  installedRecord,
  installProgress,
  onClose,
  onPressAction,
  onPressRepo,
}: AppDetailSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sheetHiddenY = Math.max(480, Math.round(windowHeight * 0.72));

  const [renderedApp, setRenderedApp] = useState<RegistryApp | null>(app);
  const [iconLoadFailed, setIconLoadFailed] = useState(false);

  const renderedAppRef = useRef<RegistryApp | null>(app);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(sheetHiddenY)).current;
  const isClosingRef = useRef(false);

  const runCloseAnimation = useCallback(
    (notifyParent: boolean) => {
      if (isClosingRef.current) {
        return;
      }
      isClosingRef.current = true;
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: sheetHiddenY,
          duration: 210,
          useNativeDriver: true,
        }),
      ]).start(() => {
        isClosingRef.current = false;
        renderedAppRef.current = null;
        setRenderedApp(null);
        if (notifyParent) {
          onClose();
        }
      });
    },
    [backdropOpacity, onClose, sheetHiddenY, sheetTranslateY],
  );

  useEffect(() => {
    if (app) {
      const isNewPresentation = renderedAppRef.current === null;
      isClosingRef.current = false;
      renderedAppRef.current = app;
      setRenderedApp(app);
      setIconLoadFailed(false);

      if (isNewPresentation) {
        backdropOpacity.setValue(0);
        sheetTranslateY.setValue(sheetHiddenY);

        Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
          }),
          Animated.spring(sheetTranslateY, {
            toValue: 0,
            damping: 24,
            stiffness: 240,
            mass: 0.9,
            useNativeDriver: true,
          }),
        ]).start();
      }
    } else if (renderedAppRef.current && !isClosingRef.current) {
      runCloseAnimation(false);
    }
  }, [app, backdropOpacity, runCloseAnimation, sheetHiddenY, sheetTranslateY]);

  const handleRequestClose = useCallback(() => {
    if (!renderedApp) {
      return;
    }
    runCloseAnimation(true);
  }, [renderedApp, runCloseAnimation]);

  const activeApp = app ?? renderedApp;
  const whatsNewItems = useMemo(
    () => (activeApp ? extractWhatsNewItems(activeApp) : []),
    [activeApp],
  );

  const actionTheme = ACTION_BUTTON_THEMES[action];
  const isBusy = Boolean(installProgress);
  const isSelfInstalled = Boolean(
    activeApp && isSelfArtDockApp(activeApp.id) && action === 'open',
  );
  const primaryButtonDisabled = isBusy || isSelfInstalled;
  const percentage = installProgress
    ? Math.round(installProgress.progress * 100)
    : 0;
  const primaryLabel = isBusy
    ? installProgress?.phase === 'downloading'
      ? `Mengunduh ${percentage}%`
      : 'Membuka Installer...'
    : isSelfInstalled
      ? 'Terpasang'
      : action === 'update' && activeApp
        ? `Update ke v${activeApp.version}`
        : actionTheme.label;
  const primaryIconName = isSelfInstalled
    ? ('checkmark-circle-outline' as const)
    : actionTheme.iconName;

  return (
    <Modal
      visible={renderedApp !== null}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleRequestClose}
          accessibilityLabel="Tutup detail aplikasi"
        >
          <Animated.View
            style={[styles.backdrop, { opacity: backdropOpacity }]}
          />
        </Pressable>

        {activeApp ? (
          <Animated.View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, SPACING.lg),
                transform: [{ translateY: sheetTranslateY }],
              },
            ]}
          >
            <View style={styles.handleBar} />

            <View style={styles.header}>
              <View style={styles.heroGroup}>
                <View style={styles.iconBox}>
                  {iconLoadFailed || !activeApp.iconUrl.trim() ? (
                    <Text style={styles.iconFallback}>
                      {activeApp.name.trim().charAt(0).toUpperCase() || '?'}
                    </Text>
                  ) : (
                    <Image
                      source={{ uri: activeApp.iconUrl }}
                      style={styles.iconImage}
                      onError={() => setIconLoadFailed(true)}
                    />
                  )}
                </View>

                <View style={styles.heroInfo}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title} numberOfLines={1}>
                      {activeApp.name}
                    </Text>
                    <StatusBadge status={activeApp.status} />
                  </View>
                  <Text style={styles.versionSubtitle}>
                    Tersedia: v{activeApp.version} (build {activeApp.buildNumber})
                    {installedRecord
                      ? ` • Terpasang: v${installedRecord.versionName} (build ${
                          installedRecord.installedVersionCode ?? '-'
                        })`
                      : ''}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={handleRequestClose}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
                style={({ pressed }) => [
                  styles.closeIconButton,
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
              {/* 1. APA YANG BARU? */}
              <View style={styles.block}>
                <View style={styles.whatsNewTitleRow}>
                  <Ionicons
                    name="sparkles-outline"
                    size={14}
                    color={COLORS.accent}
                  />
                  <Text style={styles.whatsNewLabel}>APA YANG BARU?</Text>
                </View>
                <View style={styles.whatsNewCard}>
                  {whatsNewItems.map((item, idx) => (
                    <View key={`${idx}-${item}`} style={styles.whatsNewRow}>
                      <View style={styles.whatsNewBullet} />
                      <Text style={styles.whatsNewText}>{item}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* 2. DESKRIPSI */}
              <View style={styles.block}>
                <Text style={styles.sectionLabel}>DESKRIPSI</Text>
                <Text style={styles.descriptionText}>
                  {activeApp.description}
                </Text>
              </View>

              {/* 3. CATATAN RILIS */}
              <View style={styles.block}>
                <Text style={styles.sectionLabel}>CATATAN RILIS</Text>
                <View style={styles.changelogSurface}>
                  <Text style={styles.changelogBody}>
                    {activeApp.changelog}
                  </Text>
                </View>
              </View>

              {/* 4. METADATA VERSI */}
              <View style={styles.metaCard}>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Terpasang</Text>
                  <Text style={styles.metaValueMono}>
                    {installedRecord
                      ? `v${installedRecord.versionName} (build ${
                          installedRecord.installedVersionCode ?? '-'
                        })`
                      : 'Belum terpasang'}
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Tersedia</Text>
                  <Text style={styles.metaValueMono}>
                    v{activeApp.version} (build {activeApp.buildNumber})
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Diperbarui</Text>
                  <Text style={styles.metaValue}>
                    {formatIsoDate(activeApp.updatedAt)}
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Package ID</Text>
                  <Text style={styles.metaValueMono}>{activeApp.id}</Text>
                </View>
              </View>
            </ScrollView>

            <View style={styles.footerActions}>
              <Pressable
                onPress={() => onPressRepo(activeApp)}
                accessibilityRole="link"
                accessibilityLabel={`Buka repository GitHub ${activeApp.name}`}
                style={({ pressed }) => [
                  styles.repoButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="logo-github"
                  size={17}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.repoButtonText}>GitHub</Text>
              </Pressable>

              <Pressable
                onPress={() => onPressAction(activeApp, action)}
                disabled={primaryButtonDisabled}
                accessibilityRole="button"
                accessibilityLabel={`${primaryLabel} ${activeApp.name}`}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: actionTheme.backgroundColor,
                    borderColor: actionTheme.borderColor,
                  },
                  pressed && !primaryButtonDisabled && styles.pressed,
                  isBusy && styles.disabled,
                  isSelfInstalled && styles.selfInstalledDisabled,
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator
                    size="small"
                    color={actionTheme.textColor}
                  />
                ) : (
                  <Ionicons
                    name={primaryIconName}
                    size={17}
                    color={actionTheme.textColor}
                  />
                )}
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: actionTheme.textColor },
                  ]}
                  numberOfLines={1}
                >
                  {primaryLabel}
                </Text>
              </Pressable>
            </View>
          </Animated.View>
        ) : null}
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  heroGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    flex: 1,
  },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  iconFallback: {
    color: COLORS.accent,
    fontSize: 23,
    fontWeight: '700',
  },
  heroInfo: {
    flex: 1,
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 19,
    fontWeight: '700',
  },
  versionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  closeIconButton: {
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
    gap: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  block: {
    gap: SPACING.sm,
  },
  whatsNewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  whatsNewLabel: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  whatsNewCard: {
    backgroundColor: COLORS.accentSoft,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  whatsNewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  whatsNewBullet: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: COLORS.accent,
    marginTop: 7,
  },
  whatsNewText: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    lineHeight: 20,
    flex: 1,
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  descriptionText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    lineHeight: 21,
  },
  changelogSurface: {
    backgroundColor: COLORS.background,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  changelogBody: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  metaCard: {
    backgroundColor: COLORS.cardElevated,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: SPACING.md,
  },
  metaDivider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  metaLabel: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  metaValue: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  metaValueMono: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  repoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  repoButtonText: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  primaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.72,
  },
  selfInstalledDisabled: {
    opacity: 0.88,
  },
});
