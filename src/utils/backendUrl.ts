import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { extractLanHostFromUri, rewriteLocalhostUrl } from './urlRewrite';

export { extractLanHostFromUri, rewriteLocalhostUrl };

const extractMetroHostIp = (): string => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } })
      .expoGoConfig?.debuggerHost ||
    '';

  return extractLanHostFromUri(hostUri);
};

/**
 * Menyelaraskan URL backend lokal agar tetap dapat dijangkau oleh Expo Go di Android/iOS.
 * Ketika `localhost` / `127.0.0.1` dipakai pada perangkat fisik, hostname otomatis diganti ke IP LAN Metro host.
 */
export const resolveBackendBaseUrl = (
  preferredRaw?: string,
  fallbackRaw?: string
): string => {
  const raw = String(preferredRaw || fallbackRaw || '').trim();
  const lanHost = Platform.OS !== 'web' ? extractMetroHostIp() : '';
  return rewriteLocalhostUrl(raw, lanHost, Platform.OS === 'web');
};
