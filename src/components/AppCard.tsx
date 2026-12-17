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
import { formatInstallProgressLabel } from '../services/apkInstallerService';
import { getPrivateAppBadgeLabel } from '../services/registryService';
import {
  ACTION_BUTTON_META,
  COLORS,
  FLAT_SURFACES,
  RADII,
  SPACING,
} from '../theme/theme';
import type {
  AppInstallAction,
  AppInstallProgress,
  RegistryApp,
} from '../types/registry';
import { NeumorphicButton } from './Neumorphic';

interface AppCardProps {
  app: RegistryApp;
  action: AppInstallAction;
  installProgress?: AppInstallProgress | null;
  isAnyBusy?: boolean;
  onPressCard: (app: RegistryApp) => void;
  onPressAction: (app: RegistryApp, action: AppInstallAction) => void;
}

/**
 * Crisp Editorial Monochrome application card (`#1A1D24`, `borderRadius: 20`,
 * 1px hairline border) with a `#111317` icon slot and high-contrast `#F4F5F7`
 * pill CTAs for `Install` / `Update`.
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
  const actionMeta = ACTION_BUTTON_META[action];
  const initialLetter = app.name.trim().charAt(0).toUpperCase() || '?';

  const isBusy = Boolean(installProgress);
  const percentage = installProgress
    ? Math.max(0, Math.min(100, Math.round(installProgress.progress * 100)))
    : 0;
  const buttonDisabled = isBusy || (isAnyBusy && action !== 'open');

  const primaryButtonLabel = installProgress
    ? formatInstallProgressLabel(installProgress, {
        installing: 'Installer...',
      })
    : actionMeta.label;

  const isPrimaryAction = action === 'install' || action === 'update';
  const buttonTextColor = isPrimaryAction
    ? COLORS.canvasDark
    : COLORS.textOnDark;
  const privateBadgeLabel = getPrivateAppBadgeLabel(app);

  return (
    <Pressable
      onPress={() => onPressCard(app)}
      accessibilityRole="button"
      accessibilityLabel={`Lihat detail ${app.name}`}
      style={({ pressed }) => [
        FLAT_SURFACES.darkRaised,
        styles.card,
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.mainRow}>
        <View style={styles.iconContainer}>
          {showFallbackIcon ? (
            <Text style={styles.iconFallbackText}>{initialLetter}</Text>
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
              <Text
                style={[
                  styles.versionText,
                  action === 'update' && styles.versionTextHighlight,
                ]}
              >
                v{app.version}
              </Text>
            </View>
          </View>

          {privateBadgeLabel ? (
            <View style={styles.privateBadgeRow}>
              <View style={styles.privateBadge}>
                <Ionicons
                  name="lock-closed"
                  size={9.5}
                  color={COLORS.textOnDark}
                />
                <Text style={styles.privateBadgeText}>{privateBadgeLabel}</Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.description} numberOfLines={2}>
            {app.description}
          </Text>
        </View>

        <NeumorphicButton
          onPress={(event) => {
            event.stopPropagation();
            onPressAction(app, action);
          }}
          disabled={buttonDisabled}
          accessibilityLabel={`${primaryButtonLabel} ${app.name}`}
          tone="dark"
          variant="raised"
          backgroundColor={
            isPrimaryAction ? COLORS.textOnDark : COLORS.darkElevated
          }
          borderWidth={isPrimaryAction ? 0 : 1}
          borderColor={isPrimaryAction ? undefined : COLORS.darkBorder}
          borderRadius={RADII.pill}
          contentStyle={styles.actionButton}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={buttonTextColor} />
          ) : (
            <Ionicons
              name={actionMeta.iconName}
              size={15}
              color={buttonTextColor}
            />
          )}
          <Text
            style={[styles.actionButtonText, { color: buttonTextColor }]}
            numberOfLines={1}
          >
            {primaryButtonLabel}
          </Text>
        </NeumorphicButton>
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
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  cardPressed: {
    backgroundColor: COLORS.darkElevated,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.canvasDark,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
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
    color: COLORS.textOnDark,
    fontSize: 19,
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
    color: COLORS.textOnDark,
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  description: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12.5,
    lineHeight: 17.5,
  },
  versionBadge: {
    backgroundColor: COLORS.canvasDark,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexShrink: 0,
  },
  versionText: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  versionTextHighlight: {
    color: COLORS.textOnDark,
  },
  privateBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  privateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.darkElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: RADII.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  privateBadgeText: {
    color: COLORS.textOnDark,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  actionButton: {
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 14,
    minWidth: 84,
    maxWidth: 168,
  },
  actionButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  progressContainer: {
    paddingTop: 2,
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
});
