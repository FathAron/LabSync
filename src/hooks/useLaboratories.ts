import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useApp } from '../context/AppContext';

import {
  createLaboratory as createLaboratoryService,
  deleteLaboratory as deleteLaboratoryService,
  subscribeLaboratories,
  subscribeAsprakUsers,
  updateLaboratory as updateLaboratoryService,
  assignStudentToLaboratory as assignStudentToLaboratoryService,
  removeStudentFromLaboratory as removeStudentFromLaboratoryService,
  moveStudentBetweenLaboratories as moveStudentBetweenLaboratoriesService,
  assignAssistantToLaboratory as assignAssistantToLaboratoryService,
  removeAssistantFromLaboratory as removeAssistantFromLaboratoryService,
  moveAssistantBetweenLaboratories as moveAssistantBetweenLaboratoriesService,
} from '../services/laboratoryService';

import type {
  ApiResponse,
  CreateLaboratoryInput,
  Laboratory,
  UseLaboratoriesResult,
  UserProfile,
} from '../types/models';

interface LaboratorySnapshot {
  userId: string;
  items: Laboratory[];
  loaded: boolean;
}

interface AsprakSnapshot {
  userId: string;
  items: UserProfile[];
  loaded: boolean;
}

type LaboratoryDistributionActions = {
  assignStudentToLaboratory: (
    laboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  removeStudentFromLaboratory: (
    laboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  moveStudentBetweenLaboratories: (
    sourceLaboratoryId: string,
    destinationLaboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  assignAssistantToLaboratory: (
    laboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;

  removeAssistantFromLaboratory: (
    laboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;

  moveAssistantBetweenLaboratories: (
    sourceLaboratoryId: string,
    destinationLaboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;
};

type AslabLaboratoriesResult =
  UseLaboratoriesResult &
  LaboratoryDistributionActions & {
    asprakUsers: UserProfile[];
    asprakLoading: boolean;
  };

/**
 * Custom hook untuk mengelola data laboratorium, daftar Asprak, serta distribusi praktikan dan asisten antar laboratorium.
 * - Tugas: Menyediakan daftar laboratorium dan Asprak secara real-time beserta seluruh aksi CRUD laboratorium dan penugasan anggota.
 * - Mengurus: State `snapshot`, `asprakSnapshot`, serta sinkronisasi Firestore untuk laboratorium dan pengguna Asprak.
 * - Berkaitan dengan: `AppContext` (`useApp`), `laboratoryService`, `AssistantView`, dan `LaboratoryManagementModal`.
 */
export const useLaboratories = (): AslabLaboratoriesResult => {
  const { currentUser, reportError } = useApp();

  const [snapshot, setSnapshot] =
    useState<LaboratorySnapshot>({
      userId: '',
      items: [],
      loaded: false,
    });

  const [asprakSnapshot, setAsprakSnapshot] =
    useState<AsprakSnapshot>({
      userId: '',
      items: [],
      loaded: false,
    });

  useEffect(() => {
    if (!currentUser) {
      return;
    }

    const userId = currentUser.uid;

    const unsubscribe = subscribeLaboratories(
      (items) => {
        setSnapshot({
          userId,
          items,
          loaded: true,
        });
      },
      (message) => {
        setSnapshot((previous) => ({
          userId,
          items:
            previous.userId === userId
              ? previous.items
              : [],
          loaded: true,
        }));

        reportError('firestore', message);
      }
    );

    return unsubscribe;
  }, [currentUser, reportError]);

  const isAslab =
    currentUser?.role === 'assistant' &&
    currentUser.assistantRole?.toLowerCase().trim() === 'aslab';

  useEffect(() => {
    if (!currentUser || !isAslab) {
      return;
    }

    const userId = currentUser.uid;

    const unsubscribe = subscribeAsprakUsers(
      (items) => {
        setAsprakSnapshot({
          userId,
          items,
          loaded: true,
        });
      },
      (message) => {
        setAsprakSnapshot((previous) => ({
          userId,
          items:
            previous.userId === userId
              ? previous.items
              : [],
          loaded: true,
        }));

        reportError('firestore', message);
      }
    );

    return unsubscribe;
  }, [currentUser, isAslab, reportError]);

  const laboratories = useMemo(
    () =>
      currentUser && snapshot.userId === currentUser.uid
        ? snapshot.items
        : [],
    [currentUser, snapshot]
  );

  const loading =
    currentUser != null &&
    (snapshot.userId !== currentUser.uid ||
      !snapshot.loaded);

  const asprakUsers = useMemo(
    () =>
      isAslab &&
      currentUser &&
      asprakSnapshot.userId === currentUser.uid
        ? asprakSnapshot.items
        : [],
    [isAslab, currentUser, asprakSnapshot]
  );

  const asprakLoading =
    isAslab &&
    currentUser != null &&
    (asprakSnapshot.userId !== currentUser.uid ||
      !asprakSnapshot.loaded);

  /**
   * Menjalankan aksi asynchronous layanan laboratorium dan melaporkan error secara terpusat.
   * - Tugas: Menunggu hasil `Promise<ApiResponse<T>>` dan memanggil `reportError` jika `result.ok` bernilai `false`.
   * - Mengurus: Penanganan error hasil operasi database/API laboratorium.
   * - Berkaitan dengan: `reportError` dari `AppContext` dan seluruh fungsi aksi di `useLaboratories`.
   */
  const runAction = useCallback(
    async <T,>(
      action: Promise<ApiResponse<T>>
    ): Promise<ApiResponse<T>> => {
      const result = await action;

      if (!result.ok) {
        reportError('firestore', result.message);
      }

      return result;
    },
    [reportError]
  );

  /**
   * Membuat data laboratorium baru di Firestore.
   * - Tugas: Meneruskan input pembuatan laboratorium bersama `currentUser` ke `createLaboratoryService`.
   * - Mengurus: Pembuatan dokumen laboratorium baru melalui API layanan laboratorium.
   * - Berkaitan dengan: `laboratoryService` (`createLaboratory`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const createLaboratory = useCallback(
    (input: CreateLaboratoryInput) =>
      runAction(createLaboratoryService(input, currentUser)),
    [currentUser, runAction]
  );

  /**
   * Memperbarui data laboratorium yang sudah ada.
   * - Tugas: Mengirim perubahan parsial (`patch`) laboratorium berdasarkan `laboratoryId` ke `updateLaboratoryService`.
   * - Mengurus: Pembaruan dokumen laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`updateLaboratory`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const updateLaboratory = useCallback(
    (
      laboratoryId: string,
      patch: Partial<CreateLaboratoryInput>
    ) =>
      runAction(
        updateLaboratoryService(
          laboratoryId,
          patch,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Menghapus data laboratorium dari Firestore.
   * - Tugas: Memanggil `deleteLaboratoryService` untuk menghapus laboratorium sesuai `laboratoryId`.
   * - Mengurus: Penghapusan dokumen laboratorium melalui layanan Firestore.
   * - Berkaitan dengan: `laboratoryService` (`deleteLaboratory`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const deleteLaboratory = useCallback(
    (laboratoryId: string) =>
      runAction(
        deleteLaboratoryService(laboratoryId, currentUser)
      ),
    [currentUser, runAction]
  );

  /**
   * Menugaskan seorang praktikan ke dalam laboratorium tertentu.
   * - Tugas: Memanggil `assignStudentToLaboratoryService` untuk mengaitkan `studentUid` dengan `laboratoryId`.
   * - Mengurus: Relasi keanggotaan praktikan pada data laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`assignStudentToLaboratory`), `runAction`, `LaboratoryManagementModal`, dan `BulkInsertModal`.
   */
  const assignStudentToLaboratory = useCallback(
    (laboratoryId: string, studentUid: string) =>
      runAction(
        assignStudentToLaboratoryService(
          laboratoryId,
          studentUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Menghapus penugasan seorang praktikan dari laboratorium tertentu.
   * - Tugas: Memanggil `removeStudentFromLaboratoryService` untuk melepas `studentUid` dari `laboratoryId`.
   * - Mengurus: Penghapusan relasi praktikan pada data laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`removeStudentFromLaboratory`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const removeStudentFromLaboratory = useCallback(
    (laboratoryId: string, studentUid: string) =>
      runAction(
        removeStudentFromLaboratoryService(
          laboratoryId,
          studentUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Memindahkan seorang praktikan dari satu laboratorium ke laboratorium tujuan.
   * - Tugas: Memanggil `moveStudentBetweenLaboratoriesService` dengan ID lab asal, lab tujuan, dan `studentUid`.
   * - Mengurus: Pemindahan relasi keanggotaan praktikan antar laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`moveStudentBetweenLaboratories`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const moveStudentBetweenLaboratories = useCallback(
    (
      sourceLaboratoryId: string,
      destinationLaboratoryId: string,
      studentUid: string
    ) =>
      runAction(
        moveStudentBetweenLaboratoriesService(
          sourceLaboratoryId,
          destinationLaboratoryId,
          studentUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Menugaskan seorang asisten (Asprak) ke laboratorium tertentu.
   * - Tugas: Memanggil `assignAssistantToLaboratoryService` untuk menambahkan `assistantUid` ke `laboratoryId`.
   * - Mengurus: Relasi penugasan asisten pada data laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`assignAssistantToLaboratory`), `runAction`, `LaboratoryManagementModal`, dan `BulkInsertModal`.
   */
  const assignAssistantToLaboratory = useCallback(
    (laboratoryId: string, assistantUid: string) =>
      runAction(
        assignAssistantToLaboratoryService(
          laboratoryId,
          assistantUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Menghapus penugasan seorang asisten dari laboratorium tertentu.
   * - Tugas: Memanggil `removeAssistantFromLaboratoryService` untuk melepas `assistantUid` dari `laboratoryId`.
   * - Mengurus: Penghapusan relasi asisten pada data laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`removeAssistantFromLaboratory`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const removeAssistantFromLaboratory = useCallback(
    (laboratoryId: string, assistantUid: string) =>
      runAction(
        removeAssistantFromLaboratoryService(
          laboratoryId,
          assistantUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  /**
   * Memindahkan penugasan seorang asisten dari satu laboratorium ke laboratorium lain.
   * - Tugas: Memanggil `moveAssistantBetweenLaboratoriesService` dengan ID lab asal, lab tujuan, dan `assistantUid`.
   * - Mengurus: Pemindahan relasi asisten antar laboratorium di Firestore.
   * - Berkaitan dengan: `laboratoryService` (`moveAssistantBetweenLaboratories`), `runAction`, dan `LaboratoryManagementModal`.
   */
  const moveAssistantBetweenLaboratories = useCallback(
    (
      sourceLaboratoryId: string,
      destinationLaboratoryId: string,
      assistantUid: string
    ) =>
      runAction(
        moveAssistantBetweenLaboratoriesService(
          sourceLaboratoryId,
          destinationLaboratoryId,
          assistantUid,
          currentUser
        )
      ),
    [currentUser, runAction]
  );

  return useMemo(
    () => ({
      laboratories,
      loading,
      createLaboratory,
      updateLaboratory,
      deleteLaboratory,
      assignStudentToLaboratory,
      removeStudentFromLaboratory,
      moveStudentBetweenLaboratories,
      assignAssistantToLaboratory,
      removeAssistantFromLaboratory,
      moveAssistantBetweenLaboratories,
      asprakUsers,
      asprakLoading,
    }),
    [
      laboratories,
      loading,
      createLaboratory,
      updateLaboratory,
      deleteLaboratory,
      assignStudentToLaboratory,
      removeStudentFromLaboratory,
      moveStudentBetweenLaboratories,
      assignAssistantToLaboratory,
      removeAssistantFromLaboratory,
      moveAssistantBetweenLaboratories,
      asprakUsers,
      asprakLoading,
    ]
  );
};

