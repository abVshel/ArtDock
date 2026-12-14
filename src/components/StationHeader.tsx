import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  COLORS,
  RADII,
  SPACING,
  SYNC_STATUS_THEMES,
} from '../constants/theme';
import { formatRelativeSyncTime } from '../services/registryService';
import type { AppFilterTab, RegistrySyncState } from '../types/registry';
import { ArtDockLogo } from './ArtDockLogo';

interface FilterCounts {
  all: number;
  installed: number;
  updates: number;
}

interface StationHeaderProps {
  syncState: RegistrySyncState;
  activeFilter: AppFilterTab;
  counts: FilterCounts;
  hasSelfUpdate: boolean;
  onSelectFilter: (filter: AppFilterTab) => void;
  onPressRefresh: () => void;
  onPressSettings: () => void;
}

const FILTER_OPTIONS: { key: AppFilterTab; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'installed', label: 'Terpasang' },
  { key: 'updates', label: 'Update' },
];

const SEGMENT_PADDING = 4;

/**
 * Clean consumer header featuring the ArtDock emblem, title, subtle sync
 * status indicator, Refresh/Settings icon actions, and animated filter pills.
 */
export function StationHeader({
  syncState,
  activeFilter,
  counts,
  hasSelfUpdate,
  onSelectFilter,
  onPressRefresh,
  onPressSettings,
}: StationHeaderProps) {
  const syncTheme = SYNC_STATUS_THEMES[syncState.status];
  const isSyncing = syncState.status === 'syncing';
  const timeText = formatRelativeSyncTime(syncState.lastSyncedAt);

  const [containerWidth, setContainerWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const hasInitializedIndicatorRef = useRef(false);

  const tabWidth =
    containerWidth > SEGMENT_PADDING * 2
      ? (containerWidth - SEGMENT_PADDING * 2) / FILTER_OPTIONS.length
      : 0;

  const activeIndex = Math.max(
    0,
    FILTER_OPTIONS.findIndex((tab) => tab.key === activeFilter),
  );

  useEffect(() => {
    if (tabWidth <= 0) {
      return;
    }

    const targetX = activeIndex * tabWidth;
    if (!hasInitializedIndicatorRef.current) {
      hasInitializedIndicatorRef.current = true;
      translateX.setValue(targetX);
      return;
    }

    Animated.spring(translateX, {
      toValue: targetX,
      useNativeDriver: true,
      damping: 20,
      stiffness: 240,
      mass: 0.85,
    }).start();
  }, [activeIndex, tabWidth, translateX]);

  const handleSegmentedLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Math.abs(nextWidth - containerWidth) > 0.5) {
      setContainerWidth(nextWidth);
    }
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <ArtDockLogo size={40} />
          <View style={styles.brandText}>
            <Text style={styles.title} numberOfLines={1}>
              ArtDock
            </Text>
            <View style={styles.statusLine}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: syncTheme.dotColor },
                ]}
              />
              <Text
                style={[styles.statusText, { color: syncTheme.textColor }]}
                numberOfLines={1}
              >
                {isSyncing
                  ? syncTheme.label
                  : `${syncTheme.label} • ${timeText}`}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.iconActions}>
          <Pressable
            onPress={onPressRefresh}
            disabled={isSyncing}
            accessibilityRole="button"
            accessibilityLabel="Periksa pembaruan"
            style={({ pressed }) => [
              styles.iconButton,
              pressed && !isSyncing && styles.buttonPressed,
              isSyncing && styles.buttonDisabled,
            ]}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={COLORS.accent} />
            ) : (
              <Ionicons
                name="refresh-outline"
                size={19}
                color={COLORS.textPrimary}
              />
            )}
          </Pressable>

          <Pressable
            onPress={onPressSettings}
            accessibilityRole="button"
            accessibilityLabel={
              hasSelfUpdate
                ? 'Pengaturan, pembaruan ArtDock tersedia'
                : 'Pengaturan'
            }
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Ionicons
              name="settings-outline"
              size={19}
              color={COLORS.textPrimary}
            />
            {hasSelfUpdate ? <View style={styles.settingsUpdateDot} /> : null}
          </Pressable>
        </View>
      </View>

      {(syncState.status === 'offline' || syncState.status === 'error') &&
      syncState.errorMessage ? (
        <View style={styles.diagnosticBanner}>
          <Ionicons
            name="cloud-offline-outline"
            size={15}
            color={COLORS.warningText}
          />
          <Text style={styles.diagnosticText} numberOfLines={2}>
            {syncState.errorMessage}
          </Text>
        </View>
      ) : null}

      <View
        style={styles.segmentedContainer}
        onLayout={handleSegmentedLayout}
      >
        {tabWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeIndicator,
              {
                width: tabWidth,
                transform: [{ translateX }],
              },
            ]}
          />
        ) : null}

        {FILTER_OPTIONS.map((tab) => {
          const selected = activeFilter === tab.key;
          const count = counts[tab.key];
          return (
            <Pressable
              key={tab.key}
              onPress={() => onSelectFilter(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.segmentPill,
                pressed && !selected && styles.buttonPressed,
              ]}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  selected && styles.segmentLabelActive,
                ]}
              >
                {tab.label}
              </Text>
              <View
                style={[
                  styles.countPill,
                  selected && styles.countPillActive,
                  tab.key === 'updates' &&
                    count > 0 &&
                    !selected &&
                    styles.countPillUpdateAlert,
                ]}
              >
                <Text
                  style={[
                    styles.countText,
                    selected && styles.countTextActive,
                    tab.key === 'updates' &&
                      count > 0 &&
                      !selected &&
                      styles.countTextUpdateAlert,
                  ]}
                >
                  {count}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    flex: 1,
  },
  brandText: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.full,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsUpdateDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: RADII.full,
    backgroundColor: COLORS.accent,
    borderWidth: 1.5,
    borderColor: COLORS.card,
  },
  buttonPressed: {
    opacity: 0.76,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  diagnosticBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  diagnosticText: {
    color: COLORS.warningText,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    flex: 1,
  },
  segmentedContainer: {
    position: 'relative',
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SEGMENT_PADDING,
    overflow: 'hidden',
  },
  activeIndicator: {
    position: 'absolute',
    top: SEGMENT_PADDING,
    bottom: SEGMENT_PADDING,
    left: SEGMENT_PADDING,
    borderRadius: RADII.full,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  segmentPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.full,
  },
  segmentLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentLabelActive: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  countPill: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: RADII.full,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillActive: {
    backgroundColor: COLORS.accentSoft,
  },
  countPillUpdateAlert: {
    backgroundColor: COLORS.warningSoft,
  },
  countText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  countTextActive: {
    color: COLORS.accent,
  },
  countTextUpdateAlert: {
    color: COLORS.warningText,
  },
});
