import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { AssistantQrSessionView } from '../../../src/features/attendance/components/AssistantQrSessionView';
import EmptyState from '../../../src/components/EmptyState';
import { colors } from '../../../src/styles/theme';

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
