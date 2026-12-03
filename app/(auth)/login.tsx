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
import { Link, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppCard, AppInput } from '../../src/components/ui';
import { useApp } from '../../src/context/AppContext';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../src/styles/theme';

/**
 * Komponen layar autentikasi untuk masuk ke akun LabSync.
 * - Tugas: Menampilkan form email dan kata sandi, tautan lupa kata sandi, serta navigasi ke pendaftaran atau beranda.
 * - Mengurus: State `email`, `password`, `showPassword`, `errorMsg`, dan `submitting` beserta tampilan UI login.
 * - Berkaitan dengan: `useApp` (`login`), `expo-router` (`Link`, `useRouter`), dan rute `/(auth)/forgot-password`, `/(auth)/register`, `/(auth)/welcome`.
 */
export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login } = useApp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /**
   * Memvalidasi kredensial dan memproses autentikasi login pengguna.
   * - Tugas: Mengecek kelengkapan email dan kata sandi, lalu memanggil fungsi `login` dan menangani pesan error jika gagal.
   * - Mengurus: State `errorMsg` dan `submitting` selama proses autentikasi berlangsung.
   * - Berkaitan dengan: `login` dari `AppContext`.
   */
  const handleLogin = async () => {
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg('Email wajib diisi.');
      return;
    }
    if (!password) {
      setErrorMsg('Kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await login(email.trim(), password);
      if (!res.ok) {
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
          {/* Top Navigation & Brand Lockup */}
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kembali ke beranda"
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(auth)/welcome');
                }
              }}
              style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={18} color={colors.text} />
              <Text style={styles.backText}>Beranda</Text>
            </Pressable>

            <View style={styles.brandChip}>
              <Ionicons name="flask-outline" size={14} color={colors.primaryDark} />
              <Text style={styles.brandChipText}>LabSync</Text>
            </View>
          </View>

          <View style={styles.headingBlock}>
            <Text style={styles.title}>Masuk ke Akun</Text>
            <Text style={styles.subtitle}>
              Gunakan email dan kata sandi akun LabSync Anda untuk melanjutkan.
            </Text>
          </View>

          <AppCard padding="lg" style={styles.card}>
            {errorMsg ? (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <AppInput
              label="Email"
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
              returnKeyType="next"
            />

            <AppInput
              label="Kata Sandi"
              placeholder="Masukkan kata sandi"
              leftIcon="lock-closed-outline"
              rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
              rightIconLabel={
                showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
              }
              onRightIconPress={() => setShowPassword((prev) => !prev)}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={(v) => {
                setErrorMsg(null);
                setPassword(v);
              }}
              editable={!submitting}
              onSubmitEditing={handleLogin}
            />

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <Pressable hitSlop={8}>
                  <Text style={styles.forgotLink}>Lupa kata sandi?</Text>
                </Pressable>
              </Link>
            </View>

            <AppButton
              label={submitting ? 'Memproses...' : 'Masuk'}
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              onPress={() => {
                void handleLogin();
              }}
              style={styles.submitBtn}
            />
          </AppCard>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Belum memiliki akun? </Text>
            <Link href="/(auth)/register" asChild>
              <Pressable hitSlop={8}>
                <Text style={styles.footerLink}>Daftar di sini</Text>
              </Pressable>
            </Link>
          </View>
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  brandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  brandChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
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
    gap: 2,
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
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: colors.dangerDark,
    fontWeight: '500',
    lineHeight: 18,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -4,
    marginBottom: spacing.lg,
  },
  forgotLink: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent,
  },
  submitBtn: {
    marginTop: spacing.xs,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  footerLink: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  pressed: {
    opacity: 0.72,
  },
});
