import { Stack } from 'expo-router';

/**
 * Komponen layout navigator stack untuk grup rute autentikasi `(auth)`.
 * - Tugas: Mendefinisikan stack navigasi untuk layar `welcome`, `login`, `register`, dan `forgot-password` tanpa header bawaan.
 * - Mengurus: Konfigurasi `Stack` dari `expo-router` pada segmen autentikasi.
 * - Berkaitan dengan: `app/_layout.tsx` dan seluruh screen di dalam folder `app/(auth)/`.
 */
const AuthLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
    </Stack>
  );
};

export default AuthLayout;
