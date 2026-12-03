import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../src/styles/theme';
import { useApp } from '../../src/context/AppContext';
import { useStudentModule } from '../../src/features/student/useStudentModule';
import { useLeave } from '../../src/hooks/useLeave';
import { useFines } from '../../src/hooks/useFines';

/**
 * Layout navigasi tab utama untuk modul praktikan (Beranda, Riwayat, Perizinan, Peta Lab, Denda).
 * - Tugas: Mengonfigurasi Expo Router Tabs, ikon, warna aktif/nonaktif, dan badge notifikasi tiap tab.
 * - Mengurus: Tampilan tab bar, safe area insets, serta hitungan badge todo sesi, riwayat, izin pending, dan denda.
 * - Berkaitan dengan: expo-router (Tabs), useApp, useStudentModule, useLeave, useFines, dan seluruh layar /student/*.
 */
const StudentLayout = () => {
  const insets = useSafeAreaInsets();
  const { currentStudent } = useApp();
  const { mySessions, myRecords, isAttended } = useStudentModule();
  const { pendingCount } = useLeave();
  const { invoices } = useFines(currentStudent);

  const unpaidFinesCount = invoices.filter(
    (inv) =>
      inv.status === 'UNPAID' ||
      inv.status === 'PENDING' ||
      inv.status === 'FAILED'
  ).length;

  // Jumlah sesi aktif yang belum dihadiri
  const todo = mySessions.filter(
    (session) => session.status === 'ACTIVE' && !isAttended(session.id)
  ).length;

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
            marginTop: -2,
          },
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 58 + insets.bottom,
            paddingBottom: insets.bottom > 0 ? insets.bottom - 4 : 8,
            paddingTop: 8,
            elevation: 4,
            shadowColor: '#2C2718',
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.04,
            shadowRadius: 8,
          },
          sceneStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        {/* TAB 1: SESI PRAKTIKUM */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Beranda',
            tabBarBadge: todo > 0 ? todo : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.accent,
              color: '#FFFFFF',
              fontSize: 10,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={focused ? 'home' : 'home-outline'}
                size={21}
                color={focused ? colors.accent : colors.textMuted}
              />
            ),
          }}
        />

        {/* TAB 2: RIWAYAT PRESENSI */}
        <Tabs.Screen
          name="history"
          options={{
            title: 'Riwayat',
            tabBarBadge: myRecords.length > 0 ? myRecords.length : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.successDark,
              color: '#FFFFFF',
              fontSize: 10,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={focused ? 'time' : 'time-outline'}
                size={21}
                color={focused ? colors.accent : colors.textMuted}
              />
            ),
          }}
        />

        {/* TAB 3: PENGAJUAN IZIN */}
        <Tabs.Screen
          name="leave"
          options={{
            title: 'Perizinan',
            tabBarBadge: pendingCount > 0 ? pendingCount : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.warning,
              color: '#FFFFFF',
              fontSize: 10,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={focused ? 'document-text' : 'document-text-outline'}
                size={21}
                color={focused ? colors.accent : colors.textMuted}
              />
            ),
          }}
        />

        {/* TAB 4: PETA LABORATORIUM */}
        <Tabs.Screen
          name="maps"
          options={{
            title: 'Peta Lab',
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={focused ? 'map' : 'map-outline'}
                size={21}
                color={focused ? colors.teal : colors.textMuted}
              />
            ),
          }}
        />

        {/* TAB 5: PEMBAYARAN & RIWAYAT DENDA */}
        <Tabs.Screen
          name="payments"
          options={{
            title: 'Denda',
            tabBarBadge: unpaidFinesCount > 0 ? unpaidFinesCount : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.danger,
              color: '#FFFFFF',
              fontSize: 10,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused }) => (
              <Ionicons
                name={focused ? 'wallet' : 'wallet-outline'}
                size={21}
                color={focused ? colors.accent : colors.textMuted}
              />
            ),
          }}
        />

        {/* Layar presensi dibuka langsung melalui aksi dashboard / kartu sesi */}
        <Tabs.Screen
          name="scanner"
          options={{
            tabBarItemStyle: { display: 'none' },
            title: 'Scan QR',
          }}
        />
        <Tabs.Screen
          name="attendance"
          options={{
            tabBarItemStyle: { display: 'none' },
            title: 'Presensi',
          }}
        />
      </Tabs>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
});

export default StudentLayout;
