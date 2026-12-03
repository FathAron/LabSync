export interface ParsedLabSyncQr {
  sessionId: string;
  qrToken: string;
}

/**
 * Mem-parsing string mentah hasil pemindaian QR Code presensi LabSync.
 * - Tugas: Mendukung format deep link (`labsync://attendance?...`) maupun JSON untuk mengekstrak `sessionId` dan `qrToken`.
 * - Mengurus: Validasi panjang input, host/path URL, struktur JSON, dan panjang minimum token (>= 16 karakter).
 * - Berkaitan dengan: Layar pemindai QR presensi mahasiswa dan format payload yang diterbitkan `AssistantQrSessionView`.
 */
export const parseLabSyncQrPayload = (rawInput: string): ParsedLabSyncQr | null => {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 1024) return null;

  if (trimmed.toLowerCase().startsWith('labsync://')) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.trim().toLowerCase();
      const path = parsed.pathname.trim().toLowerCase();
      if (host !== 'attendance' && path !== '/attendance') {
        return null;
      }
      const sessionId = (
        parsed.searchParams.get('s') ||
        parsed.searchParams.get('sessionId') ||
        ''
      ).trim();
      const qrToken = (
        parsed.searchParams.get('t') ||
        parsed.searchParams.get('token') ||
        ''
      ).trim();
      if (!sessionId || !qrToken || qrToken.length < 16) {
        return null;
      }
      return { sessionId, qrToken };
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const sessionId = String(parsed.s || parsed.sessionId || '').trim();
      const qrToken = String(parsed.t || parsed.token || parsed.qrToken || '').trim();
      if (!sessionId || !qrToken || qrToken.length < 16) {
        return null;
      }
      return { sessionId, qrToken };
    } catch {
      return null;
    }
  }

  return null;
};
