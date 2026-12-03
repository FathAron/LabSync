import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../styles/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  message?: string;
  action?: React.ReactNode;
}

/**
 * Komponen tampilan keadaan kosong (empty state) saat daftar atau data belum tersedia.
 * - **Tugas**: Merender ikon dalam wadah, teks judul, pesan penjelasan opsional, dan tombol/elemen aksi opsional secara terpusat.
 * - **Mengurus**: Tata letak dan tampilan UI informasi kekosongan data (`icon`, `title`, `message`, `action`).
 * - **Berkaitan dengan**: Token tema pada `../styles/theme` (`colors`, `radius`, `spacing`), `@expo/vector-icons` (`Ionicons`), serta daftar riwayat, jadwal, dan data lainnya.
 */
const EmptyState = ({
  icon = 'file-tray-outline',
  title,
  message,
  action,
}: EmptyStateProps) => {
  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        <Ionicons
          name={icon}
          size={24}
          color={colors.primary}
        />
      </View>

      <Text style={styles.title}>{title}</Text>

      {message ? (
        <Text style={styles.message}>{message}</Text>
      ) : null}

      {action ? (
        <View style={styles.action}>{action}</View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  iconContainer: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    textAlign: 'center',
  },
  message: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 320,
    marginTop: spacing.xs,
  },
  action: {
    marginTop: spacing.md,
  },
});

export default EmptyState;
