import { useCallback, useEffect, useRef } from 'react';
import { Stack, usePathname, useRouter, useSegments, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FeedbackToast } from '../src/components/FeedbackToast';
import { Header } from '../src/components/Header';
import { AppProvider, useApp } from '../src/context/AppContext';
import { resolveNotificationTargetPath } from '../src/services/notificationService';
import { colors, spacing } from '../src/styles/theme';

type PendingNotification =
  | {
      type: 'SESSION_OPENED';
      sessionId: string;
    }
  | {
      type: 'PATH';
      path: string;
    };

/**
 * Fungsi type-guard untuk memvalidasi apakah path tujuan dari notifikasi termasuk rute praktikan yang diizinkan.
 * - Tugas: Memastikan nilai berupa string path internal yang valid (diawali `/` tunggal) dan berada dalam daftar rute `/student/*`.
 * - Mengurus: Validasi keamanan path navigasi dari payload notifikasi sebelum diteruskan ke router.
 * - Berkaitan dengan: `handleNotificationResponse` di `AppShell`.
 */
const isAllowedNotificationPath = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
    return false;
  }

  const pathname = value.split('?')[0];

  return [
    '/student',
    '/student/scanner',
    '/student/attendance',
    '/student/leave',
    '/student/history',
    '/student/payments',
  ].includes(pathname);
};

// Notification handler hanya untuk Android dan iOS (terproteksi jika native module absen).
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Abaikan jika native module notifikasi tidak tersedia
  }
}

/**
 * Komponen shell utama aplikasi yang mengelola guard autentikasi, routing berbasis peran, dan notifikasi push.
 * - Tugas: Menangani inisialisasi channel/listener notifikasi, pengalihan rute otomatis sesuai `currentRole`, serta menampilkan `Header`, `Stack`, dan `FeedbackToast`.
 * - Mengurus: State autentikasi (`authLoading`, `currentUser`, `currentRole`), ref `pendingNotification`, dan visibilitas header global.
 * - Berkaitan dengan: `AppContext` (`useApp`), `notificationService` (`resolveNotificationTargetPath`), `Header`, `FeedbackToast`, dan `expo-notifications`.
 */
const AppShell = () => {
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();

  const {
    currentUser,
    currentRole,
    authLoading,
  } = useApp();

  const pendingNotification = useRef<PendingNotification | null>(null);

  /**
   * Mengarahkan navigasi aplikasi berdasarkan data target notifikasi yang diterima.
   * - Tugas: Menyimpan notifikasi ke `pendingNotification` jika sesi belum siap, atau langsung melakukan `router.push` sesuai peran pengguna.
   * - Mengurus: Ref `pendingNotification` dan navigasi ke rute `/student` atau path tujuan lainnya.
   * - Berkaitan dengan: `handleNotificationResponse`, `expo-router` (`useRouter`), dan `AppContext`.
   */
  // Navigasi berdasarkan data notifikasi.
  const navigateFromNotification = useCallback(
    (target: PendingNotification) => {
      // Tunggu autentikasi selesai jika aplikasi belum siap.
      if (authLoading || !currentUser) {
        pendingNotification.current = target;
        return;
      }

      if (target.type === 'SESSION_OPENED') {
        if (currentRole !== 'student') {
          console.warn(
            '[LabSync] Notifikasi sesi hanya ditujukan kepada praktikan.'
          );
          return;
        }

        console.log(
          '[LabSync] Membuka sesi dari notifikasi:',
          target.sessionId
        );

        router.push({
          pathname: '/student',
          params: {
            sessionId: target.sessionId,
          },
        });

        return;
      }

      // Notifikasi Sprint 3 hanya membuka area praktikan.
      if (
        target.path.startsWith('/student') &&
        currentRole !== 'student'
      ) {
        console.warn(
          '[LabSync] Notifikasi praktikan diabaikan untuk akun non-praktikan.'
        );
        return;
      }

      router.push(target.path as Href);
    },
    [authLoading, currentUser, currentRole, router]
  );

  /**
   * Memproses respons ketika pengguna mengetuk notifikasi push atau notifikasi terakhir saat aplikasi dibuka.
   * - Tugas: Mengekstrak payload data notifikasi (`SESSION_OPENED` atau path lainnya), memvalidasi path, lalu memanggil `navigateFromNotification`.
   * - Mengurus: Payload `Notifications.NotificationResponse` dan pembersihan `clearLastNotificationResponse` pada platform native.
   * - Berkaitan dengan: `navigateFromNotification`, `isAllowedNotificationPath`, dan `resolveNotificationTargetPath`.
   */
  // Membaca data ketika pengguna mengetuk notifikasi.
  const handleNotificationResponse = useCallback(
    (response: Notifications.NotificationResponse) => {
      const notificationData =
        response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;

      console.log(
        '[LabSync] Notification payload:',
        notificationData
      );

      if (
        notificationData?.type === 'SESSION_OPENED' &&
        typeof notificationData.sessionId === 'string'
      ) {
        navigateFromNotification({
          type: 'SESSION_OPENED',
          sessionId: notificationData.sessionId,
        });
      } else {
        // SCHEDULE_CHANGED, keputusan izin, dan event pembayaran (FINE_CREATED, PAYMENT_SUCCESS, PAYMENT_FAILED).
        const notificationPath = notificationData?.url;
        const fallbackPath = resolveNotificationTargetPath(notificationData);
        const targetPath = isAllowedNotificationPath(notificationPath)
          ? notificationPath
          : fallbackPath;

        if (targetPath) {
          navigateFromNotification({
            type: 'PATH',
            path: targetPath,
          });
        }
      }

      if (Platform.OS !== 'web') {
        Notifications.clearLastNotificationResponse();
      }
    },
    [navigateFromNotification]
  );

  // Inisialisasi channel dan listener notifikasi khusus perangkat native.
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    // Android 8.0+ (API 26+) WAJIB mendaftarkan channel notifikasi sebelum notifikasi dapat ditampilkan
    if (Platform.OS === 'android') {
      void Notifications.setNotificationChannelAsync('default', {
        name: 'Notifikasi LabSync',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: colors.accent,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        bypassDnd: false,
        enableLights: true,
        enableVibrate: true,
        showBadge: true,
      }).catch(() => {});
    }

    let receivedSubscription: Notifications.EventSubscription | null = null;
    let responseSubscription: Notifications.EventSubscription | null = null;

    try {
      receivedSubscription =
        Notifications.addNotificationReceivedListener((notification) => {
          console.log(
            '[LabSync] Notifikasi diterima:',
            notification.request.content.title
          );
        });

      responseSubscription =
        Notifications.addNotificationResponseReceivedListener(
          handleNotificationResponse
        );

      // Menangani notifikasi ketika aplikasi sebelumnya tertutup.
      const lastResponse = Notifications.getLastNotificationResponse();

      if (lastResponse) {
        console.log('[LabSync] Membaca notifikasi terakhir.');
        handleNotificationResponse(lastResponse);
      }
    } catch {
      // Abaikan jika native module notifikasi tidak tersedia
    }

    return () => {
      receivedSubscription?.remove();
      responseSubscription?.remove();
    };
  }, [handleNotificationResponse]);

  // Pengaturan navigasi berdasarkan role & penjalanan pending notification tanpa race condition.
  useEffect(() => {
    if (authLoading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inStudentGroup = segments[0] === 'student';
    const inAssistantGroup = segments[0] === 'assistant';

    if (!currentUser) {
      if (!inAuthGroup) {
        router.replace('/(auth)/welcome');
      }
      return;
    }

    const pending = pendingNotification.current;
    if (pending) {
      pendingNotification.current = null;
      if (pending.type === 'SESSION_OPENED' && currentRole === 'student') {
        router.replace({
          pathname: '/student',
          params: { sessionId: pending.sessionId },
        });
        return;
      }
      if (
        pending.type === 'PATH' &&
        (!pending.path.startsWith('/student') || currentRole === 'student')
      ) {
        router.replace(pending.path as Href);
        return;
      }
    }

    if (currentRole === 'student' && !inStudentGroup) {
      router.replace('/student');
    } else if (currentRole === 'assistant' && !inAssistantGroup) {
      router.replace('/assistant');
    }
  }, [
    authLoading,
    currentRole,
    currentUser,
    router,
    segments,
  ]);

  if (authLoading) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          Memuat sesi LabSync...
        </Text>

        <FeedbackToast />
      </View>
    );
  }

  const hideGlobalHeader =
    !currentUser ||
    segments[0] === '(auth)' ||
    pathname === '/student/scanner' ||
    pathname.startsWith('/assistant/qr');

  return (
    <View style={styles.root}>
      {!hideGlobalHeader ? <Header /> : null}

      <View style={styles.content}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="student" />
          <Stack.Screen name="assistant" />
        </Stack>
      </View>

      <FeedbackToast />
    </View>
  );
};

/**
 * Komponen root layout aplikasi LabSync yang membungkus seluruh pohon navigasi.
 * - Tugas: Menyediakan context global aplikasi melalui `AppProvider`, mengatur `StatusBar`, dan merender `AppShell`.
 * - Mengurus: Provider state global aplikasi dan konfigurasi status bar tingkat root.
 * - Berkaitan dengan: `AppProvider` (`src/context/AppContext`), `AppShell`, dan `expo-status-bar`.
 */
const RootLayout = () => (
  <AppProvider>
    <StatusBar style="dark" />
    <AppShell />
  </AppProvider>
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  loadingRoot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
});

export default RootLayout;
