import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';

import LaboratoryMapsView from '../../src/features/maps/components/LaboratoryMapsView';

/**
 * Layar peta lokasi laboratorium untuk praktikan.
 * - Tugas: Menampilkan tampilan peta laboratorium dan mengontrol status aktif berdasarkan fokus layar.
 * - Mengurus: State isFocused melalui useFocusEffect agar peta/sensor hanya aktif saat tab dibuka.
 * - Berkaitan dengan: expo-router (useFocusEffect) dan komponen LaboratoryMapsView.
 */
const StudentMapsScreen = () => {
  const [isFocused, setIsFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);

      return () => {
        setIsFocused(false);
      };
    }, [])
  );

  return <LaboratoryMapsView active={isFocused} />;
};

export default StudentMapsScreen;
