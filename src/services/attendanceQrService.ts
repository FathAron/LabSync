import { auth } from './firebaseConfig';
import {
  parseLabSyncQrPayload,
  type ParsedLabSyncQr,
} from '../features/attendance/utils/qrPayload';
import type {
  ApiErrorCode,
  ApiResponse,
  AttendanceChallengePayload,
  AttendanceSubmitResult,
  AttendanceVerificationMethod,
  AttendanceVerifyResult,
} from '../types/models';

export { parseLabSyncQrPayload, type ParsedLabSyncQr };

const DEFAULT_TIMEOUT_MS = 12_000;

export const resolveAttendanceApiBaseUrl = (): string => {
  const fromAttendance = String(
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL || ''
  ).trim();
  const fromPayment = String(
    process.env.EXPO_PUBLIC_PAYMENT_API_URL || ''
  ).trim();
  const raw = fromAttendance || fromPayment;
  if (!raw) return '';
  return raw.replace(/\/+$/, '').replace(/\/api\/(attendance|payments)$/i, '');
};

const mapHttpErrorCode = (status: number, backendCode?: string): ApiErrorCode => {
  const upper = String(backendCode || '').toUpperCase();
  if (status === 401 || upper === 'UNAUTHENTICATED' || upper === 'INVALID_AUTH_TOKEN') {
    return 'UNAUTHENTICATED';
  }
  if (status === 403 || upper === 'FORBIDDEN') return 'FORBIDDEN';
  if (status === 404 || upper === 'NOT_FOUND' || upper === 'CHALLENGE_NOT_FOUND') {
    return 'NOT_FOUND';
  }
  if (status === 409) {
    if (upper === 'ALREADY_ATTENDED') return 'ALREADY_EXISTS';
    if (upper === 'SESSION_CLOSED' || upper === 'SESSION_NOT_ACTIVE') {
      return 'SESSION_NOT_ACTIVE';
    }
    return 'CONFLICT';
  }
  if (status === 400 || status === 410 || status === 429) return 'VALIDATION_ERROR';
  return 'INTERNAL_ERROR';
};

async function callAttendanceApi<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown> } = {}
): Promise<ApiResponse<T>> {
  const baseUrl = resolveAttendanceApiBaseUrl();
  if (!baseUrl) {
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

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
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      success: false,
      errorCode: 'NETWORK_ERROR',
      message: isAbort
        ? 'Koneksi ke server presensi terlalu lama. Periksa jaringan Anda.'
        : 'Tidak dapat terhubung ke server presensi QR. Pastikan backend aktif dan terhubung.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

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

export const closeSessionAttendanceChallenge = async (
  sessionId: string
): Promise<ApiResponse<{ sessionId: string; status: 'CLOSED'; closedAt: string }>> => {
  return callAttendanceApi('/api/attendance/session/close', {
    method: 'POST',
    body: { sessionId },
  });
};

export const verifyStudentAttendanceChallenge = async (params: {
  method: AttendanceVerificationMethod;
  qrData?: string;
  qrToken?: string;
  manualCode?: string;
  sessionId?: string;
}): Promise<ApiResponse<AttendanceVerifyResult>> => {
  return callAttendanceApi<AttendanceVerifyResult>('/api/attendance/verify', {
    method: 'POST',
    body: {
      method: params.method,
      qrData: params.qrData,
      qrToken: params.qrToken,
      manualCode: params.manualCode,
      sessionId: params.sessionId,
    },
  });
};

export const submitStudentAttendanceChallenge = async (params: {
  method: AttendanceVerificationMethod;
  qrData?: string;
  qrToken?: string;
  manualCode?: string;
  sessionId?: string;
  notes?: string;
  location?: {
    distanceMeters?: number;
    accuracyMeters?: number | null;
  } | null;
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
      location: params.location ?? undefined,
    },
  });
};
