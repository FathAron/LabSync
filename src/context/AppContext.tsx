import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  INITIAL_ATTENDANCE,
  INITIAL_SESSIONS,
  type AttendanceRecord as MockAttendanceRecord,
  type Session as MockSession,
} from '../data/mockData';
import { formatTimeWIB, readStudent, sameId } from '../features/student/studentUtils';
import { isClassMatching } from '../utils/classUtils';
import type { FeedbackType, Id } from '../features/student/types';
import {
  loginUser,
  logoutUser,
  registerUser,
  sendPasswordReset,
  subscribeAuthState,
  type RegisterPayload,
} from '../services/authService';
import {
  registerPushTokenForCurrentUser,
  disablePushTokenForCurrentUser,
} from '../services/notificationService';
import type { ApiResponse, AssistantSubRole, UserProfile, UserRole } from '../types/models';
import { formatContextualError, type OperationContext } from '../utils/contextualError';

export type ToastTone = FeedbackType | 'warning' | 'danger';
export interface FeedbackToastState {
  key: number;
  type: ToastTone;
  message: string;
  withHistoryLink?: boolean;
}
export interface RecordAttendanceResult {
  success: boolean;
  ok: boolean;
  message: string;
  record?: MockAttendanceRecord;
}

export interface AppContextValue {
  currentUser: UserProfile | null;
  currentRole: UserRole | null;
  assistantRole: AssistantSubRole | null;
  isAslab: boolean;
  isAsprak: boolean;
  authLoading: boolean;
  syncError: string | null;
  setSyncError: (message: string | null) => void;
  currentAssistant: UserProfile | null;
  currentStudent: UserProfile | null;
  feedbackToast: FeedbackToastState | null;
  showToast: (message: string, type?: ToastTone, withHistoryLink?: boolean) => void;
  hideToast: () => void;
  notify: (feedback: { type: FeedbackType; message: string; withHistoryLink?: boolean }) => void;
  reportError: (
    source: 'auth' | 'firestore' | 'ai',
    message: string,
    context?: OperationContext
  ) => void;
  login: (email: string, password: string) => Promise<ApiResponse<UserProfile>>;
  register: (payload: RegisterPayload) => Promise<ApiResponse<UserProfile>>;
  logout: () => Promise<ApiResponse<void>>;
  resetPassword: (email: string) => Promise<ApiResponse<void>>;
  sessions: MockSession[];
  attendanceList: MockAttendanceRecord[];
  openSession: (sessionId: Id) => boolean;
  closeSession: (sessionId: Id) => boolean;
  recordAttendance: (sessionId: Id, student: unknown, notes?: string) => RecordAttendanceResult;
  hasStudentAttended: (sessionId: Id, studentId: Id) => boolean;
  getAttendanceForSession: (sessionId: Id) => MockAttendanceRecord[];
}
const AppContext = createContext<AppContextValue | null>(null);
const TOAST_DURATION_MS = 4000;
/**
 * Mengambil waktu saat ini dalam format string WIB.
 * - Tugas: Memformat timestamp `Date` saat ini ke string jam WIB dengan nilai fallback `'00:00 WIB'`.
 * - Mengurus: Pemformatan waktu lokal sesi praktikum.
 * - Berkaitan dengan: Utilitas `formatTimeWIB` dan pengelolaan status sesi pada `AppProvider`.
 */
const getCurrentWIBString = (): string => {
  return formatTimeWIB(new Date()) ?? '00:00 WIB';
};
/**
 * Komponen penyedia konteks global aplikasi (`AppContext`).
 * - Tugas: Menyediakan state autentikasi, error sinkronisasi, notifikasi toast, serta data dan aksi sesi/presensi mock ke seluruh komponen anak.
 * - Mengurus: State `currentUser`, `authLoading`, `syncError`, `feedbackToast`, `sessions`, `attendanceList`, serta langganan auth dan push token.
 * - Berkaitan dengan: `authService`, `notificationService`, `studentUtils`, `classUtils`, `contextualError`, dan hook `useApp`.
 */
export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<FeedbackToastState | null>(null);
  const [sessions, setSessions] = useState<MockSession[]>(INITIAL_SESSIONS);
  const [attendanceList, setAttendanceList] = useState<MockAttendanceRecord[]>(INITIAL_ATTENDANCE);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPushWarningRef = useRef<string | null>(null);
  /**
   * Menyembunyikan toast notifikasi yang sedang aktif.
   * - Tugas: Membatalkan timer auto-hide jika masih berjalan lalu mengosongkan state `feedbackToast`.
   * - Mengurus: Timer `toastTimerRef` dan state UI `feedbackToast`.
   * - Berkaitan dengan: `showToast` dan komponen penampil toast global.
   */
  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setFeedbackToast(null);
  }, []);
  /**
   * Menampilkan pesan toast sementara di UI aplikasi.
   * - Tugas: Mengatur state `feedbackToast` dengan pesan, tipe tone, dan opsi tautan riwayat, lalu menjadwalkan penutupan otomatis.
   * - Mengurus: State `feedbackToast` dan timer `toastTimerRef`.
   * - Berkaitan dengan: `notify`, `reportError`, `hideToast`, dan berbagai hook/screen yang memicu umpan balik pengguna.
   */
  const showToast = useCallback(
    (message: string, type: ToastTone = 'success', withHistoryLink = false) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setFeedbackToast({
        key: Date.now(),
        type,
        message,
        withHistoryLink,
      });
      toastTimerRef.current = setTimeout(() => {
        setFeedbackToast(null);
        toastTimerRef.current = null;
      }, TOAST_DURATION_MS);
    },
    []
  );
  /**
   * Menampilkan notifikasi umpan balik terstruktur menggunakan toast.
   * - Tugas: Meneruskan objek feedback ke `showToast` dengan default `withHistoryLink` bernilai `true` untuk tipe `'success'`.
   * - Mengurus: Pemanggilan notifikasi UI melalui `feedbackToast`.
   * - Berkaitan dengan: `showToast` dan fitur umpan balik modul praktikan.
   */
  const notify = useCallback(
    (feedback: { type: FeedbackType; message: string; withHistoryLink?: boolean }) => {
      showToast(
        feedback.message,
        feedback.type,
        feedback.withHistoryLink ?? feedback.type === 'success'
      );
    },
    [showToast]
  );
  /**
   * Melaporkan dan memformat error dari berbagai sumber layanan secara kontekstual.
   * - Tugas: Memformat pesan error lewat `formatContextualError`, mencatat detail teknis ke console, lalu menampilkannya via banner `syncError` atau toast.
   * - Mengurus: State `syncError` (untuk `'firestore'`) dan notifikasi toast (untuk `'auth'` dan `'ai'`).
   * - Berkaitan dengan: `contextualError`, `showToast`, `usePracticum`, `useLeave`, dan `useLaboratories`.
   */
  const reportError = useCallback(
    (
      source: 'auth' | 'firestore' | 'ai',
      message: string,
      context?: OperationContext
    ) => {
      const formatted = formatContextualError(message, context);
      console.warn(`[AppContext] Error (${source}):`, formatted.technicalDetails);

      if (source === 'firestore') {
        // Tampilkan banner kontekstual di bagian atas (Header),
        // hindari duplikasi toast error yang sama di bagian bawah.
        setSyncError(formatted.message);
        return;
      }
      if (source === 'ai') {
        showToast(formatted.message, 'warning');
        return;
      }
      showToast(formatted.message, 'error');
    },
    [showToast]
  );
  useEffect(() => {
    const unsubscribe = subscribeAuthState((user, errorMessage) => {
      setCurrentUser(user);
      setAuthLoading(false);
      if (errorMessage) {
        const formatted = formatContextualError(errorMessage, 'profile');
        setSyncError(formatted.message);
      } else {
        setSyncError(null);
      }
    });
    return () => {
      unsubscribe();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);
  // Registrasi token setelah login dan sinkronisasi ulang ketika aplikasi aktif kembali.
  // Pada foreground refresh, izin hanya diperiksa; dialog izin tidak dimunculkan berulang.
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) return undefined;

    let cancelled = false;

    /**
     * Menyinkronkan push notification token perangkat untuk pengguna yang sedang login.
     * - Tugas: Memanggil registrasi token push dan menampilkan toast peringatan satu kali jika registrasi gagal.
     * - Mengurus: Push token perangkat melalui API layanan notifikasi dan ref `lastPushWarningRef`.
     * - Berkaitan dengan: `notificationService` (`registerPushTokenForCurrentUser`), `AppState`, dan `showToast`.
     */
    const synchronizePushToken = async (requestPermission: boolean) => {
      try {
        const result = await registerPushTokenForCurrentUser({
          requestPermission,
        });

        if (!cancelled && !result.success) {
          console.warn('[Push Notification]', result.message);

          if (lastPushWarningRef.current !== result.message) {
            lastPushWarningRef.current = result.message;
            showToast(result.message, 'warning');
          }
        } else if (result.success) {
          lastPushWarningRef.current = null;
        }
      } catch (error: unknown) {
        if (!cancelled) {
          console.warn(
            '[Push Notification] Gagal menyinkronkan token:',
            error
          );
        }
      }
    };

    void synchronizePushToken(true);

    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextState) => {
        if (nextState === 'active') {
          void synchronizePushToken(false);
        }
      }
    );

    return () => {
      cancelled = true;
      appStateSubscription.remove();
    };
  }, [currentUser?.uid, showToast]);
  /**
   * Melakukan proses login pengguna dengan email dan kata sandi.
   * - Tugas: Memanggil `loginUser`, memperbarui `currentUser` serta membersihkan `syncError` saat berhasil, atau melaporkan error saat gagal.
   * - Mengurus: State `currentUser`, `syncError`, dan notifikasi hasil autentikasi.
   * - Berkaitan dengan: `authService` (`loginUser`), `showToast`, dan `reportError`.
   */
  const login = useCallback(
    async (email: string, password: string): Promise<ApiResponse<UserProfile>> => {
      const res = await loginUser(email, password);
      if (res.ok && res.data) {
        setCurrentUser(res.data);
        setSyncError(null);
        showToast(res.message, 'success');
      } else {
        reportError('auth', res.message);
      }
      return res;
    },
    [reportError, showToast]
  );
  /**
   * Mendaftarkan akun pengguna baru.
   * - Tugas: Memanggil `registerUser`, menyimpan profil pengguna baru ke `currentUser` jika berhasil, atau melaporkan error jika gagal.
   * - Mengurus: State `currentUser`, `syncError`, dan notifikasi hasil registrasi.
   * - Berkaitan dengan: `authService` (`registerUser`), `showToast`, dan `reportError`.
   */
  const register = useCallback(
    async (payload: RegisterPayload): Promise<ApiResponse<UserProfile>> => {
      const res = await registerUser(payload);
      if (res.ok && res.data) {
        setCurrentUser(res.data);
        setSyncError(null);
        showToast(res.message, 'success');
      } else {
        reportError('auth', res.message);
      }
      return res;
    },
    [reportError, showToast]
  );
  // Nonaktifkan token perangkat sebelum Firebase melakukan logout.
  /**
   * Melakukan proses logout pengguna dan menonaktifkan push token perangkat.
   * - Tugas: Mematikan token push saat ini sebelum memanggil `logoutUser`, lalu mereset state pengguna dan error sinkronisasi.
   * - Mengurus: Push token perangkat, state `currentUser`, dan `syncError`.
   * - Berkaitan dengan: `notificationService` (`disablePushTokenForCurrentUser`), `authService` (`logoutUser`), `showToast`, dan `reportError`.
   */
  const logout = useCallback(async (): Promise<ApiResponse<void>> => {
    try {
      const tokenResult = await disablePushTokenForCurrentUser();
      if (!tokenResult.success) {
        console.warn('[Push Notification]', tokenResult.message);
      }
    } catch (error) {
      console.warn('[Push Notification] Gagal menonaktifkan token:', error);
    }
    const res = await logoutUser();
    if (res.ok) {
      setCurrentUser(null);
      setSyncError(null);
      showToast(res.message, 'info');
    } else {
      reportError('auth', res.message);
    }
    return res;
  }, [reportError, showToast]);
  /**
   * Membuka sesi praktikum lokal/mock agar siap menerima presensi.
   * - Tugas: Memvalidasi status sesi target lalu mengubah statusnya menjadi `'ACTIVE'` beserta waktu `openedAt` dalam WIB.
   * - Mengurus: State array `sessions` dan notifikasi toast status pembukaan sesi.
   * - Berkaitan dengan: `sameId`, `getCurrentWIBString`, `showToast`, dan `AppContextValue`.
   */
  const openSession = useCallback(
    (sessionId: Id): boolean => {
      const target = sessions.find((s) => sameId(s.id, sessionId));
      if (!target) {
        showToast('Sesi praktikum tidak ditemukan.', 'error');
        return false;
      }
      if (target.status === 'CLOSED') {
        showToast('Sesi yang sudah ditutup tidak dapat dibuka kembali.', 'error');
        return false;
      }
      if (target.status === 'ACTIVE') {
        showToast('Sesi praktikum sudah dalam keadaan aktif.', 'info');
        return false;
      }
      const openedAt = getCurrentWIBString();
      setSessions((prev) =>
        prev.map((s) => (sameId(s.id, sessionId) ? { ...s, status: 'ACTIVE', openedAt } : s))
      );
      showToast(`Sesi ${target.courseName} (${target.className}) dibuka pukul ${openedAt}.`, 'success');
      return true;
    },
    [sessions, showToast]
  );
  /**
   * Menutup sesi praktikum lokal/mock yang sedang aktif.
   * - Tugas: Memastikan sesi target berstatus `'ACTIVE'` lalu mengubah statusnya menjadi `'CLOSED'` beserta waktu `closedAt` dalam WIB.
   * - Mengurus: State array `sessions` dan notifikasi toast penutupan sesi.
   * - Berkaitan dengan: `sameId`, `getCurrentWIBString`, `showToast`, dan `AppContextValue`.
   */
  const closeSession = useCallback(
    (sessionId: Id): boolean => {
      const target = sessions.find((s) => sameId(s.id, sessionId));
      if (!target) {
        showToast('Sesi praktikum tidak ditemukan.', 'error');
        return false;
      }
      if (target.status !== 'ACTIVE') {
        showToast('Hanya sesi yang sedang dibuka yang dapat ditutup.', 'error');
        return false;
      }
      const closedAt = getCurrentWIBString();
      setSessions((prev) =>
        prev.map((s) => (sameId(s.id, sessionId) ? { ...s, status: 'CLOSED', closedAt } : s))
      );
      showToast(`Sesi ${target.courseName} (${target.className}) ditutup pukul ${closedAt}.`, 'warning');
      return true;
    },
    [sessions, showToast]
  );
  /**
   * Memeriksa apakah seorang praktikan sudah tercatat hadir pada sesi tertentu.
   * - Tugas: Mengecek keberadaan entri pada `attendanceList` yang cocok dengan `sessionId` dan `studentId`.
   * - Mengurus: Pembacaan state `attendanceList`.
   * - Berkaitan dengan: `sameId`, `recordAttendance`, dan fitur validasi presensi.
   */
  const hasStudentAttended = useCallback(
    (sessionId: Id, studentId: Id): boolean => {
      return attendanceList.some(
        (item) => sameId(item.sessionId, sessionId) && sameId(item.studentId, studentId)
      );
    },
    [attendanceList]
  );
  /**
   * Mencatat presensi praktikan ke dalam state lokal/mock untuk sesi tertentu.
   * - Tugas: Memvalidasi identitas praktikan, kecocokan kelas, status sesi `'ACTIVE'`, serta duplikasi presensi sebelum menambahkan record baru.
   * - Mengurus: State `attendanceList` dan pembuatan objek `MockAttendanceRecord`.
   * - Berkaitan dengan: `readStudent`, `sameId`, `isClassMatching`, `formatTimeWIB`, dan `hasStudentAttended`.
   */
  const recordAttendance = useCallback(
    (sessionId: Id, studentInput: unknown, notes = ''): RecordAttendanceResult => {
      const fallbackStudent = currentUser?.role === 'student' ? currentUser : null;
      const parsedStudent = readStudent(studentInput ?? fallbackStudent);
      if (!parsedStudent) {
        return {
          success: false,
          ok: false,
          message: 'Identitas praktikan belum tersedia.',
        };
      }
      const targetSession = sessions.find((s) => sameId(s.id, sessionId));
      if (!targetSession) {
        return { success: false, ok: false, message: 'Data sesi tidak ditemukan.' };
      }
      const sessionTargetClass =
        ('targetClassCode' in targetSession && typeof targetSession.targetClassCode === 'string' && targetSession.targetClassCode) ||
        ('mainClass' in targetSession && typeof targetSession.mainClass === 'string' && targetSession.mainClass) ||
        targetSession.className;
      if (
        sessionTargetClass !== '' &&
        (parsedStudent.classCode || parsedStudent.className) !== '' &&
        !isClassMatching(parsedStudent.classCode || parsedStudent.className, sessionTargetClass)
      ) {
        return { success: false, ok: false, message: 'Sesi ini bukan untuk kelasmu.' };
      }
      if (targetSession.status !== 'ACTIVE') {
        return {
          success: false,
          ok: false,
          message:
            targetSession.status === 'PENDING'
              ? 'Presensi hanya dapat dilakukan saat sesi dibuka.'
              : 'Sesi praktikum telah ditutup.',
        };
      }
      if (hasStudentAttended(sessionId, parsedStudent.id)) {
        return {
          success: false,
          ok: false,
          message: 'Anda sudah melakukan presensi pada sesi ini.',
        };
      }
      const nowIso = new Date().toISOString();
      const attendedAt = formatTimeWIB(nowIso) ?? getCurrentWIBString();
      const newRecord: MockAttendanceRecord = {
        id: `${String(targetSession.id)}_${String(parsedStudent.id)}`,
        sessionId: String(targetSession.id),
        studentId: String(parsedStudent.id),
        studentNim: parsedStudent.nim,
        studentName: parsedStudent.name,
        timestamp: nowIso,
        attendedAt,
        status: 'Hadir',
        notes: typeof notes === 'string' ? notes.trim() : '',
      };
      setAttendanceList((prev) => [newRecord, ...prev]);
      return {
        success: true,
        ok: true,
        message: 'Presensi berhasil dicatat.',
        record: newRecord,
      };
    },
    [currentUser, hasStudentAttended, sessions]
  );
  /**
   * Mengambil seluruh daftar presensi untuk satu sesi tertentu.
   * - Tugas: Menyaring `attendanceList` berdasarkan kecocokan `sessionId`.
   * - Mengurus: Pembacaan state `attendanceList`.
   * - Berkaitan dengan: `sameId` dan tampilan rekap kehadiran pada komponen konsumen `AppContext`.
   */
  const getAttendanceForSession = useCallback(
    (sessionId: Id): MockAttendanceRecord[] => {
      return attendanceList.filter((item) => sameId(item.sessionId, sessionId));
    },
    [attendanceList]
  );
  const currentRole: UserRole | null = currentUser?.role ?? null;
  const assistantRole: AssistantSubRole | null =
    currentUser?.role === 'assistant'
      ? String(currentUser.assistantRole || '').trim().toLowerCase() === 'aslab'
        ? 'aslab'
        : 'asprak'
      : null;
  const isAslab = currentRole === 'assistant' && assistantRole === 'aslab';
  const isAsprak = currentRole === 'assistant' && assistantRole === 'asprak';
  const currentAssistant: UserProfile | null =
    currentUser?.role === 'assistant' ? currentUser : null;
  const currentStudent: UserProfile | null =
    currentUser?.role === 'student' ? currentUser : null;
  const value = useMemo<AppContextValue>(
    () => ({
      currentUser,
      currentRole,
      assistantRole,
      isAslab,
      isAsprak,
      authLoading,
      syncError,
      setSyncError,
      currentAssistant,
      currentStudent,
      feedbackToast,
      showToast,
      hideToast,
      notify,
      reportError,
      login,
      register,
      logout,
      resetPassword: sendPasswordReset,
      sessions,
      attendanceList,
      openSession,
      closeSession,
      recordAttendance,
      hasStudentAttended,
      getAttendanceForSession,
    }),
    [
      currentUser,
      currentRole,
      assistantRole,
      isAslab,
      isAsprak,
      authLoading,
      syncError,
      currentAssistant,
      currentStudent,
      feedbackToast,
      showToast,
      hideToast,
      notify,
      reportError,
      login,
      register,
      logout,
      sessions,
      attendanceList,
      openSession,
      closeSession,
      recordAttendance,
      hasStudentAttended,
      getAttendanceForSession,
    ]
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
/**
 * Custom hook untuk mengakses nilai `AppContext`.
 * - Tugas: Mengambil konteks aplikasi aktif dan melempar error jika dipanggil di luar `AppProvider`.
 * - Mengurus: Akses state dan aksi global dari `AppContext`.
 * - Berkaitan dengan: `AppProvider`, seluruh hook (`usePracticum`, `useLeave`, `useFines`, `useLaboratories`), dan screen aplikasi.
 */
export const useApp = (): AppContextValue => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp harus digunakan di dalam AppProvider.');
  }
  return context;
};
