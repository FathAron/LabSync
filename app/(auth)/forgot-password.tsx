import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppCard, AppInput, SuccessCheckmark } from '../../src/components/ui';
import { useApp } from '../../src/context/AppContext';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../src/styles/theme';

/**
 * Komponen layar untuk mengatur ulang kata sandi pengguna melalui email terdaftar.
 * - Tugas: Menampilkan form permintaan tautan reset kata sandi serta status keberhasilan pengiriman email.
 * - Mengurus: State `email`, `submitting`, `errorMsg`, `sentMessage`, serta navigasi kembali ke halaman login.
 * - Berkaitan dengan: `useApp` (`resetPassword`), `expo-router` (`useRouter`), dan komponen UI (`AppButton`, `AppCard`, `AppInput`, `SuccessCheckmark`).
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { resetPassword } = useApp();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  /**
   * Memvalidasi input email dan mengirimkan permintaan reset kata sandi ke server.
   * - Tugas: Memastikan email tidak kosong, memanggil fungsi `resetPassword`, lalu menampilkan pesan sukses atau error.
   * - Mengurus: State `errorMsg`, `submitting`, dan `sentMessage`.
   * - Berkaitan dengan: `resetPassword` dari `AppContext`.
   */
  const handleReset = async () => {
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg('Masukkan email akun Anda.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPassword(email.trim());
      if (res.ok) {
        setSentMessage(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + spacing.lg, spacing.xl),
            paddingBottom: Math.max(insets.bottom + spacing.xxl, 96),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(auth)/login');
              }
            }}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
            <Text style={styles.backText}>Kembali ke Login</Text>
          </Pressable>

          <View style={styles.headingBlock}>
            <Text style={styles.title}>Atur Ulang Kata Sandi</Text>
            <Text style={styles.subtitle}>
              Kami akan mengirimkan tautan pemulihan kata sandi ke alamat email terdaftar Anda.
            </Text>
          </View>

          <AppCard padding="lg" style={styles.card}>
            {sentMessage ? (
              <View style={styles.sentState}>
                <SuccessCheckmark size={64} tone="success" />
                <Text style={styles.sentTitle}>Email Pemulihan Terkirim</Text>
                <Text style={styles.sentDesc}>{sentMessage}</Text>
                <AppButton
                  label="Kembali ke Halaman Login"
                  variant="primary"
                  fullWidth
                  onPress={() => router.replace('/(auth)/login')}
                />
              </View>
            ) : (
              <>
                {errorMsg ? (
                  <View style={styles.errorBox} accessibilityLiveRegion="polite">
                    <Ionicons name="alert-circle" size={18} color={colors.danger} />
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                ) : null}

                <AppInput
                  label="Email Terdaftar"
                  placeholder="nama@universitas.ac.id"
                  leftIcon="mail-outline"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  value={email}
                  onChangeText={(v) => {
                    setErrorMsg(null);
                    setEmail(v);
                  }}
                  editable={!submitting}
                  onSubmitEditing={handleReset}
                />

                <AppButton
                  label={submitting ? 'Mengirim Tautan...' : 'Kirim Tautan Reset'}
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={submitting}
                  onPress={() => {
                    void handleReset();
                  }}
                />
              </>
            )}
          </AppCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  container: {
    width: '100%',
    maxWidth: Math.min(CONTENT_MAX_WIDTH, 440),
    alignSelf: 'center',
    gap: spacing.lg,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  headingBlock: {
    gap: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  card: {
    gap: spacing.sm,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: colors.dangerDark,
    fontWeight: '500',
  },
  sentState: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  sentTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  sentDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  pressed: {
    opacity: 0.72,
  },
});
