export const DEFAULT_LOCAL_BACKEND_PORT = 4000;

/**
 * Mengekstrak hostname IP LAN dari `hostUri` atau `debuggerHost` milik Metro/Expo Go.
 * Mengabaikan `localhost`, `127.0.0.1`, serta domain tunnel `.exp.direct`.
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
 * Menyelaraskan URL backend lokal (`localhost` / `127.0.0.1` atau kosong) ke IP LAN host
 * ketika berjalan di Expo Go non-web agar permintaan HTTP dari perangkat Android/iOS berhasil.
 */
export const rewriteLocalhostUrl = (
  rawUrl: string | undefined,
  lanHost: string,
  isWeb: boolean
): string => {
  const raw = String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/(attendance|payments)$/i, '');

  const effectiveLanHost = !isWeb ? String(lanHost || '').trim() : '';

  if (!raw) {
    return effectiveLanHost
      ? `http://${effectiveLanHost}:${DEFAULT_LOCAL_BACKEND_PORT}`
      : '';
  }

  if (effectiveLanHost && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)) {
    const portMatch = /:(\d+)$/.exec(raw);
    const port = portMatch ? portMatch[1] : String(DEFAULT_LOCAL_BACKEND_PORT);
    return `http://${effectiveLanHost}:${port}`;
  }

  return raw;
};
