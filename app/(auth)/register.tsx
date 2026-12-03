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
import type { UserRole } from '../../src/types/models';
import { normalizeMainClass } from '../../src/utils/classUtils';

const CLASS_OPTIONS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

/**
 * Komponen layar pendaftaran akun baru untuk praktikan maupun asisten.
 * - Tugas: Menyediakan form pemilihan peran, sub-peran asisten, identitas praktikum, kelas, serta kata sandi.
 * - Mengurus: State `role`, `assistantSubRole`, `assignedClasses`, `name`, `email`, `nim`, `className`, `password`, `showPassword`, `errorMsg`, dan `submitting`.
 * - Berkaitan dengan: `useApp` (`register`), `normalizeMainClass` (`classUtils`), `expo-router`, dan rute `/(auth)/login` serta `/(auth)/welcome`.
 */
export default function RegisterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { register } = useApp();

  const [role, setRole] = useState<UserRole>('student');
  const [assistantSubRole, setAssistantSubRole] = useState<'asprak' | 'aslab'>('asprak');
  const [assignedClasses, setAssignedClasses] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nim, setNim] = useState('');
  const [className, setClassName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /**
   * Memvalidasi seluruh input pendaftaran dan mengirim data registrasi akun baru.
   * - Tugas: Memeriksa kelengkapan data sesuai peran (`student` atau `assistant`), menormalisasi kelas, lalu memanggil `register`.
   * - Mengurus: State `errorMsg` dan `submitting` selama permintaan pendaftaran diproses.
   * - Berkaitan dengan: `register` dari `AppContext` dan `normalizeMainClass` dari `src/utils/classUtils`.
   */
  const handleRegister = async () => {
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Nama lengkap wajib diisi.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Email wajib diisi.');
      return;
    }
    if (role === 'student' && !nim.trim()) {
      setErrorMsg('NIM wajib diisi untuk akun praktikan.');
      return;
    }
    if (role === 'student' && !className.trim()) {
      setErrorMsg('Pilih kelas praktikum Anda (A, B, C, D, E, atau F).');
      return;
    }
    if (
      role === 'assistant' &&
      assistantSubRole === 'asprak' &&
      assignedClasses.length === 0
    ) {
      setErrorMsg('Pilih minimal satu kelas yang Anda pegang sebagai Asprak.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        assistantRole: role === 'assistant' ? assistantSubRole : undefined,
        assignedClasses:
          role === 'assistant' && assistantSubRole === 'asprak'
            ? assignedClasses
            : undefined,
        nim: nim.trim(),
        className:
          role === 'student'
            ? normalizeMainClass(className) || className.trim().toUpperCase()
            : '',
      });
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
            paddingTop: Math.max(insets.top + spacing.md, spacing.lg),
            paddingBottom: Math.max(insets.bottom + 120, spacing.xxxl * 3),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Top Navigation */}
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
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
              <Text style={styles.backText}>Kembali</Text>
            </Pressable>

            <View style={styles.brandChip}>
              <Ionicons name="flask-outline" size={14} color={colors.primaryDark} />
              <Text style={styles.brandChipText}>LabSync</Text>
            </View>
          </View>

          <View style={styles.headingBlock}>
            <Text style={styles.title}>Buat Akun Baru</Text>
            <Text style={styles.subtitle}>
              Pilih peran Anda dan lengkapi identitas praktikum untuk mulai menggunakan LabSync.
            </Text>
          </View>

          <AppCard padding="lg" style={styles.card}>
            {errorMsg ? (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* Role Selector */}
            <View style={styles.sectionBlock}>
              <Text style={styles.label}>Peran Pengguna</Text>
              <View style={styles.roleRow}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: role === 'student' }}
                  disabled={submitting}
                  onPress={() => {
                    setRole('student');
                    setErrorMsg(null);
                  }}
                  style={[
                    styles.roleChip,
                    role === 'student' && styles.roleChipActive,
                  ]}
                >
                  <Ionicons
                    name="school-outline"
                    size={16}
                    color={role === 'student' ? colors.primaryText : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.roleChipText,
                      role === 'student' && styles.roleChipTextActive,
                    ]}
                  >
                    Praktikan
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: role === 'assistant' }}
                  disabled={submitting}
                  onPress={() => {
                    setRole('assistant');
                    setErrorMsg(null);
                  }}
                  style={[
                    styles.roleChip,
                    role === 'assistant' && styles.roleChipActive,
                  ]}
                >
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={16}
                    color={role === 'assistant' ? colors.primaryText : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.roleChipText,
                      role === 'assistant' && styles.roleChipTextActive,
                    ]}
                  >
                    Asisten
                  </Text>
                </Pressable>
              </View>
            </View>

            {role === 'assistant' ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.label}>Jenis Asisten</Text>
                <View style={styles.roleRow}>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: assistantSubRole === 'asprak' }}
                    disabled={submitting}
                    onPress={() => setAssistantSubRole('asprak')}
                    style={[
                      styles.subRoleChip,
                      assistantSubRole === 'asprak' && styles.subRoleChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.subRoleText,
                        assistantSubRole === 'asprak' && styles.subRoleTextActive,
                      ]}
                    >
                      Asprak (Praktikum)
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: assistantSubRole === 'aslab' }}
                    disabled={submitting}
                    onPress={() => setAssistantSubRole('aslab')}
                    style={[
                      styles.subRoleChip,
                      assistantSubRole === 'aslab' && styles.subRoleChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.subRoleText,
                        assistantSubRole === 'aslab' && styles.subRoleTextActive,
                      ]}
                    >
                      Aslab (Admin Lab)
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <AppInput
              label="Nama Lengkap"
              placeholder="Contoh: Budi Santoso"
              leftIcon="person-outline"
              value={name}
              onChangeText={(v) => {
                setErrorMsg(null);
                setName(v);
              }}
              editable={!submitting}
            />

            <AppInput
              label={role === 'assistant' ? 'Email Asisten Terdaftar' : 'Email Institusi'}
              placeholder={
                role === 'assistant'
                  ? 'email.asisten@gmail.com'
                  : 'nama@students.undip.ac.id'
              }
              helperText={
                role === 'assistant'
                  ? 'Pendaftaran asisten hanya terbuka untuk email yang telah didaftarkan oleh admin/Aslab.'
                  : undefined
              }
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
            />

            <AppInput
              label={role === 'assistant' ? 'NIM (Opsional untuk Asisten)' : 'NIM'}
              placeholder="2406012414001"
              leftIcon="card-outline"
              keyboardType="number-pad"
              value={nim}
              onChangeText={(v) => {
                setErrorMsg(null);
                setNim(v);
              }}
              editable={!submitting}
            />

            {role === 'student' ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.label}>Kelas Praktikum</Text>
                <View style={styles.classGrid}>
                  {CLASS_OPTIONS.map((cls) => {
                    const isSelected = className === cls;
                    return (
                      <Pressable
                        key={cls}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        disabled={submitting}
                        onPress={() => {
                          setClassName(cls);
                          setErrorMsg(null);
                        }}
                        style={[
                          styles.classChip,
                          isSelected && styles.classChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.classChipText,
                            isSelected && styles.classChipTextSelected,
                          ]}
                        >
                          {cls}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.hintText}>
                  Pilih kelas utama Anda (A, B, C, D, E, atau F).
                </Text>
              </View>
            ) : assistantSubRole === 'asprak' ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.label}>Kelas Penugasan Asprak</Text>
                <View style={styles.classGrid}>
                  {CLASS_OPTIONS.map((cls) => {
                    const isSelected = assignedClasses.includes(cls);
                    return (
                      <Pressable
                        key={cls}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isSelected }}
                        disabled={submitting}
                        onPress={() => {
                          setAssignedClasses((prev) =>
                            prev.includes(cls)
                              ? prev.filter((item) => item !== cls)
                              : [...prev, cls]
                          );
                          setErrorMsg(null);
                        }}
                        style={[
                          styles.classChip,
                          isSelected && styles.classChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.classChipText,
                            isSelected && styles.classChipTextSelected,
                          ]}
                        >
                          {cls}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.hintText}>
                  Pilih satu atau lebih kelas yang Anda ampu.
                </Text>
              </View>
            ) : null}

            <AppInput
              label="Kata Sandi"
              placeholder="Minimal 6 karakter"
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
              onSubmitEditing={handleRegister}
            />

            <AppButton
              label={submitting ? 'Mendaftarkan...' : 'Daftar & Masuk'}
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              onPress={() => {
                void handleRegister();
              }}
            />
          </AppCard>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Sudah memiliki akun? </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable hitSlop={8}>
                <Text style={styles.footerLink}>Masuk di sini</Text>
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
    paddingHorizontal: spacing.lg,
  },
  container: {
    width: '100%',
    maxWidth: Math.min(CONTENT_MAX_WIDTH, 460),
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
    gap: 4,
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
  },
  sectionBlock: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 6,
  },
  roleRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  roleChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  roleChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roleChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  roleChipTextActive: {
    color: colors.primaryText,
  },
  subRoleChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
  },
  subRoleChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  subRoleText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  subRoleTextActive: {
    color: colors.accentDark,
  },
  classGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  classChip: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  classChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  classChipText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  classChipTextSelected: {
    color: '#FFFFFF',
  },
  hintText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 6,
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
