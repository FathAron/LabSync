import type { VerifiedLocationResult } from '../../../services/locationService';
import type { ApiResponse, AttendanceGeofenceSummary } from '../../../types/models';

export type GeofenceIssueKind =
  | 'OUTSIDE_GEOFENCE'
  | 'GPS_DISABLED'
  | 'PERMISSION_DENIED'
  | 'LOW_ACCURACY'
  | 'MOCK_LOCATION'
  | 'LAB_NOT_CONFIGURED';

export interface GeofenceUiIssue {
  kind: GeofenceIssueKind;
  message: string;
  laboratoryName?: string;
  distanceMeters?: number;
  radiusMeters?: number;
  accuracyMeters?: number | null;
  canOpenSettings?: boolean;
}

/**
 * Mengonversi kegagalan pengambilan lokasi GPS lokal menjadi objek isu UI geofencing.
 * - Tugas: Memetakan kode error dari `locationService` menjadi `GeofenceUiIssue` yang siap ditampilkan ke pengguna.
 * - Mengurus: Penentuan `kind`, pesan error ramah pengguna, akurasi, dan flag `canOpenSettings`.
 * - Berkaitan dengan: `VerifiedLocationResult` di `locationService` dan komponen `GeofenceStatusCard`.
 */
export const issueFromLocationFailure = (
  locRes: Extract<VerifiedLocationResult, { ok: false }>
): GeofenceUiIssue => {
  switch (locRes.errorCode) {
    case 'GPS_DISABLED':
      return {
        kind: 'GPS_DISABLED',
        message: locRes.message,
        canOpenSettings: true,
      };
    case 'PERMISSION_DENIED':
      return {
        kind: 'PERMISSION_DENIED',
        message: locRes.message,
        canOpenSettings: locRes.canOpenSettings,
      };
    case 'MOCK_LOCATION':
      return {
        kind: 'MOCK_LOCATION',
        message: locRes.message,
        accuracyMeters: locRes.accuracyMeters,
      };
    case 'LOW_ACCURACY':
    case 'LOCATION_STALE':
    case 'TIMEOUT':
    case 'UNAVAILABLE':
    default:
      return {
        kind: 'LOW_ACCURACY',
        message:
          locRes.errorCode === 'LOW_ACCURACY'
            ? 'Lokasi belum cukup akurat. Pastikan GPS aktif dan coba kembali.'
            : locRes.message,
        accuracyMeters: locRes.accuracyMeters,
      };
  }
};

/**
 * Mengekstrak isu geofencing dari respons error API presensi backend.
 * - Tugas: Memeriksa kode error pada `ApiResponse` (seperti `OUTSIDE_GEOFENCE`, `LOW_GPS_ACCURACY`, `MOCK_LOCATION_DETECTED`) dan membentuk `GeofenceUiIssue`.
 * - Mengurus: Parsing payload `geofence`, jarak, radius, dan akurasi dari respons API atau mengembalikan `null` jika bukan error geofence.
 * - Berkaitan dengan: `attendanceQrService`, `GeofenceStatusCard`, dan layar submit presensi mahasiswa.
 */
export const issueFromAttendanceApiError = (
  res: ApiResponse<unknown>
): GeofenceUiIssue | null => {
  const payload = (res.data ?? {}) as {
    code?: string;
    geofence?: AttendanceGeofenceSummary;
    accuracyMeters?: number | null;
  };
  const rawCode = String(payload.code || '').toUpperCase();

  if (rawCode === 'OUTSIDE_GEOFENCE') {
    return {
      kind: 'OUTSIDE_GEOFENCE',
      message: res.message,
      laboratoryName: payload.geofence?.laboratoryName,
      distanceMeters: payload.geofence?.distanceMeters,
      radiusMeters: payload.geofence?.radiusMeters,
      accuracyMeters: payload.geofence?.accuracyMeters ?? payload.accuracyMeters ?? null,
    };
  }

  if (rawCode === 'LOW_GPS_ACCURACY' || rawCode === 'LOCATION_STALE') {
    return {
      kind: 'LOW_ACCURACY',
      message: res.message || 'Lokasi belum cukup akurat. Pastikan GPS aktif dan coba kembali.',
      accuracyMeters: payload.accuracyMeters ?? null,
    };
  }

  if (rawCode === 'LOCATION_REQUIRED') {
    return {
      kind: 'GPS_DISABLED',
      message:
        res.message ||
        'GPS Anda belum aktif. Aktifkan lokasi perangkat untuk melanjutkan presensi.',
      canOpenSettings: true,
    };
  }

  if (rawCode === 'MOCK_LOCATION_DETECTED') {
    return {
      kind: 'MOCK_LOCATION',
      message: res.message,
    };
  }

  if (rawCode === 'LAB_GEOFENCE_NOT_CONFIGURED') {
    return {
      kind: 'LAB_NOT_CONFIGURED',
      message: res.message,
    };
  }

  return null;
};
