import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ACTION_BUTTON_THEMES,
  COLORS,
  RADII,
  SPACING,
} from '../constants/theme';
import { isSelfArtDockApp } from '../services/registryService';
import type {
  AppInstallAction,
  AppInstallProgress,
  RegistryApp,
} from '../types/registry';

interface AppCardProps {
  app: RegistryApp;
  action: AppInstallAction;
  installProgress?: AppInstallProgress | null;
  isAnyBusy?: boolean;
  onPressCard: (app: RegistryApp) => void;
  onPressAction: (app: RegistryApp, action: AppInstallAction) => void;
}

const FALLBACK_PALETTES = [
  { bg: 'rgba(6, 182, 212, 0.16)', border: 'rgba(6, 182, 212, 0.36)', text: '#22D3EE' },
  { bg: 'rgba(59, 130, 246, 0.16)', border: 'rgba(59, 130, 246, 0.36)', text: '#60A5FA' },
  { bg: 'rgba(139, 92, 246, 0.16)', border: 'rgba(139, 92, 246, 0.36)', text: '#A78BFA' },
  { bg: 'rgba(16, 185, 129, 0.16)', border: 'rgba(16, 185, 129, 0.36)', text: '#34D399' },
] as const;

function getFallbackPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
}

/**
 * Minimalist consumer application card displaying only essential items:
 * app icon, app name, version badge, and the primary action button
 * (`Install`, `Update`, or `Buka`) with smooth download progress bar.
 */
export function AppCard({
  app,
  action,
  installProgress,
  isAnyBusy = false,
  onPressCard,
  onPressAction,
}: AppCardProps) {
  const [iconLoadFailed, setIconLoadFailed] = useState(false);
  const showFallbackIcon = iconLoadFailed || !app.iconUrl.trim();
  const actionTheme = ACTION_BUTTON_THEMES[action];
  const initialLetter = app.name.trim().charAt(0).toUpperCase() || '?';
  const fallbackPalette = getFallbackPalette(app.id);

  const isBusy = Boolean(installProgress);
  const isSelfInstalled = isSelfArtDockApp(app.id) && action === 'open';
  const percentage = installProgress
    ? Math.round(installProgress.progress * 100)
    : 0;
  const buttonDisabled =
    isBusy || isSelfInstalled || (isAnyBusy && action !== 'open');

  const primaryButtonLabel = isBusy
    ? installProgress?.phase === 'downloading'
      ? `Mengunduh ${percentage}%`
      : 'Membuka Installer...'
    : isSelfInstalled
      ? 'Terpasang'
      : actionTheme.label;
  const primaryIconName = isSelfInstalled
    ? ('checkmark-circle-outline' as const)
    : actionTheme.iconName;

  return (
    <Pressable
      onPress={() => onPressCard(app)}
      accessibilityRole="button"
      accessibilityLabel={`Lihat detail ${app.name}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.mainRow}>
        <View
          style={[
            styles.iconContainer,
            showFallbackIcon && {
              backgroundColor: fallbackPalette.bg,
              borderColor: fallbackPalette.border,
            },
          ]}
        >
          {showFallbackIcon ? (
            <Text
              style={[
                styles.iconFallbackText,
                { color: fallbackPalette.text },
              ]}
            >
              {initialLetter}
            </Text>
          ) : (
            <Image
              source={{ uri: app.iconUrl }}
              style={styles.iconImage}
              onError={() => setIconLoadFailed(true)}
            />
          )}
        </View>

        <View style={styles.infoBlock}>
          <View style={styles.titleLine}>
            <Text style={styles.appName} numberOfLines={1}>
              {app.name}
            </Text>
            <View style={styles.versionBadge}>
              <Text style={styles.versionText}>v{app.version}</Text>
            </View>
          </View>

          <Text style={styles.description} numberOfLines={2}>
            {app.description}
          </Text>
        </View>

        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            onPressAction(app, action);
          }}
          disabled={buttonDisabled}
          accessibilityRole="button"
          accessibilityLabel={`${primaryButtonLabel} ${app.name}`}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: actionTheme.backgroundColor,
              borderColor: actionTheme.borderColor,
            },
            pressed && !buttonDisabled && styles.buttonPressed,
            isBusy && styles.actionButtonDisabled,
            isSelfInstalled && styles.actionButtonSelfInstalled,
          ]}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={actionTheme.textColor} />
          ) : (
            <Ionicons
              name={primaryIconName}
              size={15}
              color={actionTheme.textColor}
            />
          )}
          <Text
            style={[styles.actionButtonText, { color: actionTheme.textColor }]}
            numberOfLines={1}
          >
            {primaryButtonLabel}
          </Text>
        </Pressable>
      </View>

      {installProgress ? (
        <View style={styles.progressContainer}>
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${percentage}%` }]}
            />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  cardPressed: {
    backgroundColor: COLORS.cardElevated,
    borderColor: COLORS.borderStrong,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconContainer: {
    width: 50,
    height: 50,
    borderRadius: 14,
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
  iconFallbackText: {
    fontSize: 20,
    fontWeight: '700',
  },
  infoBlock: {
    flex: 1,
    justifyContent: 'center',
    gap: 4,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  appName: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  description: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 16.5,
  },
  versionBadge: {
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexShrink: 0,
  },
  versionText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    minWidth: 86,
    maxWidth: 164,
  },
  actionButtonDisabled: {
    opacity: 0.72,
  },
  actionButtonSelfInstalled: {
    opacity: 0.88,
  },
  actionButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: 0.78,
  },
  progressContainer: {
    paddingTop: 2,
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
});
