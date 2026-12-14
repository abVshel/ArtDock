import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ACTION_BUTTON_THEMES,
  COLORS,
  RADII,
  SPACING,
} from '../constants/theme';
import { formatIsoDate } from '../services/registryService';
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
 * Bottom sheet displaying comprehensive application details: icon, full
 * description, full release notes, last updated date, GitHub repository link,
 * and primary install/update/open action.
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
  const [iconLoadFailed, setIconLoadFailed] = useState(false);

  useEffect(() => {
    setIconLoadFailed(false);
  }, [app?.id, app?.iconUrl]);

  const actionTheme = ACTION_BUTTON_THEMES[action];
  const isBusy = Boolean(installProgress);
  const percentage = installProgress
    ? Math.round(installProgress.progress * 100)
    : 0;
  const primaryLabel = isBusy
    ? installProgress?.phase === 'downloading'
      ? `Mengunduh ${percentage}%`
      : 'Membuka Installer...'
    : action === 'update' && app
      ? `Update ke v${app.version}`
      : actionTheme.label;

  return (
    <Modal
      visible={app !== null}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Tutup detail aplikasi"
        />

        {app ? (
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
            ]}
          >
            <View style={styles.handleBar} />

            <View style={styles.header}>
              <View style={styles.heroGroup}>
                <View style={styles.iconBox}>
                  {iconLoadFailed ? (
                    <Text style={styles.iconFallback}>
                      {app.name.trim().charAt(0).toUpperCase() || '?'}
                    </Text>
                  ) : (
                    <Image
                      source={{ uri: app.iconUrl }}
                      style={styles.iconImage}
                      onError={() => setIconLoadFailed(true)}
                    />
                  )}
                </View>

                <View style={styles.heroInfo}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title} numberOfLines={1}>
                      {app.name}
                    </Text>
                    <StatusBadge status={app.status} />
                  </View>
                  <Text style={styles.versionSubtitle}>
                    Tersedia: v{app.version} (build {app.buildNumber})
                    {installedRecord
                      ? ` • Terpasang: v${installedRecord.versionName} (build ${
                          installedRecord.installedVersionCode ?? '-'
                        })`
                      : ''}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={onClose}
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
              <View style={styles.block}>
                <Text style={styles.sectionLabel}>Deskripsi</Text>
                <Text style={styles.descriptionText}>{app.description}</Text>
              </View>

              <View style={styles.block}>
                <Text style={styles.sectionLabel}>Catatan Rilis</Text>
                <View style={styles.changelogSurface}>
                  <Text style={styles.changelogBody}>{app.changelog}</Text>
                </View>
              </View>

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
                    v{app.version} (build {app.buildNumber})
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Diperbarui</Text>
                  <Text style={styles.metaValue}>
                    {formatIsoDate(app.updatedAt)}
                  </Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Package ID</Text>
                  <Text style={styles.metaValueMono}>{app.id}</Text>
                </View>
              </View>
            </ScrollView>

            <View style={styles.footerActions}>
              <Pressable
                onPress={() => onPressRepo(app)}
                accessibilityRole="link"
                accessibilityLabel={`Buka repository GitHub ${app.name}`}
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
                onPress={() => onPressAction(app, action)}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel={`${primaryLabel} ${app.name}`}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: actionTheme.backgroundColor,
                    borderColor: actionTheme.borderColor,
                  },
                  pressed && !isBusy && styles.pressed,
                  isBusy && styles.disabled,
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator
                    size="small"
                    color={actionTheme.textColor}
                  />
                ) : (
                  <Ionicons
                    name={actionTheme.iconName}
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
          </View>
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
    maxHeight: '84%',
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
    fontSize: 13.5,
    lineHeight: 21,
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
});
