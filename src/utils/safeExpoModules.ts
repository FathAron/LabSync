import type React from 'react';
import { Platform, Share, UIManager, type StyleProp, type ViewStyle } from 'react-native';

export interface SvgModuleShape {
  default: React.ComponentType<{
    width?: number | string;
    height?: number | string;
    viewBox?: string;
    fill?: string;
    children?: React.ReactNode;
  }>;
  Path: React.ComponentType<{
    d: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: number | string;
    strokeLinecap?: 'butt' | 'round' | 'square';
    strokeLinejoin?: 'miter' | 'round' | 'bevel';
  }>;
  Rect: React.ComponentType<{
    x?: number | string;
    y?: number | string;
    width?: number | string;
    height?: number | string;
    fill?: string;
  }>;
  Circle: React.ComponentType<{
    cx?: number | string;
    cy?: number | string;
    r?: number | string;
    stroke?: string;
    strokeWidth?: number | string;
    fill?: string;
  }>;
}

export interface BarcodeScanPayload {
  data: string;
  type?: string;
}

export interface CameraPermissionState {
  granted: boolean;
  canAskAgain?: boolean;
}

export interface ExpoCameraModuleShape {
  CameraView: React.ComponentType<{
    style?: StyleProp<ViewStyle>;
    facing?: 'back' | 'front';
    enableTorch?: boolean;
    barcodeScannerSettings?: { barcodeTypes?: string[] };
    onBarcodeScanned?: (result: BarcodeScanPayload) => void;
  }>;
  useCameraPermissions: () => [
    CameraPermissionState | null,
    () => Promise<CameraPermissionState>
  ];
}

/**
 * Mengecek ketersediaan modul native Expo pada runtime sebelum di-require agar aplikasi tidak crash.
 * - Tugas: Memeriksa apakah `moduleName` terdaftar melalui `requireOptionalNativeModule` dari `expo-modules-core` (selalu `true` di web).
 * - Mengurus: Deteksi ketersediaan native module pada build/Dev Client.
 * - Berkaitan dengan: `expo-modules-core`, `loadSafeCameraModule`, `copyTextSafely`, dan fungsi-fungsi haptic di modul ini.
 */
const isExpoNativeModuleAvailable = (moduleName: string): boolean => {
  if (Platform.OS === 'web') return true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: (name: string) => unknown;
    };
    if (typeof core?.requireOptionalNativeModule === 'function') {
      return Boolean(core.requireOptionalNativeModule(moduleName));
    }
  } catch {
    // Lanjut ke fallback aman
  }
  return false;
};

let cachedSvgChecked = false;
let cachedSvgMod: SvgModuleShape | null = null;

/**
 * Memuat `react-native-svg` hanya jika native ViewManager tersedia (atau di Web),
 * sehingga build Dev Client lama tanpa `react-native-svg` tidak mengalami crash runtime.
 * - Tugas: Melakukan lazy-require `react-native-svg` secara aman dan menyimpan hasilnya ke cache modul.
 * - Mengurus: Cache modul SVG (`cachedSvgChecked`, `cachedSvgMod`) dan pengecekan `UIManager.getViewManagerConfig`.
 * - Berkaitan dengan: `UIManager` dari `react-native`, `SvgModuleShape`, dan komponen UI yang merender ikon/grafis SVG.
 */
export const loadSafeSvgModule = (): SvgModuleShape | null => {
  if (cachedSvgChecked) return cachedSvgMod;
  cachedSvgChecked = true;

  if (Platform.OS !== 'web') {
    const getCfg = UIManager?.getViewManagerConfig;
    const hasNativeManager =
      typeof getCfg === 'function' &&
      Boolean(getCfg('RNSVGSvgViewAndroid') || getCfg('RNSVGSvgView'));
    if (!hasNativeManager) {
      cachedSvgMod = null;
      return null;
    }
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-svg') as SvgModuleShape;
    cachedSvgMod = mod?.default && mod?.Path ? mod : null;
  } catch {
    cachedSvgMod = null;
  }

  return cachedSvgMod;
};

let cachedCameraChecked = false;
let cachedCameraMod: ExpoCameraModuleShape | null = null;

/**
 * Memuat `expo-camera` secara aman tanpa crash `requireNativeModule('ExpoCamera')` saat route tree dimuat.
 * - Tugas: Memeriksa ketersediaan native module `ExpoCamera`, memuat `expo-camera`, dan meng-cache hasilnya.
 * - Mengurus: Cache modul kamera (`cachedCameraChecked`, `cachedCameraMod`) untuk menghindari error runtime.
 * - Berkaitan dengan: `isExpoNativeModuleAvailable`, `ExpoCameraModuleShape`, dan screen/komponen pemindai QR presensi.
 */
export const loadSafeCameraModule = (): ExpoCameraModuleShape | null => {
  if (cachedCameraChecked) return cachedCameraMod;
  cachedCameraChecked = true;

  if (!isExpoNativeModuleAvailable('ExpoCamera')) {
    cachedCameraMod = null;
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-camera') as ExpoCameraModuleShape;
    cachedCameraMod =
      mod?.CameraView && typeof mod?.useCameraPermissions === 'function' ? mod : null;
  } catch {
    cachedCameraMod = null;
  }

  return cachedCameraMod;
};

/**
 * Menyalin teks secara aman dengan fallback berurutan: `expo-clipboard` -> Web Clipboard -> `Share.share`.
 * - Tugas: Menyalin string ke clipboard perangkat atau membuka dialog Share native jika clipboard tidak tersedia.
 * - Mengurus: Interaksi API clipboard native/web dan `Share` dari `react-native`.
 * - Berkaitan dengan: `isExpoNativeModuleAvailable`, `expo-clipboard`, serta fitur salin kode/tautan di UI.
 */
export const copyTextSafely = async (
  text: string
): Promise<'clipboard' | 'share' | 'failed'> => {
  if (Platform.OS === 'web' || isExpoNativeModuleAvailable('ExpoClipboard')) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const clipboard = require('expo-clipboard') as {
        setStringAsync?: (value: string) => Promise<boolean>;
      };
      if (typeof clipboard?.setStringAsync === 'function') {
        await clipboard.setStringAsync(text);
        return 'clipboard';
      }
    } catch {
      // Abaikan jika native module ExpoClipboard gagal dimuat
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return 'clipboard';
    } catch {
      // Lanjut ke Share fallback
    }
  }

  if (Platform.OS !== 'web') {
    try {
      await Share.share({ message: text });
      return 'share';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
};

/**
 * Memicu umpan balik getar ringan untuk interaksi seleksi UI secara aman.
 * - Tugas: Memanggil `selectionAsync` dari `expo-haptics` hanya jika platform non-web dan modul native tersedia.
 * - Mengurus: Umpan balik haptic perangkat tanpa menyebabkan error pada environment yang tidak mendukung.
 * - Berkaitan dengan: `isExpoNativeModuleAvailable`, `expo-haptics`, dan interaksi pilihan/tombol UI.
 */
export const triggerHapticSelection = (): void => {
  if (Platform.OS === 'web' || !isExpoNativeModuleAvailable('ExpoHaptics')) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const haptics = require('expo-haptics') as {
      selectionAsync?: () => Promise<void>;
    };
    haptics?.selectionAsync?.().catch(() => {});
  } catch {
    // Optional native module — silently ignore
  }
};

/**
 * Memicu umpan balik getar benturan tingkat sedang (`Medium`) secara aman.
 * - Tugas: Memanggil `impactAsync` dari `expo-haptics` dengan gaya `Medium` bila modul native tersedia.
 * - Mengurus: Umpan balik haptic perangkat untuk aksi UI menengah.
 * - Berkaitan dengan: `isExpoNativeModuleAvailable`, `expo-haptics`, dan komponen aksi UI.
 */
export const triggerHapticImpactMedium = (): void => {
  if (Platform.OS === 'web' || !isExpoNativeModuleAvailable('ExpoHaptics')) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const haptics = require('expo-haptics') as {
      impactAsync?: (style: string) => Promise<void>;
      ImpactFeedbackStyle?: { Medium?: string };
    };
    const style = haptics?.ImpactFeedbackStyle?.Medium ?? 'medium';
    haptics?.impactAsync?.(style).catch(() => {});
  } catch {
    // Optional native module — silently ignore
  }
};

/**
 * Memicu umpan balik getar notifikasi (`success`, `warning`, atau `error`) secara aman.
 * - Tugas: Memetakan jenis notifikasi ke `NotificationFeedbackType` milik `expo-haptics` dan menjalankan `notificationAsync`.
 * - Mengurus: Umpan balik haptic perangkat sesuai status keberhasilan/peringatan/gagal.
 * - Berkaitan dengan: `isExpoNativeModuleAvailable`, `expo-haptics`, serta alur konfirmasi presensi/form.
 */
export const triggerHapticNotification = (
  kind: 'success' | 'warning' | 'error'
): void => {
  if (Platform.OS === 'web' || !isExpoNativeModuleAvailable('ExpoHaptics')) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const haptics = require('expo-haptics') as {
      notificationAsync?: (type: string) => Promise<void>;
      NotificationFeedbackType?: {
        Success?: string;
        Warning?: string;
        Error?: string;
      };
    };
    const typeMap = haptics?.NotificationFeedbackType;
    const type =
      kind === 'warning'
        ? typeMap?.Warning ?? 'warning'
        : kind === 'error'
        ? typeMap?.Error ?? 'error'
        : typeMap?.Success ?? 'success';
    haptics?.notificationAsync?.(type).catch(() => {});
  } catch {
    // Optional native module — silently ignore
  }
};
