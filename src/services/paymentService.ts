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

/**
 * - Tugas: Mengonversi nilai bertipe `unknown` menjadi `string` dengan nilai cadangan jika bukan string.
 * - Mengurus: Sanitasi field bertipe teks dari dokumen Firestore.
 * - Berkaitan dengan: `normalizePaymentTransaction`.
 */
const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

/**
 * - Tugas: Mengonversi nilai bertipe `unknown` menjadi angka finite dengan nilai cadangan jika tidak valid.
 * - Mengurus: Sanitasi field numerik (seperti nominal tagihan) dari dokumen Firestore.
 * - Berkaitan dengan: `normalizePaymentTransaction`.
 */
const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * - Tugas: Menentukan status transaksi pembayaran yang valid (`success`, `failed`, atau `pending`).
 * - Mengurus: Normalisasi nilai status transaksi pembayaran dari Firestore.
 * - Berkaitan dengan: `normalizePaymentTransaction` dan tipe `PaymentStatus`.
 */
const resolvePaymentStatus = (value: unknown): PaymentStatus => {
  if (value === 'success' || value === 'failed' || value === 'pending') {
    return value;
  }
  return 'pending';
};

/**
 * - Tugas: Mengubah dokumen mentah Firestore menjadi objek `PaymentTransaction` yang terstruktur dan aman digunakan UI.
 * - Mengurus: Data transaksi Midtrans Sandbox (orderId, invoiceId, snapToken, status, dan timestamp).
 * - Berkaitan dengan: `subscribePaymentTransactionsForStudent`, `subscribeAllPaymentTransactions`, dan layar pembayaran.
 */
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

/**
 * - Tugas: Mengurutkan daftar transaksi pembayaran dari yang paling baru berdasarkan `createdAt`.
 * - Mengurus: Urutan array `PaymentTransaction[]` untuk tampilan riwayat transaksi.
 * - Berkaitan dengan: `subscribePaymentTransactionsForStudent` dan `subscribeAllPaymentTransactions`.
 */
const sortTransactionsDesc = (
  items: PaymentTransaction[]
): PaymentTransaction[] =>
  [...items].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

/**
 * - Tugas: Membentuk objek `ApiResponse` gagal yang seragam beserta kode error-nya.
 * - Mengurus: Format respons error internal pada `paymentService`.
 * - Berkaitan dengan: `createCheckoutTransaction` dan `syncTransactionStatus`.
 */
const makeError = <T = never>(
  message: string,
  errorCode: ApiErrorCode
): ApiResponse<T> => ({
  ok: false,
  success: false,
  message,
  errorCode,
});

/**
 * - Tugas: Membentuk objek `ApiResponse` berhasil yang seragam beserta payload datanya.
 * - Mengurus: Format respons sukses internal pada `paymentService`.
 * - Berkaitan dengan: `createCheckoutTransaction` dan `syncTransactionStatus`.
 */
const makeSuccess = <T>(message: string, data: T): ApiResponse<T> => ({
  ok: true,
  success: true,
  message,
  data,
});

/**
 * - Tugas: Mengambil base URL backend pembayaran dari variabel lingkungan Expo.
 * - Mengurus: Resolusi URL backend pembayaran dengan fallback ke URL API presensi.
 * - Berkaitan dengan: `backendUrl.resolveBackendBaseUrl`, `createCheckoutTransaction`, dan `syncTransactionStatus`.
 */
const getPaymentApiBaseUrl = (): string =>
  resolveBackendBaseUrl(
    process.env.EXPO_PUBLIC_PAYMENT_API_URL,
    process.env.EXPO_PUBLIC_ATTENDANCE_API_URL
  );

/**
 * - Tugas: Memetakan kode status HTTP dari backend menjadi `ApiErrorCode` standar aplikasi.
 * - Mengurus: Konversi status HTTP (401, 403, 404, 409, 400/422, dll.) ke kode error domain.
 * - Berkaitan dengan: `createCheckoutTransaction` dan `syncTransactionStatus`.
 */
const mapHttpErrorCode = (status: number): ApiErrorCode => {
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION_ERROR';
  return 'INTERNAL_ERROR';
};

/**
 * - Tugas: Berlangganan pembaruan real-time daftar transaksi pembayaran milik seorang praktikan.
 * - Mengurus: Listener `onSnapshot` koleksi `paymentTransactions` di Firestore yang difilter berdasarkan `studentId`.
 * - Berkaitan dengan: `normalizePaymentTransaction`, `sortTransactionsDesc`, dan layar pembayaran praktikan.
 */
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

/**
 * - Tugas: Berlangganan pembaruan real-time seluruh transaksi pembayaran untuk kebutuhan pemantauan asisten/admin.
 * - Mengurus: Listener `onSnapshot` seluruh koleksi `paymentTransactions` di Firestore.
 * - Berkaitan dengan: `normalizePaymentTransaction`, `sortTransactionsDesc`, dan layar rekap pembayaran asisten.
 */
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

/**
 * - Tugas: Membuat transaksi checkout Midtrans Sandbox baru di backend untuk sebuah tagihan denda (`invoiceId`).
 * - Mengurus: Autentikasi Firebase ID Token, HTTP POST `/api/payments/create-transaction` dengan timeout, serta penanganan error jaringan/API.
 * - Berkaitan dengan: `getPaymentApiBaseUrl`, `firebaseConfig.auth`, dan fitur pembayaran denda praktikan.
 */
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

/**
 * - Tugas: Memeriksa dan menyinkronkan status transaksi pembayaran terbaru dari backend berdasarkan `orderId`.
 * - Mengurus: Autentikasi Firebase ID Token, HTTP GET `/api/payments/status/:orderId` dengan timeout, dan pembaruan data `PaymentTransaction`.
 * - Berkaitan dengan: `getPaymentApiBaseUrl`, `firebaseConfig.auth`, dan alur verifikasi status pembayaran.
 */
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
