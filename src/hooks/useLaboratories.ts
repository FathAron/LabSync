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

  const createLaboratory = useCallback(
    (input: CreateLaboratoryInput) =>
      runAction(createLaboratoryService(input, currentUser)),
    [currentUser, runAction]
  );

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

  const deleteLaboratory = useCallback(
    (laboratoryId: string) =>
      runAction(
        deleteLaboratoryService(laboratoryId, currentUser)
      ),
    [currentUser, runAction]
  );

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

