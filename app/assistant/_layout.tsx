import { Stack } from 'expo-router';

/**
 * Komponen layout navigator stack untuk grup rute asisten (`assistant`).
 * - Tugas: Mengatur stack navigasi untuk layar `index` dan `qr/[sessionId]` tanpa header bawaan.
 * - Mengurus: Konfigurasi `Stack` dari `expo-router` pada segmen asisten.
 * - Berkaitan dengan: `app/_layout.tsx`, `app/assistant/index.tsx`, dan `app/assistant/qr/[sessionId].tsx`.
 */
const AssistantLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="qr/[sessionId]" />
    </Stack>
  );
};

export default AssistantLayout;
