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

const extractMetroHostIp = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } })
      .expoGoConfig?.debuggerHost ||
    '';

  return extractLanHostFromUri(hostUri);
};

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
