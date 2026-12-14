import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADII, SPACING, STATUS_THEMES } from '../theme/theme';
import type { AppStatus } from '../types/registry';

interface StatusBadgeProps {
  status: AppStatus;
}

/**
 * Displays a crisp monochrome pill badge for release channels such as `BETA`.
 */
export function StatusBadge({ status }: StatusBadgeProps) {
  const theme = STATUS_THEMES[status] ?? STATUS_THEMES.stable;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: theme.backgroundColor,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: theme.color }]} />
      <Text style={[styles.label, { color: theme.color }]}>{theme.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.lightBorder,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: RADII.pill,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
