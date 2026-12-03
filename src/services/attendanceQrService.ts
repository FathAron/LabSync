import { auth } from './firebaseConfig';
import {
  parseLabSyncQrPayload,
  type ParsedLabSyncQr,
} from '../features/attendance/utils/qrPayload';
import {
  resolveBackendBaseUrl,
  resolveBackendBaseUrlCandidates,
} from '../utils/backendUrl';
import type {
  ApiErrorCode,
  ApiResponse,
  AttendanceChallengePayload,
  AttendanceChallengeStatusPayload,
  AttendanceGeofenceSummary,
  AttendanceLocationPayload,
  AttendanceSubmitResult,
  AttendanceVerificationMethod,
  AttendanceVerifyResult,
} from '../types/models';

export { parseLabSyncQrPayload, type ParsedLabSyncQr };

export interface AttendanceApiErrorDetail {
  code?: string;
  geofence?: AttendanceGeofenceSummary;
  accuracyMeters?: number | null;
}

const DEFAULT_TIMEOUT_MS = 6_500;
const HEALTH_TIMEOUT_MS = 3_500;
const RETRY_DELAY_MS = 450;

/**
 * - Tugas: Menentukan URL dasar utama untuk API presensi QR dari environment variable.
 * - Mengurus: Resolusi URL backend dari `EXPO_PUBLIC_ATTENDANCE_API_URL` atau fallback `EXPO_PUBLIC_PAYMENT_API_URL`.
 * - Berkaitan dengan: `resolveBackendBaseUrl` di `utils/backendUrl` dan seluruh endpoint presensi QR.
 */
export const resolveAttendanceApiBaseUrl = (): string =>
  resolveBackendBaseUrl(
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL,
    process.env.EXPO_PUBLIC_PAYMENT_API_URL
  );

/**
 * - Tugas: Menghasilkan daftar kandidat URL dasar backend presensi QR untuk mekanisme fallback koneksi.
 * - Mengurus: Daftar URL kandidat dari `EXPO_PUBLIC_ATTENDANCE_API_URL` dan `EXPO_PUBLIC_PAYMENT_API_URL`.
 * - Berkaitan dengan: `resolveBackendBaseUrlCandidates`, `checkAttendanceServerHealth`, dan `callAttendanceApi`.
 */
export const resolveAttendanceApiBaseUrlCandidates = (): string[] =>
  resolveBackendBaseUrlCandidates(
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL,
    process.env.EXPO_PUBLIC_PAYMENT_API_URL
  );

/**
 * - Tugas: Memetakan status HTTP dan kode error backend menjadi `ApiErrorCode` standar aplikasi.
 * - Mengurus: Normalisasi kode error (401, 403, 404, 409, 4xx, dll.) agar konsisten di UI.
 * - Berkaitan dengan: `callAttendanceApi` dan tipe `ApiErrorCode` di `types/models`.
 */
const mapHttpErrorCode = (status: number, backendCode?: string): ApiErrorCode => {
  const upper = String(backendCode || '').toUpperCase();
  if (status === 401 || upper === 'UNAUTHENTICATED' || upper === 'INVALID_AUTH_TOKEN') {
    return 'UNAUTHENTICATED';
  }
  if (status === 403 || upper === 'FORBIDDEN' || upper === 'OUTSIDE_GEOFENCE') {
    return 'FORBIDDEN';
  }
  if (status === 404 || upper === 'NOT_FOUND' || upper === 'CHALLENGE_NOT_FOUND') {
    return 'NOT_FOUND';
  }
  if (status === 409) {
    if (upper === 'ALREADY_ATTENDED') return 'ALREADY_EXISTS';
    if (
      upper === 'SESSION_CLOSED' ||
      upper === 'SESSION_NOT_ACTIVE' ||
      upper === 'ATTENDANCE_NOT_OPEN'
    ) {
      return 'SESSION_NOT_ACTIVE';
    }
    return 'CONFLICT';
  }
  if (status === 400 || status === 410 || status === 422 || status === 429) {
    return 'VALIDATION_ERROR';
  }
  return 'INTERNAL_ERROR';
};

/**
 * - Tugas: Menunda eksekusi secara asinkron selama durasi milidetik tertentu.
 * - Mengurus: Timer `setTimeout` untuk jeda antar percobaan ulang (retry) jaringan.
 * - Berkaitan dengan: `callAttendanceApi`.
 */
const delayMs = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * - Tugas: Menjalankan satu permintaan `fetch` dengan batas waktu (timeout) menggunakan `AbortController`.
 * - Mengurus: Siklus hidup request HTTP, pembatalan timeout, dan penangkapan error jaringan.
 * - Berkaitan dengan: `checkAttendanceServerHealth` dan `callAttendanceApi`.
 */
async function fetchOnceWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ response: Response } | { networkError: true; aborted: boolean }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return { response };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return { networkError: true, aborted };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * - Tugas: Memeriksa kesehatan dan keterjangkauan server presensi QR melalui endpoint `/api/attendance/health`.
 * - Mengurus: Pengujian tiap kandidat URL backend dan pelaporan status server (`UP`) atau error jaringan.
 * - Berkaitan dengan: `resolveAttendanceApiBaseUrlCandidates`, `fetchOnceWithTimeout`, dan layar/fitur presensi QR.
 */
export async function checkAttendanceServerHealth(): Promise<
  ApiResponse<{ status: string; baseUrl: string; timestamp: string }>
> {
  const candidates = resolveAttendanceApiBaseUrlCandidates();
  if (candidates.length === 0) {
    return {
      ok: false,
      success: false,
      errorCode: 'NETWORK_ERROR',
      message: 'Server presensi QR belum dikonfigurasi.',
    };
  }

  let lastAborted = false;
  for (const baseUrl of candidates) {
    const probe = await fetchOnceWithTimeout(
      `${baseUrl}/api/attendance/health`,
      { method: 'GET' },
      HEALTH_TIMEOUT_MS
    );
    if ('networkError' in probe) {
      lastAborted = lastAborted || probe.aborted;
      continue;
    }
    const json = (await probe.response.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      timestamp?: string;
    };
    if (probe.response.ok && json.ok) {
      return {
        ok: true,
        success: true,
        message: 'Server presensi aktif.',
        data: {
          status: json.status || 'UP',
          baseUrl,
          timestamp: json.timestamp || new Date().toISOString(),
        },
      };
    }
  }

  const primaryUrl = candidates[0];
  return {
    ok: false,
    success: false,
    errorCode: 'NETWORK_ERROR',
    message: lastAborted
      ? `Koneksi ke server presensi (${primaryUrl}) terlalu lama. Periksa jaringan Wi-Fi atau pastikan backend aktif.`
      : `Tidak dapat terhubung ke server presensi LabSync (${primaryUrl}). Pastikan backend berjalan pada jaringan yang sama.`,
  };
}

/**
 * - Tugas: Mengirim permintaan API presensi terautentikasi ke backend dengan retry dan fallback kandidat URL.
 * - Mengurus: Pengambilan ID token Firebase Auth, header otorisasi, retry jaringan, dan parsing respons `ApiResponse<T>`.
 * - Berkaitan dengan: `firebaseConfig` (`auth`), `resolveAttendanceApiBaseUrlCandidates`, `fetchOnceWithTimeout`, dan `mapHttpErrorCode`.
 */
async function callAttendanceApi<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown> } = {}
): Promise<ApiResponse<T>> {
  const candidates = resolveAttendanceApiBaseUrlCandidates();
  if (candidates.length === 0) {
    return {
      ok: false,
      success: false,
      errorCode: 'NETWORK_ERROR',
      message:
        'Server presensi QR belum dikonfigurasi. Pastikan server LabSync berjalan dan EXPO_PUBLIC_PAYMENT_API_URL telah disetel.',
    };
  }

  const currentUser = auth?.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      success: false,
      errorCode: 'UNAUTHENTICATED',
      message: 'Silakan masuk ke akun Anda terlebih dahulu.',
    };
  }

  let idToken = '';
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    return {
      ok: false,
      success: false,
      errorCode: 'UNAUTHENTICATED',
      message: 'Gagal memverifikasi sesi login. Silakan masuk ulang.',
    };
  }

  const requestInit: RequestInit = {
    method: options.method ?? 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  };

  let lastAborted = false;
  let reachedAnyBaseUrl = false;
  let lastNetworkBaseUrl = candidates[0];

  for (let candidateIdx = 0; candidateIdx < candidates.length; candidateIdx += 1) {
    const baseUrl = candidates[candidateIdx];
    const maxAttemptsForCandidate = candidateIdx === 0 ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttemptsForCandidate; attempt += 1) {
      const result = await fetchOnceWithTimeout(
        `${baseUrl}${path}`,
        requestInit,
        DEFAULT_TIMEOUT_MS
      );

      if ('networkError' in result) {
        lastAborted = result.aborted;
        lastNetworkBaseUrl = baseUrl;
        if (attempt < maxAttemptsForCandidate) {
          await delayMs(RETRY_DELAY_MS);
        }
        continue;
      }

      reachedAnyBaseUrl = true;
      const { response } = result;
      const json = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        code?: string;
        data?: T;
      };

      if (!response.ok || json.ok === false) {
        const errorMessage =
          json.error ||
          json.message ||
          'Permintaan presensi gagal diproses oleh server.';
        return {
          ok: false,
          success: false,
          errorCode: mapHttpErrorCode(response.status, json.code),
          message: errorMessage,
          data: json as unknown as T,
        };
      }

      return {
        ok: true,
        success: true,
        message: json.message || 'Berhasil.',
        data: json.data,
      };
    }
  }

  if (!reachedAnyBaseUrl) {
    return {
      ok: false,
      success: false,
      errorCode: 'NETWORK_ERROR',
      message: lastAborted
        ? `Koneksi ke server presensi (${lastNetworkBaseUrl}) terlalu lama. Pastikan backend aktif di jaringan yang sama.`
        : `Tidak dapat terhubung ke server presensi LabSync (${lastNetworkBaseUrl}). Pastikan backend berjalan pada jaringan yang sama.`,
    };
  }

  return {
    ok: false,
    success: false,
    errorCode: 'NETWORK_ERROR',
    message: 'Gagal menghubungi server presensi LabSync.',
  };
}

/**
 * - Tugas: Mengambil status challenge presensi aktif untuk suatu sesi praktikum.
 * - Mengurus: Request GET ke `/api/attendance/challenge/:sessionId` dan data `AttendanceChallengeStatusPayload`.
 * - Berkaitan dengan: `callAttendanceApi` dan fitur manajemen presensi asisten/praktikan.
 */
export const fetchSessionAttendanceStatus = async (
  sessionId: string
): Promise<ApiResponse<AttendanceChallengeStatusPayload>> => {
  return callAttendanceApi<AttendanceChallengeStatusPayload>(
    `/api/attendance/challenge/${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
    }
  );
};

/**
 * - Tugas: Meminta atau memperbarui challenge presensi (QR token dan/atau kode manual) untuk sesi tertentu.
 * - Mengurus: Request POST ke `/api/attendance/challenge` dengan opsi mulai sesi, refresh QR, dan regenerasi kode.
 * - Berkaitan dengan: `callAttendanceApi`, tipe `AttendanceChallengePayload`, dan layar QR asisten.
 */
export const requestSessionAttendanceChallenge = async (params: {
  sessionId: string;
  startSession?: boolean;
  forceRefreshQr?: boolean;
  regenerateManualCode?: boolean;
  invalidatePreviousQr?: boolean;
}): Promise<ApiResponse<AttendanceChallengePayload>> => {
  return callAttendanceApi<AttendanceChallengePayload>('/api/attendance/challenge', {
    method: 'POST',
    body: {
      sessionId: params.sessionId,
      startSession: Boolean(params.startSession),
      forceRefreshQr: Boolean(params.forceRefreshQr),
      regenerateManualCode: Boolean(params.regenerateManualCode),
      invalidatePreviousQr: Boolean(params.invalidatePreviousQr),
    },
  });
};

/**
 * - Tugas: Menutup jendela presensi aktif (tanpa menutup keseluruhan sesi) pada backend.
 * - Mengurus: Request POST ke `/api/attendance/challenge/close` berdasarkan `sessionId`.
 * - Berkaitan dengan: `callAttendanceApi` dan kontrol presensi pada fitur sesi asisten.
 */
export const closeSessionAttendanceWindow = async (
  sessionId: string
): Promise<ApiResponse<{ sessionId: string; attendanceOpen: false }>> => {
  return callAttendanceApi('/api/attendance/challenge/close', {
    method: 'POST',
    body: { sessionId },
  });
};

/**
 * - Tugas: Menutup sesi presensi secara permanen beserta challenge presensinya.
 * - Mengurus: Request POST ke `/api/attendance/session/close` dan status penutupan sesi (`CLOSED`).
 * - Berkaitan dengan: `callAttendanceApi` dan manajemen siklus hidup sesi praktikum.
 */
export const closeSessionAttendanceChallenge = async (
  sessionId: string
): Promise<ApiResponse<{ sessionId: string; status: 'CLOSED'; closedAt: string }>> => {
  return callAttendanceApi('/api/attendance/session/close', {
    method: 'POST',
    body: { sessionId },
  });
};

/**
 * - Tugas: Memverifikasi kelayakan presensi praktikan (QR atau kode manual + lokasi geofence) sebelum submit final.
 * - Mengurus: Request POST ke `/api/attendance/verify` dengan metode verifikasi, token/kode, dan koordinat lokasi.
 * - Berkaitan dengan: `callAttendanceApi`, tipe `AttendanceVerifyResult`, dan alur scan/input presensi praktikan.
 */
export const verifyStudentAttendanceChallenge = async (params: {
  method: AttendanceVerificationMethod;
  qrData?: string;
  qrToken?: string;
  manualCode?: string;
  sessionId?: string;
  location: AttendanceLocationPayload;
}): Promise<ApiResponse<AttendanceVerifyResult>> => {
  return callAttendanceApi<AttendanceVerifyResult>('/api/attendance/verify', {
    method: 'POST',
    body: {
      method: params.method,
      qrData: params.qrData,
      qrToken: params.qrToken,
      manualCode: params.manualCode,
      sessionId: params.sessionId,
      location: params.location,
    },
  });
};

/**
 * - Tugas: Mengirim dan mencatat presensi final praktikan ke server beserta lokasi dan catatan opsional.
 * - Mengurus: Request POST ke `/api/attendance/submit` dan respons `AttendanceSubmitResult`.
 * - Berkaitan dengan: `callAttendanceApi`, `verifyStudentAttendanceChallenge`, dan layar presensi praktikan.
 */
export const submitStudentAttendanceChallenge = async (params: {
  method: AttendanceVerificationMethod;
  qrData?: string;
  qrToken?: string;
  manualCode?: string;
  sessionId?: string;
  notes?: string;
  location: AttendanceLocationPayload;
}): Promise<ApiResponse<AttendanceSubmitResult>> => {
  return callAttendanceApi<AttendanceSubmitResult>('/api/attendance/submit', {
    method: 'POST',
    body: {
      method: params.method,
      qrData: params.qrData,
      qrToken: params.qrToken,
      manualCode: params.manualCode,
      sessionId: params.sessionId,
      notes: params.notes,
      location: params.location,
    },
  });
};
