import { useCallback, useEffect, useState } from 'react';

import { useApp } from '../context/AppContext';

import {
  classifyLeaveReason,
  setAIErrorReporter,
} from '../services/aiService';

import {
  createLeaveRequest,
  reviewLeaveRequest as reviewLeaveRequestService,
  subscribeLeaveRequests,
} from '../services/leaveService';

import type {
  ApiResponse,
  LeaveAttachmentMeta,
  LeaveRequest,
  Session,
  UseLeaveResult,
} from '../types/models';

interface LeaveSnapshot {
  userId: string;
  requests: LeaveRequest[];
  loaded: boolean;
}

/**
 * Custom hook untuk mengelola pengajuan dan peninjauan izin praktikum.
 * - Tugas: Menyediakan daftar pengajuan izin real-time, jumlah izin `PENDING`, status loading/submitting, serta aksi pengajuan dan persetujuan izin.
 * - Mengurus: State `leaveSnapshot`, `submitting`, listener Firestore `subscribeLeaveRequests`, serta pelaporan error AI.
 * - Berkaitan dengan: `AppContext` (`useApp`), `leaveService`, `aiService`, `AssistantView`, dan komponen fitur perizinan.
 */
export const useLeave = (): UseLeaveResult => {
  const {
    currentUser,
    reportError,
    showToast,
  } = useApp();

  const [leaveSnapshot, setLeaveSnapshot] =
    useState<LeaveSnapshot>({
      userId: '',
      requests: [],
      loaded: false,
    });

  const [submitting, setSubmitting] = useState(false);

  // Menghubungkan error AI ke AppContext.
  useEffect(() => {
    setAIErrorReporter(reportError);

    return () => {
      setAIErrorReporter(null);
    };
  }, [reportError]);

  // Listener real-time pengajuan izin.
  useEffect(() => {
    if (!currentUser) {
      return;
    }

    const userId = currentUser.uid;

    const unsubscribe = subscribeLeaveRequests(
      currentUser,
      (requests) => {
        setLeaveSnapshot({
          userId,
          requests,
          loaded: true,
        });
      },
      (message) => {
        setLeaveSnapshot((previous) => ({
          userId,
          requests:
            previous.userId === userId
              ? previous.requests
              : [],
          loaded: true,
        }));

        reportError('firestore', message, 'leave');
      }
    );

    return unsubscribe;
  }, [currentUser, reportError]);

  // Data sesuai akun yang sedang login.
  const leaveRequests =
    currentUser &&
    leaveSnapshot.userId === currentUser.uid
      ? leaveSnapshot.requests
      : [];

  const loading =
    currentUser != null &&
    (
      leaveSnapshot.userId !== currentUser.uid ||
      !leaveSnapshot.loaded
    );

  // Jumlah izin yang menunggu pemeriksaan.
  const pendingCount = leaveRequests.filter(
    (request) => request.status === 'PENDING'
  ).length;

  /**
   * Mengajukan permohonan izin tidak hadir praktikum oleh praktikan.
   * - Tugas: Memvalidasi peran praktikan dan alasan izin, mengklasifikasikan alasan menggunakan AI, lalu menyimpan pengajuan ke Firestore.
   * - Mengurus: State `submitting`, panggilan AI `classifyLeaveReason`, penyimpanan data izin, serta notifikasi toast.
   * - Berkaitan dengan: `aiService` (`classifyLeaveReason`), `leaveService` (`createLeaveRequest`), dan `showToast`.
   */
  // Pengajuan izin praktikan.
  const submitLeaveRequest = useCallback(
    async (
      session: Session,
      reason: string,
      attachments: LeaveAttachmentMeta[] = []
    ): Promise<ApiResponse<LeaveRequest>> => {
      if (!currentUser) {
        return {
          ok: false,
          success: false,
          message: 'Silakan login terlebih dahulu.',
          errorCode: 'UNAUTHENTICATED',
        };
      }

      if (currentUser.role !== 'student') {
        return {
          ok: false,
          success: false,
          message: 'Hanya praktikan yang dapat mengajukan izin.',
          errorCode: 'FORBIDDEN',
        };
      }

      if (!reason.trim()) {
        return {
          ok: false,
          success: false,
          message: 'Alasan izin tidak boleh kosong.',
          errorCode: 'VALIDATION_ERROR',
        };
      }

      setSubmitting(true);

      try {
        // AI hanya memberikan klasifikasi pendukung.
        const aiResult = await classifyLeaveReason(reason);

        // Keputusan izin tetap PENDING.
        const result = await createLeaveRequest(
          currentUser,
          session,
          reason,
          aiResult,
          attachments
        );

        showToast(
          result.message,
          result.ok ? 'success' : 'error'
        );

        return result;
      } catch {
        const result: ApiResponse<LeaveRequest> = {
          ok: false,
          success: false,
          message: 'Terjadi kesalahan saat mengajukan izin.',
          errorCode: 'INTERNAL_ERROR',
        };

        showToast(result.message, 'error');

        return result;
      } finally {
        setSubmitting(false);
      }
    },
    [currentUser, showToast]
  );

  /**
   * Memproses keputusan persetujuan atau penolakan izin oleh asisten.
   * - Tugas: Memvalidasi peran asisten lalu mengirim keputusan (`APPROVED` atau `REJECTED`) beserta catatan tinjauan ke `leaveService`.
   * - Mengurus: State `submitting`, pembaruan status pengajuan izin di Firestore, dan notifikasi toast.
   * - Berkaitan dengan: `leaveService` (`reviewLeaveRequest`), `showToast`, dan `AssistantLeaveSection`.
   */
  // Pemeriksaan izin oleh asisten.
  const reviewLeaveRequest = useCallback(
    async (
      leaveId: string,
      decision: 'APPROVED' | 'REJECTED',
      reviewNotes = ''
    ): Promise<ApiResponse<void>> => {
      if (!currentUser) {
        return {
          ok: false,
          success: false,
          message: 'Silakan login terlebih dahulu.',
          errorCode: 'UNAUTHENTICATED',
        };
      }

      if (currentUser.role !== 'assistant') {
        return {
          ok: false,
          success: false,
          message: 'Hanya asisten yang dapat memeriksa izin.',
          errorCode: 'FORBIDDEN',
        };
      }

      setSubmitting(true);

      try {
        const result = await reviewLeaveRequestService(
          leaveId,
          currentUser,
          decision,
          reviewNotes
        );

        showToast(
          result.message,
          result.ok ? 'success' : 'error'
        );

        return result;
      } catch {
        const result: ApiResponse<void> = {
          ok: false,
          success: false,
          message: 'Gagal memproses keputusan izin.',
          errorCode: 'INTERNAL_ERROR',
        };

        showToast(result.message, 'error');

        return result;
      } finally {
        setSubmitting(false);
      }
    },
    [currentUser, showToast]
  );

  return {
    leaveRequests,
    pendingCount,
    loading,
    submitting,
    submitLeaveRequest,
    reviewLeaveRequest,
  };
};
