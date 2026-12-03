import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  buildBackendUrlCandidates,
  extractLanHostFromUri,
  isPrivateLanIpv4,
  rewriteLocalhostUrl,
} from './urlRewrite';

export {
  buildBackendUrlCandidates,
  extractLanHostFromUri,
  isPrivateLanIpv4,
  rewriteLocalhostUrl,
};

/**
 * Mengekstrak alamat IP host Metro/Expo Go dari konfigurasi Expo runtime.
 * - Tugas: Mengambil URI host dari `expoConfig.hostUri` atau `expoGoConfig.debuggerHost` lalu mengekstrak host LAN-nya.
 * - Mengurus: Data konfigurasi host Expo/Metro pada lingkungan non-web.
 * - Berkaitan dengan: `extractLanHostFromUri` di `./urlRewrite` dan `expo-constants`.
 */
const extractMetroHostIp = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } })
      .expoGoConfig?.debuggerHost ||
    '';

  return extractLanHostFromUri(hostUri);
};

/**
 * Mengambil hostname dari URL browser saat aplikasi berjalan di platform web.
 * - Tugas: Membaca `window.location.hostname` secara aman ketika `Platform.OS === 'web'`.
 * - Mengurus: Informasi hostname DOM browser dan penanganan fallback jika `window` tidak tersedia.
 * - Berkaitan dengan: `Platform` dari `react-native` serta `resolveBackendBaseUrl` dan `resolveBackendBaseUrlCandidates`.
 */
const extractWebHostname = (): string => {
  if (Platform.OS !== 'web') return '';
  try {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return String(window.location.hostname).trim();
    }
  } catch {
    // Abaikan jika tidak ada DOM window
  }
  return '';
};

/**
 * Menyelaraskan URL backend lokal agar tetap dapat dijangkau dari Expo Go, Development Build, maupun Web browser.
 * - Tugas: Menentukan URL dasar backend aktif dengan menulis ulang `localhost`/IP lama ke host LAN Metro atau hostname web.
 * - Mengurus: Konfigurasi URL endpoint backend berdasarkan platform (`web` vs native) dan input URL preferensi/fallback.
 * - Berkaitan dengan: `rewriteLocalhostUrl` di `./urlRewrite`, `extractMetroHostIp`, `extractWebHostname`, serta service API backend.
 */
export const resolveBackendBaseUrl = (
  preferredRaw?: string,
  fallbackRaw?: string
): string => {
  const raw = String(preferredRaw || fallbackRaw || '').trim();
  const isWeb = Platform.OS === 'web';
  const lanHost = !isWeb ? extractMetroHostIp() : '';
  const webHost = extractWebHostname();
  return rewriteLocalhostUrl(raw, lanHost, isWeb, webHost);
};

/**
 * Mengembalikan daftar kandidat URL backend untuk fallback koneksi bila IP LAN berubah.
 * - Tugas: Menyusun daftar berurutan kandidat URL backend yang dapat dicoba untuk koneksi.
 * - Mengurus: Resolusi URL utama dan alternatif berdasarkan host Metro/web serta URL mentah yang diberikan.
 * - Berkaitan dengan: `buildBackendUrlCandidates` di `./urlRewrite`, `extractMetroHostIp`, `extractWebHostname`, dan mekanisme retry API.
 */
export const resolveBackendBaseUrlCandidates = (
  preferredRaw?: string,
  fallbackRaw?: string
): string[] => {
  const raw = String(preferredRaw || fallbackRaw || '').trim();
  const isWeb = Platform.OS === 'web';
  const lanHost = !isWeb ? extractMetroHostIp() : '';
  const webHost = extractWebHostname();
  return buildBackendUrlCandidates(raw, lanHost, isWeb, webHost);
};
