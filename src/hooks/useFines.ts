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

export const useFines = (explicitUser?: UserProfile | null): UseFinesResult => {
  const { currentUser: appUser, isAslab } = useApp();
  const activeUser = explicitUser !== undefined ? explicitUser : appUser;

  const [invoices, setInvoices] = useState<FineInvoice[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [invoicesLoaded, setInvoicesLoaded] = useState<boolean>(false);
  const [transactionsLoaded, setTransactionsLoaded] = useState<boolean>(false);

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
      setInvoicesLoaded(true);
    };

    const handleTxError = () => {
      setTransactionsLoaded(true);
    };

    if (userRole === 'student') {
      const unsubInvoices = subscribeFineInvoicesForStudent(
        userUid,
        (items) => {
          setInvoices(items);
          setInvoicesLoaded(true);
        },
        handleInvoiceError
      );
      const unsubTransactions = subscribePaymentTransactionsForStudent(
        userUid,
        (items) => {
          setTransactions(items);
          setTransactionsLoaded(true);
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
          setInvoices(items);
          setInvoicesLoaded(true);
        },
        handleInvoiceError
      );
      const unsubTransactions = subscribeAllPaymentTransactions(
        (items) => {
          setTransactions(items);
          setTransactionsLoaded(true);
        },
        handleTxError
      );

      return () => {
        unsubInvoices();
        unsubTransactions();
      };
    }

    // Asprak: dapat membaca fineInvoices untuk pemantauan sesi, tetapi tidak membaca paymentTransactions
    const unsubInvoices = subscribeAllFineInvoices(
      (items) => {
        setInvoices(items);
        setInvoicesLoaded(true);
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

  return {
    invoices: hasActiveUser ? invoices : [],
    transactions: canReadTransactions ? transactions : [],
    loading:
      hasActiveUser &&
      (!invoicesLoaded || (canReadTransactions && !transactionsLoaded)),
    createCheckoutTransaction,
    syncTransactionStatus,
  };
};
