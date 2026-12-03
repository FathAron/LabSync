import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, theme } from '../styles/theme';
import { getJakartaTodayString, parseJakartaDate } from '../utils/dateUtils';

interface WeeklyCalendarStripProps {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (date: string) => void;
  sessionDates?: string[]; // Array of YYYY-MM-DD that have practicum sessions
  onReset?: () => void;
}

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/**
 * Tugas: Menambahkan angka nol di depan bilangan agar selalu terdiri dari minimal dua digit.
 * Mengurus: Pemformatan angka tanggal atau bulan menjadi string dua digit.
 * Berkaitan dengan: `formatUtcDateYmd` dan `WeeklyCalendarStrip`.
 */
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Tugas: Mengonversi string tanggal `YYYY-MM-DD` menjadi objek `Date` UTC dengan fallback ke tanggal hari ini di zona waktu Jakarta.
 * Mengurus: Parsing komponen tahun, bulan, dan hari melalui `parseJakartaDate` dan `getJakartaTodayString`.
 * Berkaitan dengan: `dateUtils` serta kalkulasi rentang minggu pada `WeeklyCalendarStrip`.
 */
const buildUtcDateFromYmd = (ymd: string): Date => {
  const parts = parseJakartaDate(ymd);
  if (parts) {
    return new Date(Date.UTC(parts.year, parts.monthIndex, parts.day));
  }
  const todayParts = parseJakartaDate(getJakartaTodayString());
  if (todayParts) {
    return new Date(Date.UTC(todayParts.year, todayParts.monthIndex, todayParts.day));
  }
  return new Date();
};

/**
 * Tugas: Memformat objek `Date` UTC menjadi string tanggal berformat `YYYY-MM-DD`.
 * Mengurus: Ekstraksi tahun, bulan, dan tanggal UTC dengan bantuan `pad`.
 * Berkaitan dengan: `handlePrevWeek` dan `handleNextWeek` pada `WeeklyCalendarStrip`.
 */
const formatUtcDateYmd = (d: Date): string =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/**
 * Tugas: Menampilkan strip kalender mingguan (Senin–Minggu) lengkap dengan navigasi antar minggu, penanda hari ini, dan titik indikator sesi.
 * Mengurus: Kalkulasi memoized `weekDays` dan `weekRangeLabel` berbasis `selectedDate`, serta interaksi pemilihan tanggal.
 * Berkaitan dengan: `dateUtils` (`getJakartaTodayString`, `parseJakartaDate`) dan screen jadwal/beranda yang memakai filter tanggal.
 */
const WeeklyCalendarStrip: React.FC<WeeklyCalendarStripProps> = ({
  selectedDate,
  onSelectDate,
  sessionDates = [],
  onReset,
}) => {
  // Hitung rentang 7 hari (Senin sampai Minggu) berbasis kalender Asia/Jakarta
  const { weekDays, weekRangeLabel } = useMemo(() => {
    const validBase = buildUtcDateFromYmd(selectedDate);

    // Tentukan hari dalam minggu (0 = Min, 1 = Sen, dst)
    const dayOfWeek = validBase.getUTCDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(validBase.getTime());
    monday.setUTCDate(validBase.getUTCDate() + mondayOffset);

    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getTime());
      d.setUTCDate(monday.getUTCDate() + i);

      const year = d.getUTCFullYear();
      const month = d.getUTCMonth();
      const dateNum = d.getUTCDate();
      const iso = `${year}-${pad(month + 1)}-${pad(dateNum)}`;
      const dayName = DAY_NAMES[d.getUTCDay()];

      days.push({
        iso,
        dayName,
        dateNum,
        month,
        year,
      });
    }

    const first = days[0];
    const last = days[6];
    const rangeText = `${first.dateNum} ${MONTH_NAMES[first.month]} – ${last.dateNum} ${
      MONTH_NAMES[last.month]
    } ${last.year}`;

    return { weekDays: days, weekRangeLabel: rangeText };
  }, [selectedDate]);

  /**
   * Tugas: Menggeser tanggal terpilih mundur 7 hari ke minggu sebelumnya.
   * Mengurus: Manipulasi tanggal via `buildUtcDateFromYmd` dan pemanggilan `onSelectDate`.
   * Berkaitan dengan: Tombol navigasi minggu sebelumnya pada `WeeklyCalendarStrip`.
   */
  const handlePrevWeek = () => {
    const d = buildUtcDateFromYmd(selectedDate);
    d.setUTCDate(d.getUTCDate() - 7);
    onSelectDate(formatUtcDateYmd(d));
  };

  /**
   * Tugas: Menggeser tanggal terpilih maju 7 hari ke minggu berikutnya.
   * Mengurus: Manipulasi tanggal via `buildUtcDateFromYmd` dan pemanggilan `onSelectDate`.
   * Berkaitan dengan: Tombol navigasi minggu berikutnya pada `WeeklyCalendarStrip`.
   */
  const handleNextWeek = () => {
    const d = buildUtcDateFromYmd(selectedDate);
    d.setUTCDate(d.getUTCDate() + 7);
    onSelectDate(formatUtcDateYmd(d));
  };

  const todayIso = useMemo(() => getJakartaTodayString(), []);

  return (
    <View style={styles.container}>
      {/* Week Navigator Bar */}
      <View style={styles.navBar}>
        <View style={styles.navControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Minggu sebelumnya"
            onPress={handlePrevWeek}
            style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={16} color={colors.primary} />
          </Pressable>

          <View style={styles.rangeBadge}>
            <Text style={styles.rangeText}>{weekRangeLabel}</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Minggu berikutnya"
            onPress={handleNextWeek}
            style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
            hitSlop={8}
          >
            <Ionicons name="chevron-forward" size={16} color={colors.primary} />
          </Pressable>
        </View>

        {onReset ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kembali ke hari ini"
            onPress={onReset}
            style={({ pressed }) => [
              styles.resetBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.resetText}>Hari Ini</Text>
          </Pressable>
        ) : null}
      </View>

      {/* 7 Days Row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.daysRow}
      >
        {weekDays.map((day) => {
          const isSelected = selectedDate === day.iso;
          const isToday = todayIso === day.iso;
          const hasSession = sessionDates.includes(day.iso);

          return (
            <Pressable
              key={day.iso}
              accessibilityRole="button"
              accessibilityLabel={`${day.dayName}, ${day.dateNum}`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelectDate(day.iso)}
              style={({ pressed }) => [
                styles.dayPill,
                isSelected && styles.dayPillSelected,
                isToday && !isSelected && styles.dayPillToday,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.dayName,
                  isSelected && styles.dayNameSelected,
                  isToday && !isSelected && styles.dayNameToday,
                ]}
              >
                {day.dayName}
              </Text>
              <Text
                style={[
                  styles.dateNum,
                  isSelected && styles.dateNumSelected,
                  isToday && !isSelected && styles.dateNumToday,
                ]}
              >
                {day.dateNum}
              </Text>

              {/* Indicator dot */}
              <View
                style={[
                  styles.dotPlaceholder,
                  hasSession && (isSelected ? styles.dotSelected : styles.dotActive),
                ]}
              />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...theme.shadows.card,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm + 2,
  },
  navControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  arrowBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeBadge: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  rangeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  resetBtn: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  resetText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.tealDark,
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    paddingVertical: 2,
  },
  dayPill: {
    flex: 1,
    minWidth: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  dayPillToday: {
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
  },
  dayPillSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accentDark,
    transform: [{ scale: 1.03 }],
    ...theme.shadows.card,
  },
  dayName: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 2,
  },
  dayNameSelected: {
    color: '#DBEAFE',
    fontWeight: '700',
  },
  dayNameToday: {
    color: colors.tealDark,
    fontWeight: '700',
  },
  dateNum: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  dateNumSelected: {
    color: '#FFFFFF',
  },
  dateNumToday: {
    color: colors.tealDark,
  },
  dotPlaceholder: {
    width: 5,
    height: 5,
    borderRadius: radius.pill,
    marginTop: 4,
    backgroundColor: 'transparent',
  },
  dotActive: {
    backgroundColor: colors.teal,
  },
  dotSelected: {
    backgroundColor: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
});

export default WeeklyCalendarStrip;
