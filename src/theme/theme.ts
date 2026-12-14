import { Platform, type ViewStyle } from 'react-native';
import type {
  AppInstallAction,
  AppStatus,
  RegistrySyncStatus,
} from '../types/registry';

/**
 * Crisp Editorial Monochrome palette pairing Soft Light (`#F4F5F7` / `#FFFFFF`)
 * upper zones with Deep Matte Charcoal (`#111317` / `#1A1D24`) content panels.
 */
export const COLORS = {
  canvasLight: '#F4F5F7',
  lightSurface: '#FFFFFF',
  lightTrack: '#E6E9EF',
  lightBorder: '#E2E5EB',
  lightBadgeBg: '#E7EBF1',
  lightBadgeBorder: '#DCE1EA',
  textOnLight: '#111317',
  textOnLightSecondary: '#646B78',
  taglineMuted: '#647080',

  canvasDark: '#111317',
  darkSurface: '#1A1D24',
  darkElevated: '#232730',
  darkSwitchTrackOff: '#1E222B',
  darkBorder: 'rgba(255, 255, 255, 0.08)',
  textOnDark: '#F4F5F7',
  textOnDarkSecondary: '#8B93A1',
  switchThumbOff: '#7A8494',

  statusOnline: '#2E7D5B',
  statusOffline: '#D9383A',
  danger: '#C94A4A',
  backdrop: 'rgba(17, 19, 23, 0.72)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADII = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 32,
  pill: 999,
} as const;

export const FONTS = {
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
} as const;

export const PRESS_SCALE = 0.97;

/**
 * Single-layer crisp surface presets without stacked offset shadow wrappers.
 */
export const FLAT_SURFACES: Record<
  'lightRaised' | 'lightInset' | 'darkRaised' | 'darkInset',
  ViewStyle
> = {
  lightRaised: {
    backgroundColor: COLORS.lightSurface,
    borderWidth: 1,
    borderColor: COLORS.lightBorder,
    elevation: 1,
  },
  lightInset: {
    backgroundColor: COLORS.lightTrack,
    borderWidth: 0,
    elevation: 0,
  },
  darkRaised: {
    backgroundColor: COLORS.darkSurface,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    elevation: 0,
  },
  darkInset: {
    backgroundColor: COLORS.canvasDark,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    elevation: 0,
  },
};

export interface StatusTheme {
  label: string;
  color: string;
  backgroundColor: string;
}

export const STATUS_THEMES: Record<AppStatus, StatusTheme> = {
  development: {
    label: 'DEVELOPMENT',
    color: COLORS.textOnLight,
    backgroundColor: COLORS.lightTrack,
  },
  beta: {
    label: 'BETA',
    color: COLORS.textOnLight,
    backgroundColor: COLORS.lightTrack,
  },
  stable: {
    label: 'STABLE',
    color: COLORS.textOnLight,
    backgroundColor: COLORS.lightTrack,
  },
  production: {
    label: 'PRODUCTION',
    color: COLORS.textOnLight,
    backgroundColor: COLORS.lightTrack,
  },
};

export interface SyncTheme {
  label: string;
  dotColor: string;
  textColor: string;
}

export const SYNC_STATUS_THEMES: Record<RegistrySyncStatus, SyncTheme> = {
  idle: {
    label: 'Online',
    dotColor: COLORS.statusOnline,
    textColor: COLORS.textOnLight,
  },
  syncing: {
    label: 'Syncing...',
    dotColor: COLORS.textOnLight,
    textColor: COLORS.textOnLight,
  },
  synced: {
    label: 'Online',
    dotColor: COLORS.statusOnline,
    textColor: COLORS.textOnLight,
  },
  cached: {
    label: 'Online',
    dotColor: COLORS.statusOnline,
    textColor: COLORS.textOnLight,
  },
  offline: {
    label: 'Offline',
    dotColor: COLORS.statusOffline,
    textColor: COLORS.statusOffline,
  },
  error: {
    label: 'Offline',
    dotColor: COLORS.statusOffline,
    textColor: COLORS.statusOffline,
  },
};

export interface ActionButtonTheme {
  label: string;
  iconName: 'download-outline' | 'arrow-up-circle-outline' | 'open-outline';
}

export const ACTION_BUTTON_META: Record<AppInstallAction, ActionButtonTheme> = {
  install: {
    label: 'Install',
    iconName: 'download-outline',
  },
  update: {
    label: 'Update',
    iconName: 'arrow-up-circle-outline',
  },
  open: {
    label: 'Buka',
    iconName: 'open-outline',
  },
};
