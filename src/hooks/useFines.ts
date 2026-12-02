import { useCallback, useEffect, useState } from 'react';

import { useApp } from '../context/AppContext';
import {
  subscribeAllFineInvoices,
  subscribeFineInvoicesForStudent,
} from '../services/fineService';
import {
  createCheckoutTransaction as createCheckoutTxService,
  subscribeAllPaymentTransactions,
  subscribePaymentTransactionsForStudent,
  syncTransactionStatus as syncTxStatusService,
} from '../services/paymentService';
import type {
  ApiResponse,
  CreateCheckoutTransactionResult,
  FineInvoice,
  PaymentTransaction,
  UseFinesResult,
  UserProfile,
} from '../types/models';

interface InvoicesSnapshot {
  userId: string;
  items: FineInvoice[];
  loaded: boolean;
}

interface TransactionsSnapshot {
  userId: string;
  items: PaymentTransaction[];
  loaded: boolean;
}

export const useFines = (explicitUser?: UserProfile | null): UseFinesResult => {
  const { currentUser: appUser, isAslab } = useApp();
  const activeUser = explicitUser !== undefined ? explicitUser : appUser;

  const [invoiceSnapshot, setInvoiceSnapshot] = useState<InvoicesSnapshot>({
    userId: '',
    items: [],
    loaded: false,
  });
  const [txSnapshot, setTxSnapshot] = useState<TransactionsSnapshot>({
    userId: '',
    items: [],
    loaded: false,
  });

  const userUid = activeUser?.uid ?? '';
  const userRole = activeUser?.role ?? null;
  const userIsAslab =
    explicitUser !== undefined
      ? userRole === 'assistant' &&
        String(activeUser?.assistantRole || '').trim().toLowerCase() === 'aslab'
      : isAslab;

  useEffect(() => {
    if (!userUid || !userRole) {
      return undefined;
    }

    const handleInvoiceError = () => {
      setInvoiceSnapshot((prev) => ({
        userId: userUid,
        items: prev.userId === userUid ? prev.items : [],
        loaded: true,
      }));
    };

    const handleTxError = () => {
      setTxSnapshot((prev) => ({
        userId: userUid,
        items: prev.userId === userUid ? prev.items : [],
        loaded: true,
      }));
    };

    if (userRole === 'student') {
      const unsubInvoices = subscribeFineInvoicesForStudent(
        userUid,
        (items) => {
          setInvoiceSnapshot({ userId: userUid, items, loaded: true });
        },
        handleInvoiceError
      );
      const unsubTransactions = subscribePaymentTransactionsForStudent(
        userUid,
        (items) => {
          setTxSnapshot({ userId: userUid, items, loaded: true });
        },
        handleTxError
      );

      return () => {
        unsubInvoices();
        unsubTransactions();
      };
    }

    if (userIsAslab) {
      const unsubInvoices = subscribeAllFineInvoices(
        (items) => {
          setInvoiceSnapshot({ userId: userUid, items, loaded: true });
        },
        handleInvoiceError
      );
      const unsubTransactions = subscribeAllPaymentTransactions(
        (items) => {
          setTxSnapshot({ userId: userUid, items, loaded: true });
        },
        handleTxError
      );

      return () => {
        unsubInvoices();
        unsubTransactions();
      };
    }

    const unsubInvoices = subscribeAllFineInvoices(
      (items) => {
        setInvoiceSnapshot({ userId: userUid, items, loaded: true });
      },
      handleInvoiceError
    );

    return () => {
      unsubInvoices();
    };
  }, [userUid, userRole, userIsAslab]);

  const createCheckoutTransaction = useCallback(
    async (
      invoiceId: string
    ): Promise<ApiResponse<CreateCheckoutTransactionResult>> => {
      return createCheckoutTxService(invoiceId);
    },
    []
  );

  const syncTransactionStatus = useCallback(
    async (orderId: string): Promise<ApiResponse<PaymentTransaction>> => {
      return syncTxStatusService(orderId);
    },
    []
  );

  const hasActiveUser = Boolean(userUid && userRole);
  const canReadTransactions = hasActiveUser && (userRole === 'student' || userIsAslab);

  const invoices =
    hasActiveUser && invoiceSnapshot.userId === userUid ? invoiceSnapshot.items : [];
  const transactions =
    canReadTransactions && txSnapshot.userId === userUid ? txSnapshot.items : [];
  const invoicesLoaded =
    hasActiveUser && invoiceSnapshot.userId === userUid && invoiceSnapshot.loaded;
  const transactionsLoaded =
    canReadTransactions && txSnapshot.userId === userUid && txSnapshot.loaded;

  return {
    invoices,
    transactions,
    loading:
      hasActiveUser &&
      (!invoicesLoaded || (canReadTransactions && !transactionsLoaded)),
    createCheckoutTransaction,
    syncTransactionStatus,
  };
};
