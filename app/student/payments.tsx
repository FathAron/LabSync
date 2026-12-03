import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useApp } from '../../src/context/AppContext';
import { MidtransCheckoutModal } from '../../src/features/payment';
import PaymentHistoryList, {
  type PaymentFilterTab,
} from '../../src/features/student/components/PaymentHistoryList';
import StudentEmptyState from '../../src/features/student/components/StudentEmptyState';
import { useFines } from '../../src/hooks/useFines';
import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  spacing,
  theme,
} from '../../src/styles/theme';
import type { FineInvoice } from '../../src/types/models';

/**
 * Memformat nominal angka menjadi string mata uang Rupiah (IDR).
 * - Tugas: Membulatkan nominal non-negatif dan memformatnya dengan pemisah ribuan lokal Indonesia.
 * - Mengurus: Format tampilan angka nominal tagihan dan total pembayaran pada UI.
 * - Berkaitan dengan: Komponen PaymentsScreen untuk kartu ringkasan tagihan lunas dan belum lunas.
 */
const formatIDR = (amount: number): string =>
  `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;

/**
 * Layar pembayaran denda praktikum dan riwayat transaksi Midtrans untuk praktikan.
 * - Tugas: Menampilkan ringkasan tagihan aktif/lunas, filter tab, daftar tagihan/transaksi, dan modal checkout.
 * - Mengurus: State activeFilter, checkoutInvoice, syncingOrderId, serta kalkulasi summary tagihan.
 * - Berkaitan dengan: useApp, useFines, PaymentHistoryList, MidtransCheckoutModal, dan StudentEmptyState.
 */
const PaymentsScreen = () => {
  const { currentStudent, showToast } = useApp();

  const {
    invoices,
    transactions,
    loading,
    createCheckoutTransaction,
    syncTransactionStatus,
  } = useFines(currentStudent);

  const [activeFilter, setActiveFilter] = useState<PaymentFilterTab>('all');
  const [checkoutInvoice, setCheckoutInvoice] = useState<FineInvoice | null>(null);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);

  const summary = useMemo(() => {
    const unpaidInvoices = invoices.filter(
      (inv) =>
        inv.status === 'UNPAID' ||
        inv.status === 'PENDING' ||
        inv.status === 'FAILED'
    );
    const paidInvoices = invoices.filter((inv) => inv.status === 'PAID');

    const totalUnpaidAmount = unpaidInvoices.reduce(
      (sum, inv) => sum + inv.amount,
      0
    );
    const totalPaidAmount = paidInvoices.reduce(
      (sum, inv) => sum + inv.amount,
      0
    );

    return {
      unpaidCount: unpaidInvoices.length,
      totalUnpaidAmount,
      totalPaidAmount,
    };
  }, [invoices]);

  /**
   * Membuka modal checkout Midtrans untuk membayar tagihan denda yang dipilih.
   * - Tugas: Menetapkan invoice target ke state checkoutInvoice agar modal pembayaran tampil.
   * - Mengurus: State checkoutInvoice pada layar pembayaran.
   * - Berkaitan dengan: PaymentHistoryList dan MidtransCheckoutModal.
   */
  const handlePayInvoice = (invoice: FineInvoice) => {
    setCheckoutInvoice(invoice);
  };

  /**
   * Menyinkronkan status transaksi pembayaran Midtrans terbaru dari server.
   * - Tugas: Memanggil syncTransactionStatus untuk orderId tertentu dan menampilkan hasilnya via toast.
   * - Mengurus: State syncingOrderId dan notifikasi toast status sinkronisasi.
   * - Berkaitan dengan: useFines (syncTransactionStatus), useApp (showToast), dan PaymentHistoryList.
   */
  const handleSyncTransaction = async (orderId: string) => {
    if (syncingOrderId) return;
    setSyncingOrderId(orderId);
    try {
      const res = await syncTransactionStatus(orderId);
      if (res.ok && res.data) {
        showToast(res.message, 'info');
      } else {
        showToast(res.message, 'error');
      }
    } finally {
      setSyncingOrderId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Memuat tagihan & riwayat pembayaran...</Text>
      </View>
    );
  }

  if (!currentStudent) {
    return (
      <StudentEmptyState
        icon="person-outline"
        title="Identitas Praktikan Belum Tersedia"
        message="Silakan masuk menggunakan akun praktikan untuk melihat tagihan dan riwayat pembayaran."
      />
    );
  }

  const hasVisibleContent =
    (activeFilter === 'all' && (invoices.length > 0 || transactions.length > 0)) ||
    (activeFilter === 'invoices' && invoices.length > 0) ||
    (activeFilter === 'transactions' && transactions.length > 0);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* SUMMARY CARDS */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, styles.statCardWarning]}>
            <Text style={styles.statLabel}>Tagihan Belum Lunas</Text>
            <Text style={[styles.statAmount, { color: colors.dangerDark }]}>
              {formatIDR(summary.totalUnpaidAmount)}
            </Text>
            <Text style={styles.statSub}>{summary.unpaidCount} Tagihan aktif</Text>
          </View>

          <View style={[styles.statCard, styles.statCardSuccess]}>
            <Text style={styles.statLabel}>Total Sudah Lunas</Text>
            <Text style={[styles.statAmount, { color: colors.successDark }]}>
              {formatIDR(summary.totalPaidAmount)}
            </Text>
            <Text style={styles.statSub}>
              {transactions.filter((tx) => tx.status === 'success').length} Transaksi lunas
            </Text>
          </View>
        </View>

        {/* FILTER TABS */}
        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: 'Semua' },
              { key: 'invoices', label: `Tagihan (${invoices.length})` },
              { key: 'transactions', label: `Transaksi (${transactions.length})` },
            ] as const
          ).map((tab) => {
            const active = activeFilter === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                onPress={() => setActiveFilter(tab.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {hasVisibleContent ? (
          <PaymentHistoryList
            activeFilter={activeFilter}
            invoices={invoices}
            transactions={transactions}
            busyInvoiceId={checkoutInvoice?.id ?? null}
            onPayInvoice={handlePayInvoice}
            onSyncTransaction={handleSyncTransaction}
          />
        ) : (
          <StudentEmptyState
            icon="wallet-outline"
            title="Belum Ada Tagihan atau Transaksi"
            message="Tagihan denda keterlambatan dan riwayat pembayaran Midtrans akan muncul di halaman ini."
          />
        )}
      </ScrollView>

      <MidtransCheckoutModal
        visible={checkoutInvoice !== null}
        invoice={checkoutInvoice}
        onClose={() => setCheckoutInvoice(null)}
        createCheckoutTransaction={createCheckoutTransaction}
        syncTransactionStatus={syncTransactionStatus}
        onPaymentResult={(transaction) => {
          if (transaction.status === 'success') {
            showToast('Pembayaran denda berhasil terkonfirmasi.', 'success');
          } else if (transaction.status === 'failed') {
            showToast('Pembayaran belum berhasil. Silakan coba kembali.', 'warning');
          } else {
            showToast('Transaksi masih menunggu pembayaran (pending).', 'info');
          }
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: 13,
    color: colors.textMuted,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...theme.shadows.card,
  },
  statCardWarning: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#F5C2C7',
  },
  statCardSuccess: {
    backgroundColor: colors.successSoft,
    borderColor: '#C6DEC8',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  statAmount: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 4,
  },
  statSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  placeholderBanner: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  placeholderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  placeholderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.warningDark,
  },
  placeholderBody: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  placeholderActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  placeholderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
  },
  placeholderBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
});

export default PaymentsScreen;
