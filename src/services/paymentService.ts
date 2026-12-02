import {
  collection,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  ApiErrorCode,
  ApiResponse,
  CreateCheckoutTransactionResult,
  PaymentStatus,
  PaymentTransaction,
} from '../types/models';

import { resolveBackendBaseUrl } from '../utils/backendUrl';
import { auth, db, isFirebaseConfigured } from './firebaseConfig';

const REQUEST_TIMEOUT_MS = 15_000;

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const resolvePaymentStatus = (value: unknown): PaymentStatus => {
  if (value === 'success' || value === 'failed' || value === 'pending') {
    return value;
  }
  return 'pending';
};

export const normalizePaymentTransaction = (
  raw: Record<string, unknown>,
  id: string
): PaymentTransaction => ({
  orderId: asString(raw.orderId, id) || id,
  invoiceId: asString(raw.invoiceId),
  studentId: asString(raw.studentId),
  sessionId: asString(raw.sessionId),
  amount: asNumber(raw.amount, 0),
  provider: 'midtrans_sandbox',
  ...(typeof raw.snapToken === 'string' ? { snapToken: raw.snapToken } : {}),
  ...(typeof raw.redirectUrl === 'string'
    ? { redirectUrl: raw.redirectUrl }
    : {}),
  paymentType: typeof raw.paymentType === 'string' ? raw.paymentType : null,
  midtransTransactionId:
    typeof raw.midtransTransactionId === 'string'
      ? raw.midtransTransactionId
      : null,
  ...(typeof raw.midtransStatus === 'string'
    ? { midtransStatus: raw.midtransStatus }
    : {}),
  status: resolvePaymentStatus(raw.status),
  paidAt: typeof raw.paidAt === 'string' ? raw.paidAt : null,
  createdAt: asString(raw.createdAt),
  updatedAt: asString(raw.updatedAt),
});

const sortTransactionsDesc = (
  items: PaymentTransaction[]
): PaymentTransaction[] =>
  [...items].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

const makeError = <T = never>(
  message: string,
  errorCode: ApiErrorCode
): ApiResponse<T> => ({
  ok: false,
  success: false,
  message,
  errorCode,
});

const makeSuccess = <T>(message: string, data: T): ApiResponse<T> => ({
  ok: true,
  success: true,
  message,
  data,
});

const getPaymentApiBaseUrl = (): string =>
  resolveBackendBaseUrl(
    process.env.EXPO_PUBLIC_PAYMENT_API_URL,
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL
  );

const mapHttpErrorCode = (status: number): ApiErrorCode => {
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION_ERROR';
  return 'INTERNAL_ERROR';
};

export const subscribePaymentTransactionsForStudent = (
  studentId: string,
  onData: (transactions: PaymentTransaction[]) => void,
  onError?: (error: Error) => void
): Unsubscribe => {
  if (!isFirebaseConfigured || !studentId.trim()) {
    onData([]);
    return () => undefined;
  }

  const q = query(
    collection(db, 'paymentTransactions'),
    where('studentId', '==', studentId.trim())
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizePaymentTransaction(
          docSnap.data() as Record<string, unknown>,
          docSnap.id
        )
      );
      onData(sortTransactionsDesc(items));
    },
    (error) => {
      console.warn('[paymentService] Gagal memantau transaksi praktikan:', error);
      onError?.(error);
    }
  );
};

export const subscribeAllPaymentTransactions = (
  onData: (transactions: PaymentTransaction[]) => void,
  onError?: (error: Error) => void
): Unsubscribe => {
  if (!isFirebaseConfigured) {
    onData([]);
    return () => undefined;
  }

  return onSnapshot(
    collection(db, 'paymentTransactions'),
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizePaymentTransaction(
          docSnap.data() as Record<string, unknown>,
          docSnap.id
        )
      );
      onData(sortTransactionsDesc(items));
    },
    (error) => {
      console.warn('[paymentService] Gagal memantau seluruh transaksi:', error);
      onError?.(error);
    }
  );
};

export const createCheckoutTransaction = async (
  invoiceId: string
): Promise<ApiResponse<CreateCheckoutTransactionResult>> => {
  if (!invoiceId.trim()) {
    return makeError('ID tagihan tidak valid.', 'VALIDATION_ERROR');
  }

  const baseUrl = getPaymentApiBaseUrl();
  if (!baseUrl) {
    return makeError(
      'URL backend pembayaran (EXPO_PUBLIC_PAYMENT_API_URL) belum dikonfigurasi.',
      'INTERNAL_ERROR'
    );
  }

  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    return makeError(
      'Sesi login tidak ditemukan. Silakan login ulang.',
      'UNAUTHENTICATED'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const idToken = await firebaseUser.getIdToken();
    const response = await fetch(`${baseUrl}/api/payments/create-transaction`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ invoiceId: invoiceId.trim() }),
      signal: controller.signal,
    });

    const json = (await response.json().catch(() => null)) as {
      ok?: boolean;
      message?: string;
      data?: CreateCheckoutTransactionResult;
      errorCode?: ApiErrorCode;
    } | null;

    if (!response.ok || !json?.ok || !json.data) {
      return makeError(
        json?.message || `Gagal membuat transaksi pembayaran (HTTP ${response.status}).`,
        json?.errorCode ?? mapHttpErrorCode(response.status)
      );
    }

    return makeSuccess(
      json.message || 'Transaksi Midtrans Sandbox berhasil dibuat.',
      json.data
    );
  } catch (error) {
    const isAbort =
      error instanceof Error && error.name === 'AbortError';
    return makeError(
      isAbort
        ? 'Permintaan ke server pembayaran melebihi batas waktu.'
        : 'Gagal terhubung ke backend pembayaran. Periksa koneksi jaringan Anda.',
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }
};

export const syncTransactionStatus = async (
  orderId: string
): Promise<ApiResponse<PaymentTransaction>> => {
  if (!orderId.trim()) {
    return makeError('Order ID tidak valid.', 'VALIDATION_ERROR');
  }

  const baseUrl = getPaymentApiBaseUrl();
  if (!baseUrl) {
    return makeError(
      'URL backend pembayaran (EXPO_PUBLIC_PAYMENT_API_URL) belum dikonfigurasi.',
      'INTERNAL_ERROR'
    );
  }

  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    return makeError(
      'Sesi login tidak ditemukan. Silakan login ulang.',
      'UNAUTHENTICATED'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const idToken = await firebaseUser.getIdToken();
    const response = await fetch(
      `${baseUrl}/api/payments/status/${encodeURIComponent(orderId.trim())}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller.signal,
      }
    );

    const json = (await response.json().catch(() => null)) as {
      ok?: boolean;
      message?: string;
      data?: PaymentTransaction;
      errorCode?: ApiErrorCode;
    } | null;

    if (!response.ok || !json?.ok || !json.data) {
      return makeError(
        json?.message || `Gagal memeriksa status transaksi (HTTP ${response.status}).`,
        json?.errorCode ?? mapHttpErrorCode(response.status)
      );
    }

    return makeSuccess(
      json.message || 'Status transaksi berhasil disinkronkan.',
      json.data
    );
  } catch (error) {
    const isAbort =
      error instanceof Error && error.name === 'AbortError';
    return makeError(
      isAbort
        ? 'Sinkronisasi status pembayaran melebihi batas waktu.'
        : 'Gagal terhubung ke backend pembayaran untuk sinkronisasi status.',
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeoutId);
  }
};
