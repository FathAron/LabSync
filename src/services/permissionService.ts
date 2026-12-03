import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
  IosAuthorizationStatus,
} from 'expo-notifications';

export type PermissionCheckResult = {
  granted: boolean;
  status: string;
  canAskAgain: boolean;
  message: string;
  servicesEnabled?: boolean;
  shouldOpenSettings?: boolean;
};

export type DeviceSettingsResult = {
  success: boolean;
  message: string;
};

/**
 * - Tugas: Memeriksa apakah objek izin notifikasi dianggap aktif (termasuk status provisional/ephemeral di iOS).
 * - Mengurus: Status otorisasi notifikasi dari `expo-notifications`.
 * - Berkaitan dengan: `checkNotificationPermission` dan `requestNotificationPermission`.
 */
const isNotificationGranted = (
  permission: Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>
): boolean => {
  const iosStatus = permission.ios?.status;

  return (
    permission.granted ||
    iosStatus === IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === IosAuthorizationStatus.EPHEMERAL
  );
};

/**
 * - Tugas: Mengekstrak kode error dalam huruf kecil dari objek error secara aman.
 * - Mengurus: Properti `code` pada objek error yang tidak bertipe pasti.
 * - Berkaitan dengan: `isNetworkError`, `getLocationErrorMessage`, dan `getNotificationErrorMessage`.
 */
const readErrorCode = (error: unknown): string => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return '';
  }

  return String((error as { code?: unknown }).code ?? '').toLowerCase();
};

/**
 * - Tugas: Mengekstrak pesan error dalam huruf kecil dari instance `Error` atau nilai error lainnya.
 * - Mengurus: Pesan teks error untuk keperluan pencocokan pola error.
 * - Berkaitan dengan: `isNetworkError`, `getLocationErrorMessage`, dan `getNotificationErrorMessage`.
 */
const readErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message.toLowerCase();
  return String(error ?? '').toLowerCase();
};

/**
 * - Tugas: Mendeteksi apakah error disebabkan oleh gangguan koneksi jaringan atau timeout.
 * - Mengurus: Kode error dan pesan error dari modul lokasi, notifikasi, atau Firebase.
 * - Berkaitan dengan: `readErrorCode`, `readErrorMessage`, `getLocationErrorMessage`, dan `getNotificationErrorMessage`.
 */
export const isNetworkError = (error: unknown): boolean => {
  const code = readErrorCode(error);
  const message = readErrorMessage(error);

  return (
    [
      'unavailable',
      'deadline-exceeded',
      'network-request-failed',
      'webchannel-connection',
      'network_error',
      'e_network_error',
    ].some((value) => code.includes(value)) ||
    /network|internet|offline|fetch failed|connection|timed out|timeout/.test(message)
  );
};

/**
 * - Tugas: Mengubah error dari layanan lokasi menjadi pesan berbahasa Indonesia yang mudah dipahami pengguna.
 * - Mengurus: Pemetaan kode/pesan error izin lokasi, GPS nonaktif, timeout, dan jaringan.
 * - Berkaitan dengan: `locationService.getCurrentCoordinates`, `locationService.watchUserLocation`, dan `locationService.getVerifiedAttendanceLocation`.
 */
export const getLocationErrorMessage = (error: unknown): string => {
  const code = readErrorCode(error);
  const message = readErrorMessage(error);
  const combined = `${code} ${message}`;

  if (combined.includes('permission')) {
    return 'Izin lokasi belum tersedia. Aktifkan izin lokasi LabSync melalui pengaturan perangkat.';
  }

  if (
    combined.includes('services_disabled') ||
    combined.includes('location services') ||
    combined.includes('gps')
  ) {
    return 'GPS atau layanan lokasi perangkat sedang nonaktif. Aktifkan lokasi lalu coba kembali.';
  }

  if (combined.includes('timeout') || combined.includes('timed out')) {
    return 'Lokasi perangkat belum berhasil diperoleh karena waktu tunggu habis. Coba kembali di area terbuka.';
  }

  if (combined.includes('unavailable') || combined.includes('position unavailable')) {
    return 'Lokasi perangkat belum tersedia. Pastikan GPS aktif dan coba kembali.';
  }

  if (isNetworkError(error)) {
    return 'Koneksi internet bermasalah. Periksa jaringan sebelum melanjutkan.';
  }

  return 'Lokasi perangkat gagal diperoleh. Periksa izin dan pengaturan lokasi, lalu coba kembali.';
};

/**
 * - Tugas: Mengubah error notifikasi atau penyimpanan push token menjadi pesan berbahasa Indonesia yang ramah pengguna.
 * - Mengurus: Pemetaan error izin notifikasi, Firestore security rules, jaringan, dan Project ID EAS.
 * - Berkaitan dengan: `notificationService` dan `requestNotificationPermission`.
 */
export const getNotificationErrorMessage = (error: unknown): string => {
  const code = readErrorCode(error);
  const message = readErrorMessage(error);
  const combined = `${code} ${message}`;

  if (code.includes('permission-denied')) {
    return 'Firebase menolak penyimpanan token notifikasi. Periksa Security Rules untuk users/{uid}/pushTokens.';
  }

  if (combined.includes('permission')) {
    return 'Izin notifikasi belum diberikan. Aktifkan notifikasi LabSync melalui pengaturan perangkat.';
  }

  if (isNetworkError(error)) {
    return 'Koneksi internet bermasalah. Token notifikasi belum dapat disinkronkan. Coba kembali saat online.';
  }

  if (combined.includes('projectid') || combined.includes('project id')) {
    return 'Konfigurasi EAS Project ID belum tersedia. Periksa konfigurasi aplikasi.';
  }

  return 'Layanan notifikasi belum dapat digunakan. Periksa pengaturan perangkat lalu coba kembali.';
};

/**
 * - Tugas: Memeriksa status izin notifikasi perangkat saat ini tanpa memunculkan dialog permintaan izin.
 * - Mengurus: Status izin `expo-notifications` serta pengecekan platform web/mobile.
 * - Berkaitan dengan: `isNotificationGranted`, `notificationService`, dan komponen pengaturan izin.
 */
export const checkNotificationPermission = async (): Promise<PermissionCheckResult> => {
  try {
    if (Platform.OS === 'web') {
      return {
        granted: false,
        status: 'unsupported',
        canAskAgain: false,
        message: 'Push notification hanya tersedia pada aplikasi Android dan iOS.',
      };
    }

    const permission = await Notifications.getPermissionsAsync();
    const granted = isNotificationGranted(permission);

    return {
      granted,
      status: permission.status,
      canAskAgain: permission.canAskAgain,
      shouldOpenSettings: !granted && !permission.canAskAgain,
      message: granted
        ? 'Izin notifikasi sudah aktif.'
        : permission.canAskAgain
          ? 'Izin notifikasi belum diberikan.'
          : 'Izin notifikasi ditolak. Aktifkan melalui pengaturan perangkat.',
    };
  } catch {
    return {
      granted: false,
      status: 'error',
      canAskAgain: false,
      message: 'Tidak dapat memeriksa izin notifikasi perangkat.',
    };
  }
};

/**
 * - Tugas: Meminta izin notifikasi kepada pengguna dan menyiapkan channel notifikasi default pada Android.
 * - Mengurus: Channel notifikasi Android (`expo-notifications`) dan status otorisasi notifikasi iOS/Android.
 * - Berkaitan dengan: `isNotificationGranted`, `getNotificationErrorMessage`, dan `notificationService.registerPushTokenForCurrentUser`.
 */
export const requestNotificationPermission = async (): Promise<PermissionCheckResult> => {
  try {
    if (Platform.OS === 'web') {
      return {
        granted: false,
        status: 'unsupported',
        canAskAgain: false,
        message: 'Push notification hanya tersedia pada aplikasi Android dan iOS.',
      };
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Notifikasi LabSync',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FC75B4',
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        bypassDnd: false,
        enableLights: true,
        enableVibrate: true,
        showBadge: true,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    const permission = isNotificationGranted(existing)
      ? existing
      : await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowBadge: true,
            allowSound: true,
          },
        });

    const granted = isNotificationGranted(permission);

    return {
      granted,
      status: permission.status,
      canAskAgain: permission.canAskAgain,
      shouldOpenSettings: !granted && !permission.canAskAgain,
      message: granted
        ? 'Izin notifikasi berhasil diaktifkan.'
        : permission.canAskAgain
          ? 'Izin notifikasi belum diberikan.'
          : 'Izin notifikasi ditolak. Aktifkan melalui pengaturan perangkat.',
    };
  } catch (error) {
    return {
      granted: false,
      status: 'error',
      canAskAgain: false,
      message: getNotificationErrorMessage(error),
    };
  }
};

/**
 * - Tugas: Memeriksa status izin lokasi foreground dan apakah layanan GPS perangkat sedang aktif.
 * - Mengurus: Status foreground permission dan status layanan lokasi dari `expo-location`.
 * - Berkaitan dengan: `requestLocationPermission` dan layar presensi/peta.
 */
export const checkLocationPermission = async (): Promise<PermissionCheckResult> => {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    const granted = permission.granted && servicesEnabled;

    let message = 'Izin lokasi belum diberikan.';

    if (!permission.granted) {
      message = permission.canAskAgain
        ? 'LabSync membutuhkan izin lokasi saat aplikasi digunakan.'
        : 'Izin lokasi ditolak. Aktifkan melalui pengaturan perangkat.';
    } else if (!servicesEnabled) {
      message = 'Layanan GPS perangkat tidak aktif. Silakan aktifkan lokasi.';
    } else {
      message = 'Izin lokasi dan layanan GPS sudah aktif.';
    }

    return {
      granted,
      status: permission.status,
      canAskAgain: permission.canAskAgain,
      servicesEnabled,
      shouldOpenSettings: !permission.granted && !permission.canAskAgain,
      message,
    };
  } catch {
    return {
      granted: false,
      status: 'error',
      canAskAgain: false,
      servicesEnabled: false,
      message: 'Tidak dapat memeriksa kondisi lokasi perangkat.',
    };
  }
};

/**
 * - Tugas: Meminta izin lokasi foreground kepada pengguna jika belum diberikan serta mengecek keaktifan GPS perangkat.
 * - Mengurus: Dialog permintaan izin `expo-location` dan status layanan GPS perangkat.
 * - Berkaitan dengan: `locationService.getCurrentCoordinates`, `locationService.watchUserLocation`, dan `locationService.getVerifiedAttendanceLocation`.
 */
export const requestLocationPermission = async (): Promise<PermissionCheckResult> => {
  try {
    const existing = await Location.getForegroundPermissionsAsync();
    const permission = existing.granted
      ? existing
      : await Location.requestForegroundPermissionsAsync();
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    const granted = permission.granted && servicesEnabled;

    let message = 'Izin lokasi belum diberikan.';

    if (!permission.granted) {
      message = permission.canAskAgain
        ? 'Izin lokasi diperlukan untuk menggunakan presensi dan posisi pengguna pada Maps.'
        : 'Izin lokasi ditolak. Aktifkan melalui pengaturan perangkat.';
    } else if (!servicesEnabled) {
      message = 'Izin lokasi sudah diberikan, tetapi GPS belum aktif.';
    } else {
      message = 'Izin lokasi berhasil diaktifkan.';
    }

    return {
      granted,
      status: permission.status,
      canAskAgain: permission.canAskAgain,
      servicesEnabled,
      shouldOpenSettings: !permission.granted && !permission.canAskAgain,
      message,
    };
  } catch (error) {
    return {
      granted: false,
      status: 'error',
      canAskAgain: false,
      servicesEnabled: false,
      message: getLocationErrorMessage(error),
    };
  }
};

/**
 * - Tugas: Membuka halaman pengaturan aplikasi di perangkat ketika izin tidak dapat diminta ulang secara langsung.
 * - Mengurus: Deep-link ke pengaturan sistem melalui `Linking.openSettings()`.
 * - Berkaitan dengan: Layar presensi, profil, atau banner izin lokasi/notifikasi.
 */
export const openDeviceSettings = async (): Promise<DeviceSettingsResult> => {
  try {
    await Linking.openSettings();
    return {
      success: true,
      message: 'Pengaturan perangkat berhasil dibuka.',
    };
  } catch {
    return {
      success: false,
      message: 'Pengaturan perangkat tidak dapat dibuka otomatis. Buka Settings secara manual.',
    };
  }
};
