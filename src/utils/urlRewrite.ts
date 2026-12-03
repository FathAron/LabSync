export const DEFAULT_LOCAL_BACKEND_PORT = 4000;

/**
 * Mengembalikan `true` bila hostname merupakan IPv4 privat RFC1918 (10.x, 192.168.x, 172.16-31.x).
 * - Tugas: Memvalidasi apakah string host termasuk rentang alamat IPv4 jaringan lokal privat.
 * - Mengurus: Data string hostname/IP untuk menentukan strategi penulisan ulang URL.
 * - Berkaitan dengan: `rewriteLocalhostUrl`, `buildBackendUrlCandidates`, dan re-export di `backendUrl.ts`.
 */
export const isPrivateLanIpv4 = (host: string): boolean => {
  const clean = String(host || '').trim();
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  const match172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(clean);
  if (match172) {
    const secondOctet = Number(match172[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
};

/**
 * Mengekstrak hostname IP LAN dari `hostUri` atau `debuggerHost` milik Metro/Expo Go.
 * Mengabaikan `localhost`, `127.0.0.1`, serta domain tunnel `.exp.direct`.
 * - Tugas: Membersihkan protokol dan port dari URI host Metro lalu mengembalikan hostname LAN yang valid.
 * - Mengurus: Data string URI host dari konfigurasi Expo/Metro.
 * - Berkaitan dengan: `extractMetroHostIp` di `backendUrl.ts` dan `rewriteLocalhostUrl`.
 */
export const extractLanHostFromUri = (hostUri: string | null | undefined): string => {
  const clean = String(hostUri || '').trim();
  if (!clean) return '';

  const withoutProtocol = clean.replace(/^[a-z]+:\/\//i, '');
  const hostPart = withoutProtocol.split(':')[0]?.trim() || '';
  if (
    !hostPart ||
    hostPart === 'localhost' ||
    hostPart === '127.0.0.1' ||
    hostPart.endsWith('.exp.direct')
  ) {
    return '';
  }

  return hostPart;
};

/**
 * Memecah URL HTTP/HTTPS menjadi komponen protokol, hostname, dan port (default ke `DEFAULT_LOCAL_BACKEND_PORT`).
 * - Tugas: Mem-parsing string URL dasar menjadi objek `{ protocol, hostname, port }` atau `null` jika tidak cocok.
 * - Mengurus: Data string URL endpoint backend lokal.
 * - Berkaitan dengan: `DEFAULT_LOCAL_BACKEND_PORT`, `rewriteLocalhostUrl`, dan `buildBackendUrlCandidates`.
 */
const parseHostAndPort = (
  url: string
): { protocol: string; hostname: string; port: string } | null => {
  const match = /^(https?):\/\/([^/:?#]+)(?::(\d+))?$/i.exec(url);
  if (!match) return null;
  return {
    protocol: match[1].toLowerCase(),
    hostname: match[2],
    port: match[3] || String(DEFAULT_LOCAL_BACKEND_PORT),
  };
};

/**
 * Menyelaraskan URL backend lokal agar tetap dapat dijangkau baik di Expo Go/Dev Client maupun Web:
 * - Non-web (`lanHost` dari Metro): menulis ulang `localhost`/`127.0.0.1` DAN IP LAN privat lama yang berbeda menjadi `lanHost`.
 * - Web dengan `webHostname` lokal (`localhost`/`127.0.0.1` atau IP LAN aktif): menulis ulang IP LAN privat lama menjadi `webHostname`.
 * - URL publik/HTTPS remote (mis. `https://api.labsync.campus.ac.id`) tidak pernah diubah.
 * - Tugas: Menghasilkan satu URL backend utama yang sudah disesuaikan dengan host jaringan aktif.
 * - Mengurus: Normalisasi URL mentah, pembersihan suffix `/api/attendance|payments`, dan substitusi host lokal/LAN.
 * - Berkaitan dengan: `parseHostAndPort`, `isPrivateLanIpv4`, `buildBackendUrlCandidates`, dan `resolveBackendBaseUrl` di `backendUrl.ts`.
 */
export const rewriteLocalhostUrl = (
  rawUrl: string | undefined,
  lanHost: string,
  isWeb: boolean,
  webHostname?: string
): string => {
  const raw = String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/(attendance|payments)$/i, '');

  const effectiveLanHost = !isWeb ? String(lanHost || '').trim() : '';
  const cleanWebHost = isWeb ? String(webHostname || '').trim() : '';

  if (!raw) {
    if (effectiveLanHost) {
      return `http://${effectiveLanHost}:${DEFAULT_LOCAL_BACKEND_PORT}`;
    }
    if (cleanWebHost && (cleanWebHost === 'localhost' || cleanWebHost === '127.0.0.1' || isPrivateLanIpv4(cleanWebHost))) {
      return `http://${cleanWebHost}:${DEFAULT_LOCAL_BACKEND_PORT}`;
    }
    return '';
  }

  const parsed = parseHostAndPort(raw);
  if (!parsed) {
    return raw;
  }

  const isLocalLoopback =
    parsed.hostname.toLowerCase() === 'localhost' || parsed.hostname === '127.0.0.1';
  const isStalePrivateLan = isPrivateLanIpv4(parsed.hostname);

  if (effectiveLanHost && (isLocalLoopback || (isStalePrivateLan && parsed.hostname !== effectiveLanHost))) {
    return `http://${effectiveLanHost}:${parsed.port}`;
  }

  if (
    cleanWebHost &&
    (cleanWebHost === 'localhost' || cleanWebHost === '127.0.0.1' || isPrivateLanIpv4(cleanWebHost)) &&
    isStalePrivateLan &&
    parsed.hostname !== cleanWebHost
  ) {
    return `http://${cleanWebHost}:${parsed.port}`;
  }

  return raw;
};

/**
 * Menghasilkan daftar URL kandidat terurut (utama + fallback) untuk ketahanan koneksi bila IP LAN berganti.
 * - Tugas: Mengumpulkan URL hasil penulisan ulang, fallback host web lokal, dan URL mentah ke dalam array unik.
 * - Mengurus: Daftar kandidat endpoint backend untuk dicoba berurutan saat request jaringan.
 * - Berkaitan dengan: `rewriteLocalhostUrl`, `parseHostAndPort`, `isPrivateLanIpv4`, dan `resolveBackendBaseUrlCandidates` di `backendUrl.ts`.
 */
export const buildBackendUrlCandidates = (
  rawUrl: string | undefined,
  lanHost: string,
  isWeb: boolean,
  webHostname?: string
): string[] => {
  const primary = rewriteLocalhostUrl(rawUrl, lanHost, isWeb, webHostname);
  const rawNormalized = String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/(attendance|payments)$/i, '');

  const candidates = new Set<string>();
  if (primary) candidates.add(primary);

  if (isWeb) {
    const cleanWebHost = String(webHostname || '').trim();
    const parsedPrimary = parseHostAndPort(primary || rawNormalized);
    const port = parsedPrimary?.port || String(DEFAULT_LOCAL_BACKEND_PORT);
    if (cleanWebHost && (cleanWebHost === 'localhost' || cleanWebHost === '127.0.0.1')) {
      candidates.add(`http://${cleanWebHost}:${port}`);
    }
  }

  if (rawNormalized && (isPrivateLanIpv4(parseHostAndPort(rawNormalized)?.hostname || '') || /^https?:/i.test(rawNormalized))) {
    candidates.add(rawNormalized);
  }

  return Array.from(candidates);
};
