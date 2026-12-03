import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import { getAuth, initializeAuth, type Auth, type Persistence } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    !firebaseConfig.apiKey.includes('your_api_key')
);

const safeConfig = isFirebaseConfigured
  ? firebaseConfig
  : {
      apiKey: firebaseConfig.apiKey || 'unconfigured-api-key',
      authDomain: firebaseConfig.authDomain || 'unconfigured.firebaseapp.com',
      projectId: firebaseConfig.projectId || 'unconfigured-project',
      storageBucket: firebaseConfig.storageBucket || 'unconfigured.firebasestorage.app',
      messagingSenderId: firebaseConfig.messagingSenderId || '000000000000',
      appId: firebaseConfig.appId || '1:000000000000:web:0000000000000000',
    };

export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(safeConfig);

/**
 * - Tugas: Membuat atau mengambil instance Firebase Auth yang sesuai dengan platform (web atau React Native).
 * - Mengurus: Inisialisasi persistensi sesi menggunakan `AsyncStorage` pada perangkat mobile serta fallback ke `getAuth`.
 * - Berkaitan dengan: `firebaseConfig` (`app`), `@react-native-async-storage/async-storage`, `authService`, dan seluruh service yang memakai `auth`.
 */
const createAuthInstance = (): Auth => {
  if (Platform.OS !== 'web') {
    const getRnPersistence = (
      firebaseAuth as unknown as {
        getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
      }
    ).getReactNativePersistence;
    if (typeof getRnPersistence === 'function') {
      try {
        return initializeAuth(app, {
          persistence: getRnPersistence(AsyncStorage),
        });
      } catch {
        // Fallback jika instance Auth sudah terinisialisasi (mis. Fast Refresh)
      }
    }
  }
  return getAuth(app);
};

export const auth: Auth = createAuthInstance();
export const db: Firestore = getFirestore(app);
export const storage: FirebaseStorage = getStorage(app);

