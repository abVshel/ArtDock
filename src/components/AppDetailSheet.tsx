import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatBytes,
  formatInstallProgressLabel,
} from '../services/apkInstallerService';
import {
  extractWhatsNewItems,
  formatIsoDate,
  getPrivateAppBadgeLabel,
} from '../services/registryService';
import {
  ACTION_BUTTON_META,
  COLORS,
  FONTS,
  RADII,
  SPACING,
} from '../theme/theme';
import type {
  AppInstallAction,
  AppInstallProgress,
  InstalledAppRecord,
  RegistryApp,
} from '../types/registry';
import { NeumorphicBox, NeumorphicButton } from './Neumorphic';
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
 * Crisp Editorial Monochrome two-tone bottom sheet featuring a seamless
 * light header (`#F4F5F7`) flowing into a pitch charcoal panel (`#111317`).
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const sheetHiddenY = Math.max(480, Math.round(windowHeight * 0.72));

  const [renderedApp, setRenderedApp] = useState<RegistryApp | null>(app);
  const [iconLoadFailed, setIconLoadFailed] = useState(false);
  const [failedScreenshots, setFailedScreenshots] = useState<
    Record<string, boolean>
  >({});
  const [lightboxInitialIndex, setLightboxInitialIndex] = useState<
    number | null
  >(null);
  const [lightboxCurrentIndex, setLightboxCurrentIndex] = useState(0);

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
      setFailedScreenshots({});
      setLightboxInitialIndex(null);
      setLightboxCurrentIndex(0);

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
    setLightboxInitialIndex(null);
    if (!renderedApp) {
      return;
    }
    runCloseAnimation(true);
  }, [renderedApp, runCloseAnimation]);

  const handleOpenLightbox = useCallback((index: number) => {
    setLightboxInitialIndex(index);
    setLightboxCurrentIndex(index);
  }, []);

  const handleCloseLightbox = useCallback(() => {
    setLightboxInitialIndex(null);
  }, []);

  const activeApp = app ?? renderedApp;
  const privateAccessLabel = activeApp
    ? getPrivateAppBadgeLabel(activeApp)
    : null;
  const whatsNewItems = useMemo(
    () => (activeApp ? extractWhatsNewItems(activeApp) : []),
    [activeApp],
  );
  const visibleScreenshots = useMemo(() => {
    if (!activeApp?.screenshots || activeApp.screenshots.length === 0) {
      return [];
    }
    return activeApp.screenshots.filter((url) => !failedScreenshots[url]);
  }, [activeApp?.screenshots, failedScreenshots]);

  const handleShareApp = useCallback(async () => {
    if (!activeApp) {
      return;
    }

    try {
      await Share.share({
        title: activeApp.name,
        message: `${activeApp.name} v${activeApp.version}\n${activeApp.description}\n\n${activeApp.repoUrl}`,
        url: activeApp.repoUrl,
      });
    } catch {
      // Ignore canceled or unavailable share sheets
    }
  }, [activeApp]);

  const actionMeta = ACTION_BUTTON_META[action];
  const isBusy = Boolean(installProgress);
  const primaryLabel = installProgress
    ? formatInstallProgressLabel(installProgress, {
        installing: 'Membuka Installer...',
      })
    : action === 'update' && activeApp
      ? `Update ke v${activeApp.version}`
      : actionMeta.label;

  const handleLightboxMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>, itemCount: number) => {
      if (windowWidth <= 0 || itemCount <= 0) {
        return;
      }
      const nextIndex = Math.round(
        event.nativeEvent.contentOffset.x / windowWidth,
      );
      setLightboxCurrentIndex(
        Math.max(0, Math.min(itemCount - 1, nextIndex)),
      );
    },
    [windowWidth],
  );

  return (
    <>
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
              styles.sheetContainer,
              { transform: [{ translateY: sheetTranslateY }] },
            ]}
          >
            {/* Light Editorial Header */}
            <View style={styles.lightHeader}>
              <View style={styles.handleBar} />

              <View style={styles.headerRow}>
                <View style={styles.heroGroup}>
                  <NeumorphicBox
                    tone="light"
                    variant="raised"
                    borderRadius={RADII.md}
                    contentStyle={styles.iconBox}
                  >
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
                  </NeumorphicBox>

                  <View style={styles.heroInfo}>
                    <View style={styles.titleRow}>
                      <Text style={styles.title} numberOfLines={1}>
                        {activeApp.name}
                      </Text>
                      {activeApp.status === 'beta' ? (
                        <StatusBadge status="beta" />
                      ) : null}
                    </View>
                  </View>
                </View>

                <View style={styles.headerActions}>
                  <NeumorphicButton
                    onPress={() => {
                      void handleShareApp();
                    }}
                    accessibilityLabel={`Bagikan ${activeApp.name}`}
                    tone="light"
                    variant="raised"
                    borderRadius={RADII.pill}
                    contentStyle={styles.closeIconButton}
                  >
                    <Ionicons
                      name="share-social-outline"
                      size={17}
                      color={COLORS.textOnLight}
                    />
                  </NeumorphicButton>

                  <NeumorphicButton
                    onPress={handleRequestClose}
                    accessibilityLabel="Tutup"
                    tone="light"
                    variant="raised"
                    borderRadius={RADII.pill}
                    contentStyle={styles.closeIconButton}
                  >
                    <Ionicons name="close" size={18} color={COLORS.textOnLight} />
                  </NeumorphicButton>
                </View>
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
                {visibleScreenshots.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.screenshotsRow}
                  >
                    {visibleScreenshots.map((uri, index) => (
                      <Pressable
                        key={uri}
                        onPress={() => handleOpenLightbox(index)}
                        accessibilityRole="button"
                        accessibilityLabel={`Perbesar screenshot ${index + 1}`}
                        style={({ pressed }) => [
                          styles.screenshotFrame,
                          pressed && styles.screenshotFramePressed,
                        ]}
                      >
                        <Image
                          source={{ uri }}
                          style={styles.screenshotImage}
                          resizeMode="cover"
                          onError={() => {
                            setFailedScreenshots((prev) => ({
                              ...prev,
                              [uri]: true,
                            }));
                          }}
                        />
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}

                {/* 1. APA YANG BARU? */}
                <View style={styles.block}>
                  <View style={styles.whatsNewTitleRow}>
                    <Ionicons
                      name="sparkles-outline"
                      size={14}
                      color={COLORS.textOnDark}
                    />
                    <Text style={styles.whatsNewLabel}>APA YANG BARU?</Text>
                  </View>
                  <NeumorphicBox
                    tone="dark"
                    variant="raised"
                    borderRadius={RADII.md}
                    contentStyle={styles.whatsNewCard}
                  >
                    {whatsNewItems.map((item, idx) => (
                      <View key={`${idx}-${item}`} style={styles.whatsNewRow}>
                        <View style={styles.whatsNewBullet} />
                        <Text style={styles.whatsNewText}>{item}</Text>
                      </View>
                    ))}
                  </NeumorphicBox>
                </View>

                {/* 2. DESKRIPSI */}
                <View style={styles.block}>
                  <Text style={styles.sectionLabel}>DESKRIPSI</Text>
                  <Text style={styles.descriptionText}>
                    {activeApp.description}
                  </Text>
                </View>

                {/* 3. METADATA VERSI */}
                <NeumorphicBox
                  tone="dark"
                  variant="raised"
                  borderRadius={RADII.md}
                  contentStyle={styles.metaCard}
                >
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Terpasang</Text>
                    <Text style={styles.metaValue}>
                      {installedRecord
                        ? `v${installedRecord.versionName} • Build ${
                            installedRecord.installedVersionCode ?? '-'
                          }`
                        : 'Belum terpasang'}
                    </Text>
                  </View>
                  <View style={styles.metaDivider} />
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Tersedia</Text>
                    <Text style={styles.metaValue}>
                      v{activeApp.version} • Build {activeApp.buildNumber}
                    </Text>
                  </View>
                  <View style={styles.metaDivider} />
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Diperbarui</Text>
                    <Text style={styles.metaValue}>
                      {formatIsoDate(activeApp.updatedAt)}
                    </Text>
                  </View>
                  {typeof activeApp.fileSizeBytes === 'number' &&
                  activeApp.fileSizeBytes > 0 ? (
                    <>
                      <View style={styles.metaDivider} />
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Ukuran</Text>
                        <Text style={styles.metaValue}>
                          {formatBytes(activeApp.fileSizeBytes)}
                        </Text>
                      </View>
                    </>
                  ) : null}
                  {privateAccessLabel ? (
                    <>
                      <View style={styles.metaDivider} />
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Akses</Text>
                        <Text style={styles.metaValue}>
                          {privateAccessLabel === 'INTERNAL'
                            ? 'Internal Developer'
                            : 'Privat'}
                        </Text>
                      </View>
                    </>
                  ) : null}
                  <View style={styles.metaDivider} />
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Paket</Text>
                    <Text style={styles.metaValueMono}>{activeApp.id}</Text>
                  </View>
                </NeumorphicBox>
              </ScrollView>

              <View style={styles.footerActions}>
                <NeumorphicButton
                  onPress={() => onPressRepo(activeApp)}
                  accessibilityRole="link"
                  accessibilityLabel={`Buka repository GitHub ${activeApp.name}`}
                  tone="dark"
                  variant="raised"
                  borderRadius={RADII.pill}
                  contentStyle={styles.repoButton}
                >
                  <Ionicons
                    name="logo-github"
                    size={16}
                    color={COLORS.textOnDark}
                  />
                  <Text style={styles.repoButtonText}>GitHub</Text>
                </NeumorphicButton>

                <NeumorphicButton
                  onPress={() => onPressAction(activeApp, action)}
                  disabled={isBusy}
                  accessibilityLabel={`${primaryLabel} ${activeApp.name}`}
                  tone="dark"
                  variant="raised"
                  backgroundColor={COLORS.textOnDark}
                  borderWidth={0}
                  borderRadius={RADII.pill}
                  style={styles.primaryButtonWrapper}
                  contentStyle={styles.primaryButton}
                >
                  {isBusy ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.canvasDark}
                    />
                  ) : (
                    <Ionicons
                      name={actionMeta.iconName}
                      size={17}
                      color={COLORS.canvasDark}
                    />
                  )}
                  <Text style={styles.primaryButtonText} numberOfLines={1}>
                    {primaryLabel}
                  </Text>
                </NeumorphicButton>
              </View>
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Modal>

    <Modal
      visible={lightboxInitialIndex !== null && visibleScreenshots.length > 0}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleCloseLightbox}
    >
      {lightboxInitialIndex !== null && visibleScreenshots.length > 0 ? (
        <View style={styles.lightboxBackdrop}>
          <FlatList
            data={visibleScreenshots}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(
              lightboxInitialIndex,
              visibleScreenshots.length - 1,
            )}
            getItemLayout={(_, index) => ({
              length: windowWidth,
              offset: windowWidth * index,
              index,
            })}
            keyExtractor={(uri, index) => `${index}-${uri}`}
            onMomentumScrollEnd={(event) =>
              handleLightboxMomentumEnd(event, visibleScreenshots.length)
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.lightboxPage,
                  { width: windowWidth, height: windowHeight },
                ]}
              >
                <Image
                  source={{ uri: item }}
                  style={styles.lightboxImage}
                  resizeMode="contain"
                />
              </View>
            )}
          />

          <View
            pointerEvents="box-none"
            style={[
              styles.lightboxHeader,
              { paddingTop: Math.max(insets.top + SPACING.sm, SPACING.xl) },
            ]}
          >
            <View style={styles.lightboxCounterPill}>
              <Text style={styles.lightboxCounterText}>
                {Math.min(
                  lightboxCurrentIndex + 1,
                  visibleScreenshots.length,
                )}{' '}
                / {visibleScreenshots.length}
              </Text>
            </View>

            <Pressable
              onPress={handleCloseLightbox}
              accessibilityRole="button"
              accessibilityLabel="Tutup penampil gambar"
              hitSlop={10}
              style={({ pressed }) => [
                styles.lightboxCloseButton,
                pressed && styles.lightboxCloseButtonPressed,
              ]}
            >
              <Ionicons name="close" size={20} color={COLORS.textOnDark} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </Modal>
  </>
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
  heroGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    flex: 1,
  },
  iconBox: {
    width: 52,
    height: 52,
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
    color: COLORS.textOnLight,
    fontSize: 21,
    fontWeight: '700',
  },
  heroInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  title: {
    color: COLORS.textOnLight,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  closeIconButton: {
    width: 36,
    height: 36,
  },
  screenshotsRow: {
    gap: SPACING.sm,
    paddingRight: SPACING.xs,
  },
  screenshotFrame: {
    width: 132,
    height: 232,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    backgroundColor: COLORS.darkSurface,
    overflow: 'hidden',
  },
  screenshotFramePressed: {
    opacity: 0.85,
  },
  screenshotImage: {
    width: '100%',
    height: '100%',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: '#0B0D10',
  },
  lightboxPage: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xxl * 2,
  },
  lightboxImage: {
    width: '100%',
    height: '100%',
  },
  lightboxHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xl,
  },
  lightboxCounterPill: {
    backgroundColor: COLORS.darkSurface,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  lightboxCounterText: {
    color: COLORS.textOnDark,
    fontSize: 12.5,
    fontWeight: '600',
  },
  lightboxCloseButton: {
    width: 38,
    height: 38,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.darkSurface,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxCloseButtonPressed: {
    backgroundColor: COLORS.darkElevated,
  },
  darkPanel: {
    backgroundColor: COLORS.canvasDark,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    marginTop: -28,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    flexShrink: 1,
    gap: SPACING.lg,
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
    color: COLORS.textOnDark,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  whatsNewCard: {
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  whatsNewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  whatsNewBullet: {
    width: 5,
    height: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.textOnDark,
    marginTop: 7.5,
  },
  whatsNewText: {
    color: COLORS.textOnDark,
    fontSize: 13.5,
    lineHeight: 20,
    flex: 1,
  },
  sectionLabel: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  descriptionText: {
    color: COLORS.textOnDark,
    fontSize: 13.5,
    lineHeight: 20,
  },
  metaCard: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: SPACING.md,
  },
  metaDivider: {
    height: 1,
    backgroundColor: COLORS.darkBorder,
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
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  repoButton: {
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
  },
  repoButtonText: {
    color: COLORS.textOnDark,
    fontSize: 13.5,
    fontWeight: '600',
  },
  primaryButtonWrapper: {
    flex: 1,
  },
  primaryButton: {
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: SPACING.lg,
  },
  primaryButtonText: {
    color: COLORS.canvasDark,
    fontSize: 14,
    fontWeight: '700',
  },
});
