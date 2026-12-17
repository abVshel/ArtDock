import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, RADII, SPACING } from '../theme/theme';
import { NeumorphicBox, NeumorphicButton } from './Neumorphic';

export type PasscodePromptMode = 'setup-pin' | 'verify-pin' | 'verify-app';

interface PasscodePromptProps {
  visible: boolean;
  mode: PasscodePromptMode;
  appName?: string;
  onCancel: () => void;
  /**
   * Validates or persists the submitted passcode.
   * Return `null` when successful, or an Indonesian error message on failure.
   */
  onSubmit: (passcode: string) => Promise<string | null>;
}

const MIN_PASSCODE_LENGTH = 4;

/**
 * Shared dark editorial overlay dialog used inside `SettingsModal` and
 * `PasscodePromptModal` for setting or verifying Developer PIN / app sandi.
 */
export function PasscodePromptOverlay({
  visible,
  mode,
  appName,
  onCancel,
  onSubmit,
}: PasscodePromptProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setPasscode('');
      setConfirmPasscode('');
      setShowPasscode(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [mode, visible]);

  if (!visible) {
    return null;
  }

  const isSetup = mode === 'setup-pin';
  const title =
    mode === 'setup-pin'
      ? 'Atur PIN Developer'
      : mode === 'verify-pin'
        ? 'Buka Mode Developer'
        : 'Akses Terproteksi';

  const subtitle =
    mode === 'setup-pin'
      ? `Buat PIN atau sandi minimal ${MIN_PASSCODE_LENGTH} karakter untuk mengunci menu Developer.`
      : mode === 'verify-pin'
        ? 'Masukkan PIN atau sandi Developer untuk menampilkan aplikasi privat dan internal.'
        : `Masukkan sandi untuk mengakses ${appName || 'aplikasi privat'}.`;

  const primaryLabel = isSetup ? 'Simpan PIN' : 'Verifikasi';

  const handleConfirmPress = async () => {
    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorMessage('PIN atau sandi tidak boleh kosong.');
      return;
    }

    if (isSetup) {
      if (trimmed.length < MIN_PASSCODE_LENGTH) {
        setErrorMessage(
          `PIN atau sandi minimal ${MIN_PASSCODE_LENGTH} karakter.`,
        );
        return;
      }
      if (trimmed !== confirmPasscode.trim()) {
        setErrorMessage('Konfirmasi PIN tidak cocok.');
        return;
      }
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const error = await onSubmit(trimmed);
      if (error) {
        setErrorMessage(error);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Verifikasi gagal.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.overlayRoot}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onCancel}
        accessibilityLabel="Batalkan verifikasi PIN"
      />

      <NeumorphicBox
        tone="dark"
        variant="raised"
        borderRadius={RADII.xl}
        style={styles.dialogWrapper}
        contentStyle={styles.dialogCard}
      >
        <View style={styles.dialogHeader}>
          <View style={styles.lockIconCircle}>
            <Ionicons
              name={isSetup ? 'key-outline' : 'lock-closed-outline'}
              size={18}
              color={COLORS.textOnDark}
            />
          </View>
          <View style={styles.dialogTitleGroup}>
            <Text style={styles.dialogTitle}>{title}</Text>
            <Text style={styles.dialogSubtitle}>{subtitle}</Text>
          </View>
        </View>

        <View style={styles.fieldsBlock}>
          <View style={styles.inputRow}>
            <TextInput
              value={passcode}
              onChangeText={(text) => {
                setPasscode(text);
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              placeholder={
                isSetup ? 'PIN / Sandi Baru' : 'Masukkan PIN / Sandi'
              }
              placeholderTextColor={COLORS.textOnDarkSecondary}
              secureTextEntry={!showPasscode}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              returnKeyType={isSetup ? 'next' : 'done'}
              onSubmitEditing={() => {
                if (!isSetup) {
                  void handleConfirmPress();
                }
              }}
              style={styles.textInput}
            />
            <Pressable
              onPress={() => setShowPasscode((prev) => !prev)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                showPasscode ? 'Sembunyikan sandi' : 'Tampilkan sandi'
              }
              style={styles.eyeButton}
            >
              <Ionicons
                name={showPasscode ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={COLORS.textOnDarkSecondary}
              />
            </Pressable>
          </View>

          {isSetup ? (
            <View style={styles.inputRow}>
              <TextInput
                value={confirmPasscode}
                onChangeText={(text) => {
                  setConfirmPasscode(text);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                placeholder="Konfirmasi PIN / Sandi"
                placeholderTextColor={COLORS.textOnDarkSecondary}
                secureTextEntry={!showPasscode}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleConfirmPress();
                }}
                style={styles.textInput}
              />
            </View>
          ) : null}

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          <NeumorphicButton
            onPress={onCancel}
            disabled={isSubmitting}
            accessibilityLabel="Batal"
            tone="dark"
            variant="raised"
            backgroundColor={COLORS.darkElevated}
            borderRadius={RADII.pill}
            style={styles.actionWrapper}
            contentStyle={styles.cancelButton}
          >
            <Text style={styles.cancelButtonText}>Batal</Text>
          </NeumorphicButton>

          <NeumorphicButton
            onPress={() => {
              void handleConfirmPress();
            }}
            disabled={isSubmitting}
            accessibilityLabel={primaryLabel}
            tone="dark"
            variant="raised"
            backgroundColor={COLORS.textOnDark}
            borderWidth={0}
            borderRadius={RADII.pill}
            style={styles.actionWrapper}
            contentStyle={styles.submitButton}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={COLORS.canvasDark} />
            ) : (
              <Text style={styles.submitButtonText}>{primaryLabel}</Text>
            )}
          </NeumorphicButton>
        </View>
      </NeumorphicBox>
    </KeyboardAvoidingView>
  );
}

/**
 * Standalone modal wrapper used on `DashboardScreen` when an app with
 * `passcodeHash` requires passcode verification before access or download.
 */
export function PasscodePromptModal(props: PasscodePromptProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={props.onCancel}
    >
      <PasscodePromptOverlay {...props} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.backdrop,
  },
  dialogWrapper: {
    width: '100%',
    maxWidth: 380,
  },
  dialogCard: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  lockIconCircle: {
    width: 38,
    height: 38,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.canvasDark,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogTitleGroup: {
    flex: 1,
    gap: 4,
  },
  dialogTitle: {
    color: COLORS.textOnDark,
    fontSize: 16.5,
    fontWeight: '700',
  },
  dialogSubtitle: {
    color: COLORS.textOnDarkSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  fieldsBlock: {
    gap: SPACING.sm,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.canvasDark,
    borderWidth: 1,
    borderColor: COLORS.darkBorder,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
  },
  textInput: {
    flex: 1,
    color: COLORS.textOnDark,
    fontSize: 14,
    paddingVertical: 11,
  },
  eyeButton: {
    paddingLeft: SPACING.sm,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  actionWrapper: {
    flex: 1,
  },
  cancelButton: {
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
  },
  cancelButtonText: {
    color: COLORS.textOnDark,
    fontSize: 13.5,
    fontWeight: '600',
  },
  submitButton: {
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
  },
  submitButtonText: {
    color: COLORS.canvasDark,
    fontSize: 13.5,
    fontWeight: '700',
  },
});
