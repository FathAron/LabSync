import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, theme } from '../../../styles/theme';
import type { StudentInfo } from '../types';
import { formatDisplayClass } from '../../../utils/classUtils';

/**
 * Mengambil maksimal dua huruf inisial dari nama lengkap praktikan.
 *
 * - **Tugas**: Mengambil huruf pertama dari kata pertama dan kata terakhir nama, lalu mengubahnya menjadi huruf kapital.
 * - **Mengurus**: Pengolahan string nama untuk teks avatar; mengembalikan `'?'` jika nama kosong.
 * - **Berkaitan dengan**: Komponen `StudentProfileCard`.
 */
const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (first + last).toUpperCase();
};

/**
 * Kartu ringkas yang menampilkan avatar inisial, nama, NIM, dan kelas praktikan.
 *
 * - **Tugas**: Merender profil singkat praktikan di bagian header atau ringkasan layar mahasiswa.
 * - **Mengurus**: Data `student` (`StudentInfo`) ke dalam tampilan kartu profil.
 * - **Berkaitan dengan**: Helper `getInitials`, `formatDisplayClass` dari `classUtils`, dan tipe `StudentInfo`.
 */
export const StudentProfileCard = ({ student }: { student: StudentInfo }) => (
  <View style={styles.card}>
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{getInitials(student.name)}</Text>
    </View>
    <View style={styles.textWrap}>
      <Text style={styles.name}>{student.name}</Text>
      <Text style={styles.meta}>
        NIM {student.nim}
        {student.className ? `  •  ${formatDisplayClass(student.className)}` : ''}
      </Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    ...theme.shadows.card,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  textWrap: {
    flex: 1,
    marginLeft: spacing.md,
  },
  name: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
    lineHeight: 20,
  },
  meta: {
    marginTop: 2,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
  },
});

export default StudentProfileCard;
