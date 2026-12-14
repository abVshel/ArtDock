import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, STATUS_THEMES } from '../constants/theme';
import type { AppStatus } from '../types/registry';

interface StatusBadgeProps {
  status: AppStatus;
}

/**
 * Displays a color-coded release channel badge (`DEVELOPMENT`, `BETA`, or `STABLE`).
 */
export function StatusBadge({ status }: StatusBadgeProps) {
  const theme = STATUS_THEMES[status] ?? STATUS_THEMES.stable;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: theme.backgroundColor,
          borderColor: theme.borderColor,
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
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
});
