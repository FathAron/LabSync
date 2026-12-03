import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { AssistantQrSessionView } from '../../../src/features/attendance/components/AssistantQrSessionView';
import EmptyState from '../../../src/components/EmptyState';
import { colors } from '../../../src/styles/theme';

/**
 * Komponen rute dinamis untuk menampilkan halaman QR Code presensi sesi praktikum bagi asisten.
 * - Tugas: Mengambil parameter `sessionId`, menampilkan `EmptyState` jika kosong, atau merender `AssistantQrSessionView`.
 * - Mengurus: Parameter rute `sessionId`, area aman (`SafeAreaView`), dan aksi navigasi kembali.
 * - Berkaitan dengan: `AssistantQrSessionView`, `EmptyState`, dan `expo-router` (`useLocalSearchParams`, `useRouter`).
 */
export default function AssistantQrSessionRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const sessionId = Array.isArray(params.sessionId)
    ? params.sessionId[0]
    : params.sessionId;

  if (!sessionId) {
    return (
      <SafeAreaView style={styles.safe}>
        <EmptyState
          icon="qr-code-outline"
          title="Sesi Tidak Ditemukan"
          message="Pilih sesi praktikum terlebih dahulu untuk menampilkan QR Code presensi."
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <AssistantQrSessionView
        sessionId={sessionId}
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/assistant');
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
