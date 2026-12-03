import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { colors, radius, spacing } from '../../styles/theme';
import type {
  ApiResponse,
  CreateCheckoutTransactionResult,
  FineInvoice,
  PaymentTransaction,
} from '../../types/models';

export interface MidtransCheckoutModalProps {
  visible: boolean;
  invoice: FineInvoice | null;
  onClose: () => void;
  createCheckoutTransaction: (
    invoiceId: string
  ) => Promise<ApiResponse<CreateCheckoutTransactionResult>>;
  syncTransactionStatus: (
    orderId: string
  ) => Promise<ApiResponse<PaymentTransaction>>;
  onPaymentResult?: (transaction: PaymentTransaction) => void;
}

/**
 * Memformat nominal uang ke format mata uang Rupiah Indonesia.
 * - **Mengurus**: Pembulatan dan pemformatan angka `amount` menjadi string `Rp ...`.
 * - **Berkaitan dengan**: Tampilan nominal tagihan denda pada komponen `MidtransCheckoutModal`.
 */
const formatRupiah = (amount: number): string =>
  `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;

/**
 * Modal checkout pembayaran denda praktikum menggunakan Midtrans Sandbox (WebView di native atau tautan eksternal di web).
 * - **Mengurus**: Pembuatan sesi transaksi checkout, state loading/error, sinkronisasi status pembayaran, dan tampilan UI modal.
 * - **Berkaitan dengan**: Hook pembayaran (`useFines` / `useFinesPlaceholder`), `FineInvoice`, dan `PaymentTransaction`.
 */
export const MidtransCheckoutModal: React.FC<MidtransCheckoutModalProps> = ({
  visible,
  invoice,
  onClose,
  createCheckoutTransaction,
  syncTransactionStatus,
  onPaymentResult,
}) => {
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [webLoading, setWebLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [checkoutData, setCheckoutData] =
    useState<CreateCheckoutTransactionResult | null>(null);

  /**
   * Memulai atau mengulang pembuatan transaksi checkout Midtrans Sandbox untuk tagihan aktif.
   * - **Mengurus**: Pemanggilan `createCheckoutTransaction` serta pembaruan state `creating`, `errorMessage`, dan `checkoutData`.
   * - **Berkaitan dengan**: Prop `createCheckoutTransaction` dan tombol "Coba Lagi" saat terjadi galat.
   */
  const startCheckout = useCallback(async () => {
    if (!invoice) return;
    setCreating(true);
    setErrorMessage(null);
    setCheckoutData(null);
    setWebLoading(true);

    const res = await createCheckoutTransaction(invoice.id);
    setCreating(false);

    if (!res.ok || !res.data) {
      setErrorMessage(res.message || 'Gagal memulai transaksi Midtrans Sandbox.');
      return;
    }

    setCheckoutData(res.data);
  }, [createCheckoutTransaction, invoice]);

  useEffect(() => {
    if (!visible || !invoice) {
      return undefined;
    }

    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setCreating(true);
      setErrorMessage(null);
      setCheckoutData(null);
      setWebLoading(true);

      const res = await createCheckoutTransaction(invoice.id);
      if (cancelled) return;
      setCreating(false);

      if (!res.ok || !res.data) {
        setErrorMessage(
          res.message || 'Gagal memulai transaksi Midtrans Sandbox.'
        );
        return;
      }

      setCheckoutData(res.data);
    });

    return () => {
      cancelled = true;
    };
  }, [visible, invoice, createCheckoutTransaction]);

  /**
   * Menyinkronkan status transaksi pembayaran terbaru dari backend dan menutup modal jika pembayaran sudah final.
   * - **Mengurus**: Pemanggilan `syncTransactionStatus`, guard `syncingRef`, state `syncing`, dan callback `onPaymentResult`.
   * - **Berkaitan dengan**: `handleNavigationChange` dan tombol "Periksa Status Pembayaran" di footer modal.
   */
  const handleSyncStatus = useCallback(async () => {
    if (syncingRef.current) return;
    const targetOrderId = checkoutData?.orderId || invoice?.latestOrderId;
    if (!targetOrderId) {
      onClose();
      return;
    }

    syncingRef.current = true;
    setSyncing(true);
    setErrorMessage(null);
    try {
      const res = await syncTransactionStatus(targetOrderId);
      if (!res.ok || !res.data) {
        setErrorMessage(
          res.message || 'Gagal menyinkronkan status transaksi dari backend.'
        );
        return;
      }

      onPaymentResult?.(res.data);
      if (res.data.status === 'success' || res.data.status === 'failed') {
        onClose();
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [
    checkoutData?.orderId,
    invoice?.latestOrderId,
    onClose,
    onPaymentResult,
    syncTransactionStatus,
  ]);

  /**
   * Memantau perubahan URL pada `WebView` Midtrans Snap untuk memicu sinkronisasi otomatis saat transaksi selesai.
   * - **Mengurus**: Deteksi parameter URL penyelesaian Midtrans (`settlement`, `capture`, `status_code=200`, `/finish`).
   * - **Berkaitan dengan**: Komponen `WebView` dan `handleSyncStatus`.
   */
  const handleNavigationChange = useCallback(
    (navState: WebViewNavigation) => {
      const url = (navState.url || '').toLowerCase();
      if (
        url.includes('transaction_status=settlement') ||
        url.includes('transaction_status=capture') ||
        url.includes('status_code=200') ||
        url.includes('/finish')
      ) {
        void handleSyncStatus();
      }
    },
    [handleSyncStatus]
  );

  /**
   * Membuka URL halaman pembayaran Midtrans Snap di browser eksternal khusus untuk platform web.
   * - **Mengurus**: Pemanggilan `Linking.openURL` dengan `checkoutData.redirectUrl` dan penanganan error pembukaan tautan.
   * - **Berkaitan dengan**: Tombol "Buka Halaman Midtrans Sandbox" pada mode `Platform.OS === 'web'`.
   */
  const handleOpenExternal = useCallback(async () => {
    if (!checkoutData?.redirectUrl) return;
    try {
      await Linking.openURL(checkoutData.redirectUrl);
    } catch {
      setErrorMessage('Tidak dapat membuka halaman pembayaran Midtrans.');
    }
  }, [checkoutData]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.sandboxBadge}>
              <Text style={styles.sandboxBadgeText}>MIDTRANS SANDBOX</Text>
            </View>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Pembayaran Denda
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={styles.closeButton}
            accessibilityLabel="Tutup halaman pembayaran"
          >
            <Ionicons name="close" size={22} color={colors.mochaDark} />
          </Pressable>
        </View>

        {invoice && (
          <View style={styles.invoiceBar}>
            <View style={styles.invoiceInfo}>
              <Text style={styles.invoiceTitle} numberOfLines={1}>
                {invoice.sessionTitle || invoice.courseName || 'Denda Praktikum'}
              </Text>
              <Text style={styles.invoiceSubtitle}>
                Terlambat {invoice.lateMinutes} menit • {invoice.laboratoryName || 'Lab'}
              </Text>
            </View>
            <Text style={styles.invoiceAmount}>
              {formatRupiah(invoice.amount)}
            </Text>
          </View>
        )}

        <View style={styles.body}>
          {creating ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.statusText}>
                Menyiapkan sesi pembayaran Midtrans Sandbox...
              </Text>
            </View>
          ) : errorMessage ? (
            <View style={styles.centerBox}>
              <Ionicons
                name="alert-circle-outline"
                size={44}
                color={colors.danger}
              />
              <Text style={styles.errorTitle}>Transaksi Tidak Dapat Dimuat</Text>
              <Text style={styles.errorText}>{errorMessage}</Text>
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => void startCheckout()}
                  style={[styles.button, styles.primaryButton]}
                >
                  <Text style={styles.primaryButtonText}>Coba Lagi</Text>
                </Pressable>
                <Pressable
                  onPress={onClose}
                  style={[styles.button, styles.secondaryButton]}
                >
                  <Text style={styles.secondaryButtonText}>Tutup</Text>
                </Pressable>
              </View>
            </View>
          ) : checkoutData?.redirectUrl ? (
            Platform.OS === 'web' ? (
              <View style={styles.centerBox}>
                <Ionicons
                  name="card-outline"
                  size={44}
                  color={colors.primary}
                />
                <Text style={styles.statusTitle}>Halaman Snap Siap</Text>
                <Text style={styles.statusText}>
                  Order ID: {checkoutData.orderId}
                </Text>
                <Pressable
                  onPress={() => void handleOpenExternal()}
                  style={[styles.button, styles.primaryButton]}
                >
                  <Text style={styles.primaryButtonText}>
                    Buka Halaman Midtrans Sandbox
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.webViewWrapper}>
                {webLoading && (
                  <View style={styles.webLoadingOverlay}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.webLoadingText}>
                      Memuat Midtrans Snap...
                    </Text>
                  </View>
                )}
                <WebView
                  source={{ uri: checkoutData.redirectUrl }}
                  onLoadStart={() => setWebLoading(true)}
                  onLoadEnd={() => setWebLoading(false)}
                  onNavigationStateChange={handleNavigationChange}
                  javaScriptEnabled
                  domStorageEnabled
                  startInLoadingState
                />
              </View>
            )
          ) : null}
        </View>

        <View style={styles.footer}>
          <Pressable
            onPress={() => void handleSyncStatus()}
            disabled={syncing || creating}
            style={[
              styles.button,
              styles.syncButton,
              (syncing || creating) && styles.disabledButton,
            ]}
          >
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.primaryButtonText}>
                  Periksa Status Pembayaran
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerLeft: {
    flex: 1,
    gap: 2,
  },
  sandboxBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warningSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  sandboxBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warning,
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.mochaDark,
  },
  closeButton: {
    padding: spacing.xs,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  invoiceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  invoiceInfo: {
    flex: 1,
  },
  invoiceTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.mochaDark,
  },
  invoiceSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  invoiceAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primaryText,
  },
  body: {
    flex: 1,
  },
  webViewWrapper: {
    flex: 1,
    position: 'relative',
  },
  webLoadingOverlay: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  webLoadingText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
    textAlign: 'center',
  },
  statusText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.danger,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  primaryButton: {
    backgroundColor: colors.accent,
  },
  syncButton: {
    backgroundColor: colors.accent,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  disabledButton: {
    opacity: 0.6,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.mochaDark,
  },
});
