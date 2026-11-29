import {
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  ApiErrorCode,
  ApiResponse,
  FineInvoice,
  FineInvoiceStatus,
} from '../types/models';

import { db, isFirebaseConfigured } from './firebaseConfig';

const VALID_INVOICE_STATUSES: FineInvoiceStatus[] = [
  'UNPAID',
  'PENDING',
  'PAID',
  'FAILED',
  'WAIVED',
];

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const resolveInvoiceStatus = (value: unknown): FineInvoiceStatus => {
  if (
    typeof value === 'string' &&
    VALID_INVOICE_STATUSES.includes(value as FineInvoiceStatus)
  ) {
    return value as FineInvoiceStatus;
  }
  return 'UNPAID';
};

export const normalizeFineInvoice = (
  raw: Record<string, unknown>,
  id: string
): FineInvoice => ({
  id: asString(raw.id, id) || id,
  sessionId: asString(raw.sessionId),
  sessionTitle: asString(raw.sessionTitle),
  courseCode: asString(raw.courseCode),
  courseName: asString(raw.courseName),
  laboratoryId: asString(raw.laboratoryId),
  laboratoryName: asString(raw.laboratoryName),
  studentId: asString(raw.studentId),
  studentNim: asString(raw.studentNim),
  studentName: asString(raw.studentName),
  className: asString(raw.className),
  attendanceId: asString(raw.attendanceId),
  attendanceTimestamp: asString(raw.attendanceTimestamp),
  sessionStartAt: asString(raw.sessionStartAt),
  gracePeriodMinutes: asNumber(raw.gracePeriodMinutes, 15),
  lateMinutes: asNumber(raw.lateMinutes, 0),
  amount: asNumber(raw.amount, 0),
  status: resolveInvoiceStatus(raw.status),
  latestOrderId:
    typeof raw.latestOrderId === 'string' ? raw.latestOrderId : null,
  paidAt: typeof raw.paidAt === 'string' ? raw.paidAt : null,
  createdAt: asString(raw.createdAt),
  updatedAt: asString(raw.updatedAt),
});

const sortInvoicesDesc = (items: FineInvoice[]): FineInvoice[] =>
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

export const subscribeFineInvoicesForStudent = (
  studentId: string,
  onData: (invoices: FineInvoice[]) => void,
  onError?: (error: Error) => void
): Unsubscribe => {
  if (!isFirebaseConfigured || !studentId.trim()) {
    onData([]);
    return () => undefined;
  }

  const q = query(
    collection(db, 'fineInvoices'),
    where('studentId', '==', studentId.trim())
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizeFineInvoice(
          docSnap.data() as Record<string, unknown>,
          docSnap.id
        )
      );
      onData(sortInvoicesDesc(items));
    },
    (error) => {
      console.warn('[fineService] Gagal memantau tagihan praktikan:', error);
      onError?.(error);
    }
  );
};

export const subscribeAllFineInvoices = (
  onData: (invoices: FineInvoice[]) => void,
  onError?: (error: Error) => void
): Unsubscribe => {
  if (!isFirebaseConfigured) {
    onData([]);
    return () => undefined;
  }

  return onSnapshot(
    collection(db, 'fineInvoices'),
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizeFineInvoice(
          docSnap.data() as Record<string, unknown>,
          docSnap.id
        )
      );
      onData(sortInvoicesDesc(items));
    },
    (error) => {
      console.warn('[fineService] Gagal memantau seluruh tagihan:', error);
      onError?.(error);
    }
  );
};

export const fetchFineInvoicesForStudent = async (
  studentId: string
): Promise<ApiResponse<FineInvoice[]>> => {
  if (!isFirebaseConfigured) {
    return makeError('Konfigurasi Firebase belum tersedia.', 'INTERNAL_ERROR');
  }
  if (!studentId.trim()) {
    return makeError('ID praktikan tidak valid.', 'VALIDATION_ERROR');
  }

  try {
    const q = query(
      collection(db, 'fineInvoices'),
      where('studentId', '==', studentId.trim())
    );
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((docSnap) =>
      normalizeFineInvoice(
        docSnap.data() as Record<string, unknown>,
        docSnap.id
      )
    );
    return makeSuccess('Daftar tagihan berhasil dimuat.', sortInvoicesDesc(items));
  } catch (error) {
    console.warn('[fineService] fetchFineInvoicesForStudent error:', error);
    return makeError('Gagal memuat tagihan denda.', 'INTERNAL_ERROR');
  }
};

export const fetchAllFineInvoices = async (): Promise<
  ApiResponse<FineInvoice[]>
> => {
  if (!isFirebaseConfigured) {
    return makeError('Konfigurasi Firebase belum tersedia.', 'INTERNAL_ERROR');
  }

  try {
    const snapshot = await getDocs(collection(db, 'fineInvoices'));
    const items = snapshot.docs.map((docSnap) =>
      normalizeFineInvoice(
        docSnap.data() as Record<string, unknown>,
        docSnap.id
      )
    );
    return makeSuccess('Rekap tagihan berhasil dimuat.', sortInvoicesDesc(items));
  } catch (error) {
    console.warn('[fineService] fetchAllFineInvoices error:', error);
    return makeError('Gagal memuat rekap tagihan denda.', 'INTERNAL_ERROR');
  }
};

export interface FineSummary {
  totalInvoices: number;
  paidCount: number;
  pendingCount: number;
  unpaidCount: number;
  failedCount: number;
  waivedCount: number;
  totalPaidAmount: number;
  totalOutstandingAmount: number;
}

export const summarizeFineInvoices = (
  invoices: FineInvoice[]
): FineSummary => {
  let paidCount = 0;
  let pendingCount = 0;
  let unpaidCount = 0;
  let failedCount = 0;
  let waivedCount = 0;
  let totalPaidAmount = 0;
  let totalOutstandingAmount = 0;

  for (const inv of invoices) {
    switch (inv.status) {
      case 'PAID':
        paidCount += 1;
        totalPaidAmount += inv.amount;
        break;
      case 'PENDING':
        pendingCount += 1;
        totalOutstandingAmount += inv.amount;
        break;
      case 'UNPAID':
        unpaidCount += 1;
        totalOutstandingAmount += inv.amount;
        break;
      case 'FAILED':
        failedCount += 1;
        totalOutstandingAmount += inv.amount;
        break;
      case 'WAIVED':
        waivedCount += 1;
        break;
    }
  }

  return {
    totalInvoices: invoices.length,
    paidCount,
    pendingCount,
    unpaidCount,
    failedCount,
    waivedCount,
    totalPaidAmount,
    totalOutstandingAmount,
  };
};
