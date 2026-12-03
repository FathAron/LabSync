import * as Location from 'expo-location';
import type { AttendanceLocationPayload } from '../types/models';
import {
  getLocationErrorMessage,
  requestLocationPermission,
} from './permissionService';

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
}

export interface LaboratoryLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface LocationService {
  getCurrentCoordinates(): Promise<Coordinates>;
  watchUserLocation(
    onChange: (coordinates: Coordinates) => void,
    onError?: (message: string) => void
  ): Promise<() => void>;
}

export const MAX_ACCEPTABLE_ACCURACY_METERS = 150;
export const MAX_LOCATION_AGE_MS = 120_000;
const DEFAULT_LOCATION_TIMEOUT_MS = 15000;
const EARTH_RADIUS_METERS = 6371000;

export type VerifiedLocationErrorCode =
  | 'PERMISSION_DENIED'
  | 'GPS_DISABLED'
  | 'LOW_ACCURACY'
  | 'MOCK_LOCATION'
  | 'LOCATION_STALE'
  | 'TIMEOUT'
  | 'UNAVAILABLE';

export type VerifiedLocationResult =
  | {
      ok: true;
      location: AttendanceLocationPayload;
    }
  | {
      ok: false;
      errorCode: VerifiedLocationErrorCode;
      message: string;
      canOpenSettings: boolean;
      servicesEnabled: boolean;
      accuracyMeters: number | null;
    };

/**
 * - Tugas: Mengonversi nilai sudut dari derajat ke radian.
 * - Mengurus: Perhitungan trigonometri koordinat geografis.
 * - Berkaitan dengan: `calculateDistanceMeters`.
 */
const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * - Tugas: Menghitung jarak geodesik dalam meter antara dua titik koordinat menggunakan rumus Haversine.
 * - Mengurus: Data koordinat latitude dan longitude asal dan tujuan.
 * - Berkaitan dengan: `toRadians`, `practicumService.recordAttendance`, dan fitur geofencing laboratorium.
 */
export const calculateDistanceMeters = (
  from: Pick<Coordinates, 'latitude' | 'longitude'>,
  to: Pick<Coordinates, 'latitude' | 'longitude'>
): number => {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
};

/**
 * - Tugas: Memvalidasi bahwa pasangan nilai latitude dan longitude adalah angka finite dalam rentang koordinat bumi yang sah.
 * - Mengurus: Validasi tipe dan batas koordinat (-90..90 dan -180..180).
 * - Berkaitan dengan: `getVerifiedAttendanceLocation`, `practicumService.fetchLaboratoryLocation`, dan `practicumService.recordAttendance`.
 */
export const isValidCoordinatePair = (
  latitude: unknown,
  longitude: unknown
): boolean =>
  typeof latitude === 'number' &&
  typeof longitude === 'number' &&
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180;

/**
 * - Tugas: Membungkus sebuah Promise dengan batas waktu (timeout) agar permintaan tidak menggantung selamanya.
 * - Mengurus: Timer timeout dan status penyelesaian Promise lokasi.
 * - Berkaitan dengan: `getCurrentCoordinates` dan `getVerifiedAttendanceLocation`.
 */
const withTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Location request timed out'));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        reject(error);
      });
  });

/**
 * - Tugas: Mengambil koordinat GPS perangkat saat ini dengan akurasi tinggi.
 * - Mengurus: Izin lokasi, permintaan posisi ke `expo-location`, dan penanganan error/timeout.
 * - Berkaitan dengan: `permissionService.requestLocationPermission`, `withTimeout`, `permissionService.getLocationErrorMessage`, dan `locationService`.
 */
export const getCurrentCoordinates = async (
  timeoutMs = DEFAULT_LOCATION_TIMEOUT_MS
): Promise<Coordinates> => {
  const permission = await requestLocationPermission();
  if (!permission.granted) {
    throw new Error(permission.message);
  }

  try {
    const position = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      }),
      timeoutMs
    );

    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy:
        typeof position.coords.accuracy === 'number'
          ? position.coords.accuracy
          : null,
    };
  } catch (error) {
    throw new Error(getLocationErrorMessage(error));
  }
};

/**
 * - Tugas: Memantau perubahan lokasi pengguna secara berkala dan mengembalikan fungsi untuk menghentikan pemantauan.
 * - Mengurus: Subscription lokasi `expo-location` serta callback pembaruan koordinat dan error.
 * - Berkaitan dengan: `permissionService.requestLocationPermission`, `permissionService.getLocationErrorMessage`, dan `locationService` (fitur peta/tracking).
 */
export const watchUserLocation = async (
  onChange: (coordinates: Coordinates) => void,
  onError?: (message: string) => void
): Promise<() => void> => {
  const permission = await requestLocationPermission();
  if (!permission.granted) {
    onError?.(permission.message);
    return () => undefined;
  }

  try {
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 3000,
        distanceInterval: 5,
      },
      (position) => {
        onChange({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy:
            typeof position.coords.accuracy === 'number'
              ? position.coords.accuracy
              : null,
        });
      }
    );

    return () => {
      subscription.remove();
    };
  } catch (error) {
    onError?.(getLocationErrorMessage(error));
    return () => undefined;
  }
};

/**
 * - Tugas: Mengambil koordinat perangkat yang terverifikasi untuk kebutuhan presensi (cek izin, GPS aktif, anti-mock GPS, usia lokasi, akurasi, dan validitas koordinat).
 * - Mengurus: Status izin, layanan GPS perangkat, data posisi `expo-location`, serta kode error terstruktur (`VerifiedLocationResult`).
 * - Berkaitan dengan: `permissionService.requestLocationPermission`, `isValidCoordinatePair`, `withTimeout`, dan alur presensi mahasiswa.
 */
export const getVerifiedAttendanceLocation = async (
  timeoutMs = DEFAULT_LOCATION_TIMEOUT_MS
): Promise<VerifiedLocationResult> => {
  const permission = await requestLocationPermission();

  if (!permission.granted) {
    if (permission.servicesEnabled === false && permission.status === 'granted') {
      return {
        ok: false,
        errorCode: 'GPS_DISABLED',
        message: 'GPS Anda belum aktif. Aktifkan lokasi perangkat untuk melanjutkan presensi.',
        canOpenSettings: true,
        servicesEnabled: false,
        accuracyMeters: null,
      };
    }

    return {
      ok: false,
      errorCode: 'PERMISSION_DENIED',
      message:
        permission.message ||
        'Izin akses lokasi diperlukan untuk memverifikasi kehadiran Anda di laboratorium.',
      canOpenSettings: Boolean(permission.shouldOpenSettings),
      servicesEnabled: Boolean(permission.servicesEnabled),
      accuracyMeters: null,
    };
  }

  try {
    const position = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      }),
      timeoutMs
    );

    const isMocked = Boolean(
      (position as unknown as { mocked?: boolean }).mocked
    );
    if (isMocked) {
      return {
        ok: false,
        errorCode: 'MOCK_LOCATION',
        message:
          'Sistem mendeteksi lokasi simulasi (Mock GPS). Nonaktifkan fake GPS lalu coba kembali.',
        canOpenSettings: false,
        servicesEnabled: true,
        accuracyMeters:
          typeof position.coords.accuracy === 'number'
            ? Math.round(position.coords.accuracy)
            : null,
      };
    }

    const capturedTimestamp =
      typeof position.timestamp === 'number' && Number.isFinite(position.timestamp)
        ? position.timestamp
        : Date.now();

    if (Date.now() - capturedTimestamp > MAX_LOCATION_AGE_MS) {
      return {
        ok: false,
        errorCode: 'LOCATION_STALE',
        message:
          'Data lokasi GPS terlalu lama. Pastikan GPS aktif dan coba ambil lokasi kembali.',
        canOpenSettings: false,
        servicesEnabled: true,
        accuracyMeters:
          typeof position.coords.accuracy === 'number'
            ? Math.round(position.coords.accuracy)
            : null,
      };
    }

    const rawAccuracy = position.coords.accuracy;
    if (
      typeof rawAccuracy !== 'number' ||
      !Number.isFinite(rawAccuracy) ||
      rawAccuracy < 0 ||
      rawAccuracy > MAX_ACCEPTABLE_ACCURACY_METERS
    ) {
      return {
        ok: false,
        errorCode: 'LOW_ACCURACY',
        message: 'Lokasi belum cukup akurat. Pastikan GPS aktif dan coba kembali.',
        canOpenSettings: false,
        servicesEnabled: true,
        accuracyMeters:
          typeof rawAccuracy === 'number' && Number.isFinite(rawAccuracy)
            ? Math.round(rawAccuracy)
            : null,
      };
    }

    if (!isValidCoordinatePair(position.coords.latitude, position.coords.longitude)) {
      return {
        ok: false,
        errorCode: 'UNAVAILABLE',
        message: 'Koordinat GPS tidak valid. Pastikan GPS aktif dan coba kembali.',
        canOpenSettings: false,
        servicesEnabled: true,
        accuracyMeters: Math.round(rawAccuracy),
      };
    }

    return {
      ok: true,
      location: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: Math.round(rawAccuracy),
        timestamp: capturedTimestamp,
        mocked: isMocked,
      },
    };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message.toLowerCase() : '';
    const isTimeout = rawMsg.includes('timed out') || rawMsg.includes('timeout');
    const isGpsOff = rawMsg.includes('location services') || rawMsg.includes('gps');

    return {
      ok: false,
      errorCode: isGpsOff ? 'GPS_DISABLED' : isTimeout ? 'TIMEOUT' : 'UNAVAILABLE',
      message: isGpsOff
        ? 'GPS Anda belum aktif. Aktifkan lokasi perangkat untuk melanjutkan presensi.'
        : getLocationErrorMessage(error),
      canOpenSettings: isGpsOff,
      servicesEnabled: !isGpsOff,
      accuracyMeters: null,
    };
  }
};

export const locationService: LocationService = {
  getCurrentCoordinates,
  watchUserLocation,
};
