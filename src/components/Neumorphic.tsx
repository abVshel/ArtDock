import React, { useRef } from 'react';
import {
  type AccessibilityRole,
  Animated,
  type GestureResponderEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { FLAT_SURFACES, PRESS_SCALE, RADII } from '../theme/theme';

export type SurfaceTone = 'light' | 'dark';
export type SurfaceVariant = 'raised' | 'inset';

interface NeumorphicBoxProps {
  tone?: SurfaceTone;
  variant?: SurfaceVariant;
  borderRadius?: number;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
  children?: React.ReactNode;
}

/**
 * Crisp single-layer flat surface container (`#FFFFFF`/`#E2E5EB` on light,
 * `#1A1D24`/`rgba(255,255,255,0.08)` on dark) without stacked shadow layers.
 */
export function NeumorphicBox({
  tone = 'dark',
  variant = 'raised',
  borderRadius = RADII.md,
  backgroundColor,
  borderColor,
  borderWidth,
  style,
  contentStyle,
  pointerEvents,
  children,
}: NeumorphicBoxProps) {
  const baseSurface =
    tone === 'light'
      ? variant === 'raised'
        ? FLAT_SURFACES.lightRaised
        : FLAT_SURFACES.lightInset
      : variant === 'raised'
        ? FLAT_SURFACES.darkRaised
        : FLAT_SURFACES.darkInset;

  const overrideStyle: ViewStyle = {
    ...(backgroundColor !== undefined ? { backgroundColor } : null),
    ...(borderColor !== undefined ? { borderColor } : null),
    ...(borderWidth !== undefined ? { borderWidth } : null),
  };

  return (
    <View
      pointerEvents={pointerEvents}
      style={[
        baseSurface,
        { borderRadius },
        overrideStyle,
        style,
        contentStyle,
      ]}
    >
      {children}
    </View>
  );
}

interface NeumorphicButtonProps {
  onPress: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  tone?: SurfaceTone;
  variant?: SurfaceVariant;
  borderRadius?: number;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Crisp flat pill button (`borderRadius: 999`) with smooth `0.97` spring scale
 * press feedback and zero extra backplate layers.
 */
export function NeumorphicButton({
  onPress,
  disabled = false,
  tone = 'light',
  variant = 'raised',
  borderRadius = RADII.pill,
  backgroundColor,
  borderColor,
  borderWidth,
  accessibilityRole = 'button',
  accessibilityLabel,
  style,
  contentStyle,
  children,
}: NeumorphicButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateScale = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 45,
      bounciness: 0,
    }).start();
  };

  const baseSurface =
    tone === 'light'
      ? variant === 'raised'
        ? FLAT_SURFACES.lightRaised
        : FLAT_SURFACES.lightInset
      : variant === 'raised'
        ? FLAT_SURFACES.darkRaised
        : FLAT_SURFACES.darkInset;

  const overrideStyle: ViewStyle = {
    ...(backgroundColor !== undefined ? { backgroundColor } : null),
    ...(borderColor !== undefined ? { borderColor } : null),
    ...(borderWidth !== undefined ? { borderWidth } : null),
  };

  return (
    <Animated.View
      style={[
        style,
        disabled && styles.disabled,
        { transform: [{ scale }] },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          if (!disabled) {
            animateScale(PRESS_SCALE);
          }
        }}
        onPressOut={() => {
          animateScale(1);
        }}
        disabled={disabled}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          styles.buttonContent,
          baseSurface,
          { borderRadius },
          overrideStyle,
          contentStyle,
          pressed && !disabled && styles.pressed,
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
  },
  disabled: {
    opacity: 0.48,
  },
});
