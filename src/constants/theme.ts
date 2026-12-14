import type { AppInstallAction, AppStatus, RegistrySyncStatus } from '../types/registry';

export const COLORS = {
  background: '#0B0F19',
  card: '#111827',
  cardElevated: '#172033',
  border: '#1E293B',
  borderStrong: '#2A3950',
  accent: '#06B6D4',
  accentSoft: 'rgba(6, 182, 212, 0.14)',
  accentBorder: 'rgba(6, 182, 212, 0.38)',
  accentText: '#042028',
  success: '#10B981',
  successText: '#34D399',
  successSoft: 'rgba(16, 185, 129, 0.15)',
  successBorder: 'rgba(16, 185, 129, 0.42)',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  backdrop: 'rgba(4, 7, 14, 0.8)',
  warning: '#F59E0B',
  warningText: '#FBBF24',
  warningSoft: 'rgba(245, 158, 11, 0.15)',
  warningBorder: 'rgba(245, 158, 11, 0.45)',
  info: '#38BDF8',
  danger: '#F87171',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 999,
} as const;

export interface StatusTheme {
  label: string;
  color: string;
  backgroundColor: string;
  borderColor: string;
}

export const STATUS_THEMES: Record<AppStatus, StatusTheme> = {
  development: {
    label: 'DEVELOPMENT',
    color: '#FBBF24',
    backgroundColor: 'rgba(245, 158, 11, 0.13)',
    borderColor: 'rgba(245, 158, 11, 0.34)',
  },
  beta: {
    label: 'BETA',
    color: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.13)',
    borderColor: 'rgba(56, 189, 248, 0.34)',
  },
  stable: {
    label: 'STABLE',
    color: '#34D399',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.38)',
  },
  production: {
    label: 'PRODUCTION',
    color: '#34D399',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.38)',
  },
};

export interface SyncTheme {
  label: string;
  dotColor: string;
  textColor: string;
}

export const SYNC_STATUS_THEMES: Record<RegistrySyncStatus, SyncTheme> = {
  idle: {
    label: 'Menunggu',
    dotColor: COLORS.textMuted,
    textColor: COLORS.textSecondary,
  },
  syncing: {
    label: 'Memeriksa...',
    dotColor: COLORS.info,
    textColor: COLORS.info,
  },
  synced: {
    label: 'Terhubung',
    dotColor: COLORS.success,
    textColor: COLORS.textSecondary,
  },
  cached: {
    label: 'Tersimpan',
    dotColor: COLORS.accent,
    textColor: COLORS.textSecondary,
  },
  offline: {
    label: 'Offline',
    dotColor: COLORS.warning,
    textColor: COLORS.warningText,
  },
  error: {
    label: 'Gagal memuat',
    dotColor: COLORS.danger,
    textColor: COLORS.danger,
  },
};

export interface ActionButtonTheme {
  label: string;
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  iconName: 'download-outline' | 'arrow-up-circle-outline' | 'open-outline';
}

export const ACTION_BUTTON_THEMES: Record<AppInstallAction, ActionButtonTheme> = {
  install: {
    label: 'Install',
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
    textColor: COLORS.accentText,
    iconName: 'download-outline',
  },
  update: {
    label: 'Update',
    backgroundColor: COLORS.warningSoft,
    borderColor: COLORS.warningBorder,
    textColor: COLORS.warningText,
    iconName: 'arrow-up-circle-outline',
  },
  open: {
    label: 'Buka',
    backgroundColor: COLORS.successSoft,
    borderColor: COLORS.successBorder,
    textColor: COLORS.successText,
    iconName: 'open-outline',
  },
};
