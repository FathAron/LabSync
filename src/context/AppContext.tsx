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
const getCurrentWIBString = (): string => {
  return formatTimeWIB(new Date()) ?? '00:00 WIB';
};
export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<FeedbackToastState | null>(null);
  const [sessions, setSessions] = useState<MockSession[]>(INITIAL_SESSIONS);
  const [attendanceList, setAttendanceList] = useState<MockAttendanceRecord[]>(INITIAL_ATTENDANCE);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPushWarningRef = useRef<string | null>(null);
  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setFeedbackToast(null);
  }, []);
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
  const hasStudentAttended = useCallback(
    (sessionId: Id, studentId: Id): boolean => {
      return attendanceList.some(
        (item) => sameId(item.sessionId, sessionId) && sameId(item.studentId, studentId)
      );
    },
    [attendanceList]
  );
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
export const useApp = (): AppContextValue => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp harus digunakan di dalam AppProvider.');
  }
  return context;
};
