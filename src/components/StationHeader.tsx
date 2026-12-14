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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLORS,
  RADII,
  SPACING,
  SYNC_STATUS_THEMES,
} from '../theme/theme';
import type { AppFilterTab, RegistrySyncState } from '../types/registry';
import { ArtDockLogo } from './ArtDockLogo';
import { NeumorphicButton } from './Neumorphic';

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

/**
 * Crisp Editorial Monochrome light header (`#F4F5F7`) featuring the vector
 * ArtDock mark, clean white bordered circular action buttons, and a single-layer
 * `#E6E9EF` segmented pill bar with a `#FFFFFF` animated active indicator.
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
  const insets = useSafeAreaInsets();
  const syncTheme = SYNC_STATUS_THEMES[syncState.status];
  const isSyncing = syncState.status === 'syncing';

  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const hasInitializedIndicatorRef = useRef(false);

  const tabWidth = trackWidth > 0 ? trackWidth / FILTER_OPTIONS.length : 0;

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

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Math.abs(nextWidth - trackWidth) > 0.5) {
      setTrackWidth(nextWidth);
    }
  };

  return (
    <View
      style={[
        styles.wrapper,
        { paddingTop: Math.max(insets.top, SPACING.md) + SPACING.xs },
      ]}
    >
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <ArtDockLogo size={40} tone="light" />
          <View style={styles.brandText}>
            <Text style={styles.title} numberOfLines={1}>
              ArtDock
            </Text>
            <View style={styles.subtitleRow}>
              <Text style={styles.tagline} numberOfLines={1}>
                App Station
              </Text>
              <View style={styles.statusBadge}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: syncTheme.dotColor },
                  ]}
                />
                <Text
                  style={[styles.statusBadgeText, { color: syncTheme.textColor }]}
                  numberOfLines={1}
                >
                  {syncTheme.label}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.iconActions}>
          <NeumorphicButton
            onPress={onPressRefresh}
            disabled={isSyncing}
            accessibilityLabel="Periksa pembaruan"
            tone="light"
            variant="raised"
            borderRadius={RADII.pill}
            contentStyle={styles.iconButton}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={COLORS.textOnLight} />
            ) : (
              <Ionicons
                name="refresh-outline"
                size={19}
                color={COLORS.textOnLight}
              />
            )}
          </NeumorphicButton>

          <NeumorphicButton
            onPress={onPressSettings}
            accessibilityLabel={
              hasSelfUpdate
                ? 'Pengaturan, pembaruan ArtDock tersedia'
                : 'Pengaturan'
            }
            tone="light"
            variant="raised"
            borderRadius={RADII.pill}
            contentStyle={styles.iconButton}
          >
            <Ionicons
              name="settings-outline"
              size={19}
              color={COLORS.textOnLight}
            />
            {hasSelfUpdate ? <View style={styles.settingsUpdateDot} /> : null}
          </NeumorphicButton>
        </View>
      </View>

      {(syncState.status === 'offline' || syncState.status === 'error') &&
      syncState.errorMessage ? (
        <View style={styles.diagnosticBanner}>
          <Ionicons
            name="cloud-offline-outline"
            size={16}
            color={COLORS.danger}
          />
          <Text style={styles.diagnosticText} numberOfLines={2}>
            {syncState.errorMessage}
          </Text>
        </View>
      ) : null}

      <View style={styles.segmentedContainer}>
        <View style={styles.segmentedTrack} onLayout={handleTrackLayout}>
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

          <View style={styles.tabsOverlayRow}>
            {FILTER_OPTIONS.map((tab) => {
              const selected = activeFilter === tab.key;
              const count = counts[tab.key];
              const isUpdateAlert =
                tab.key === 'updates' && count > 0 && !selected;

              return (
                <Pressable
                  key={tab.key}
                  onPress={() => onSelectFilter(tab.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={styles.segmentPill}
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
                      isUpdateAlert && styles.countPillUpdateAlert,
                    ]}
                  >
                    <Text
                      style={[
                        styles.countText,
                        selected && styles.countTextActive,
                        isUpdateAlert && styles.countTextUpdateAlert,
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.canvasLight,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.lg + 28,
    gap: SPACING.lg,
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
    gap: 3,
  },
  title: {
    color: COLORS.textOnLight,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  tagline: {
    color: COLORS.taglineMuted,
    fontSize: 12.5,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.lightBadgeBg,
    borderWidth: 1,
    borderColor: COLORS.lightBadgeBorder,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
  },
  settingsUpdateDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 9,
    height: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.textOnLight,
    borderWidth: 1.5,
    borderColor: COLORS.lightSurface,
  },
  diagnosticBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.lightSurface,
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  diagnosticText: {
    color: COLORS.textOnLight,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    flex: 1,
  },
  segmentedContainer: {
    backgroundColor: COLORS.lightTrack,
    borderRadius: RADII.pill,
    padding: 4,
  },
  segmentedTrack: {
    position: 'relative',
    flexDirection: 'row',
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.lightSurface,
    borderWidth: 1,
    borderColor: COLORS.lightBorder,
    elevation: 1,
    zIndex: 0,
  },
  tabsOverlayRow: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'transparent',
    zIndex: 2,
    elevation: 2,
  },
  segmentPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADII.pill,
  },
  segmentLabel: {
    color: COLORS.textOnLightSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentLabelActive: {
    color: COLORS.textOnLight,
    fontWeight: '700',
  },
  countPill: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.canvasLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillActive: {
    backgroundColor: COLORS.lightTrack,
  },
  countPillUpdateAlert: {
    backgroundColor: COLORS.textOnLight,
  },
  countText: {
    color: COLORS.textOnLightSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  countTextActive: {
    color: COLORS.textOnLight,
  },
  countTextUpdateAlert: {
    color: COLORS.lightSurface,
  },
});
