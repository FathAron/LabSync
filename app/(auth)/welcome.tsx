import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../../src/components/ui';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../src/styles/theme';

const HIGHLIGHTS: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  desc: string;
}[] = [
  {
    icon: 'qr-code-outline',
    title: 'Presensi QR Code & Kode 6 Digit',
    desc: 'Pindai QR dinamis di ruang lab dalam hitungan detik dengan verifikasi server.',
  },
  {
    icon: 'stats-chart-outline',
    title: 'Pemantauan Sesi Real-Time',
    desc: 'Asprak memonitor kehadiran, keterlambatan, dan status izin langsung di satu layar.',
  },
  {
    icon: 'document-text-outline',
    title: 'Perizinan & Administrasi Terpadu',
    desc: 'Pengajuan izin, peta laboratorium, dan pembayaran denda terkelola rapi.',
  },
];

/**
 * Komponen layar sambutan awal aplikasi LabSync sebelum pengguna masuk atau mendaftar.
 * - Tugas: Menampilkan identitas merek, ringkasan fitur utama, serta tombol navigasi ke halaman login dan registrasi.
 * - Mengurus: Tata letak responsif dengan `useSafeAreaInsets` dan navigasi antar rute autentikasi.
 * - Berkaitan dengan: `expo-router` (`Link`, `useRouter`), `AppButton`, dan rute `/(auth)/login` serta `/(auth)/register`.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: Math.max(insets.top + spacing.xl, spacing.xxl),
          paddingBottom: Math.max(insets.bottom + spacing.xl, spacing.xxl),
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.container}>
        {/* Brand Identity */}
        <View style={styles.brandRow}>
          <View style={styles.logoMark}>
            <Ionicons name="flask-outline" size={22} color="#FFFFFF" />
          </View>
          <View>
            <Text style={styles.brandName}>LabSync</Text>
            <Text style={styles.brandMeta}>Sistem Praktikum Terintegrasi</Text>
          </View>
        </View>

        {/* Hero Copy */}
        <View style={styles.heroBlock}>
          <View style={styles.versionPill}>
            <Text style={styles.versionText}>LABSYNC 2.0</Text>
          </View>
          <Text style={styles.heroHeadline}>
            Satu Platform.{'\n'}Praktikum Lebih Teratur.
          </Text>
          <Text style={styles.heroSubtitle}>
            Kelola jadwal praktikum, presensi QR terverifikasi, perizinan, dan monitoring laboratorium secara terintegrasi dalam satu aplikasi.
          </Text>
        </View>

        {/* Minimal Feature List */}
        <View style={styles.featureList}>
          {HIGHLIGHTS.map((item) => (
            <View key={item.title} style={styles.featureRow}>
              <View style={styles.featureIcon}>
                <Ionicons name={item.icon} size={20} color={colors.primary} />
              </View>
              <View style={styles.featureText}>
                <Text style={styles.featureTitle}>{item.title}</Text>
                <Text style={styles.featureDesc}>{item.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Primary & Secondary CTAs */}
        <View style={styles.ctaGroup}>
          <AppButton
            label="Masuk ke Akun"
            variant="primary"
            size="lg"
            fullWidth
            iconRight="arrow-forward"
            onPress={() => router.push('/(auth)/login')}
          />
          <AppButton
            label="Daftar Akun Baru"
            variant="secondary"
            size="lg"
            fullWidth
            onPress={() => router.push('/(auth)/register')}
          />
        </View>

        <View style={styles.legalFooter}>
          <Text style={styles.legalText}>
            Sudah terdaftar?{' '}
            <Link href="/(auth)/login" style={styles.legalLink}>
              Masuk sekarang
            </Link>
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  container: {
    width: '100%',
    maxWidth: Math.min(CONTENT_MAX_WIDTH, 460),
    alignSelf: 'center',
    gap: spacing.xxl,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  logoMark: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  brandMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  heroBlock: {
    gap: spacing.md,
  },
  versionPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.primary,
  },
  heroHeadline: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: -0.6,
  },
  heroSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  featureList: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  featureIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  featureDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  ctaGroup: {
    gap: spacing.sm + 2,
  },
  legalFooter: {
    alignItems: 'center',
  },
  legalText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  legalLink: {
    color: colors.primary,
    fontWeight: '600',
  },
});
