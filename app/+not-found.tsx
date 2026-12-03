import { StyleSheet, Text, View } from 'react-native';
import { Link, Stack } from 'expo-router';
import { useApp } from '../src/context/AppContext';
import { colors, radius, spacing } from '../src/styles/theme';

/**
 * Komponen layar fallback ketika pengguna membuka rute yang tidak tersedia di aplikasi.
 * - Tugas: Menampilkan pesan halaman tidak ditemukan beserta tombol tautan kembali sesuai status login dan peran pengguna.
 * - Mengurus: Penentuan rute tujuan (`targetHref`) dan label tombol (`targetLabel`) berdasarkan `currentUser` dan `currentRole`.
 * - Berkaitan dengan: `useApp` (`AppContext`) dan `expo-router` (`Link`, `Stack`).
 */
const NotFoundScreen = () => {
  const { currentUser, currentRole } = useApp();
  const targetHref = !currentUser
    ? '/(auth)/welcome'
    : currentRole === 'assistant'
    ? '/assistant'
    : '/student';
  const targetLabel = !currentUser
    ? 'Kembali ke Beranda Masuk'
    : currentRole === 'assistant'
    ? 'Kembali ke Halaman Asisten'
    : 'Kembali ke Halaman Praktikan';

  return (
    <>
      <Stack.Screen options={{ title: 'Halaman Tidak Ditemukan', headerShown: true }} />
      <View style={styles.container}>
        <Text style={styles.title}>Halaman Tidak Ditemukan</Text>
        <Text style={styles.subtitle}>
          Rute yang Anda buka tidak tersedia di aplikasi LabSync.
        </Text>
        <Link href={targetHref} style={styles.button}>
          {targetLabel}
        </Link>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  button: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primaryText,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
});

export default NotFoundScreen;
