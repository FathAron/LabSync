import { getLaboratoryActivitySummary } from './labActivityUtils';

import type {
  Laboratory,
  LaboratoryActivitySummary,
  Session,
} from '../../types/models';

export type MapFilterMode = 'all' | 'active' | 'available' | 'no_coords';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface LaboratoryListItem {
  laboratory: Laboratory;
  summary: LaboratoryActivitySummary;
  hasValidCoordinates: boolean;
  distanceMeters: number | null;
  statusTag: 'ongoing' | 'upcoming' | 'idle';
}

export interface PositionedLabMarker {
  id: string;
  latitude: number;
  longitude: number;
  originalLatitude: number;
  originalLongitude: number;
  isOffset: boolean;
  clusterSize: number;
}

export interface MapCoordinateBounds {
  count: number;
  center: GeoPoint;
  north: number;
  south: number;
  east: number;
  west: number;
  isSinglePoint: boolean;
}

const EARTH_RADIUS_METERS = 6371000;
const CLUSTER_EPSILON_DEG = 0.00005; // ~5.5 meters
const CLUSTER_SPREAD_DEG = 0.00012; // ~13 meters radial visual separation

/**
 * Memvalidasi apakah pasangan koordinat lintang dan bujur berupa angka geografis yang sah dan bukan titik (0, 0).
 * - **Mengurus**: Validasi nilai numerik `latitude` dan `longitude` sebelum dipakai peta atau kalkulasi jarak.
 * - **Berkaitan dengan**: `hasValidLabCoordinates` dan `calculateDistanceMeters`.
 */
export const hasValidGeoCoordinates = (
  latitude: unknown,
  longitude: unknown
): boolean => {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return false;
  }

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }

  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return false;
  }

  // Treat Null Island (0, 0) as unset/invalid for campus lab mapping
  if (latitude === 0 && longitude === 0) {
    return false;
  }

  return true;
};

/**
 * Memeriksa apakah objek laboratorium memiliki koordinat GPS yang valid.
 * - **Mengurus**: Data properti `latitude` dan `longitude` pada entitas `Laboratory`.
 * - **Berkaitan dengan**: `hasValidGeoCoordinates`, `formatLabCoordinates`, dan `LaboratoryMapsView`.
 */
export const hasValidLabCoordinates = (
  lab: Partial<Pick<Laboratory, 'latitude' | 'longitude'>> | null | undefined
): boolean => {
  if (!lab) {
    return false;
  }

  return hasValidGeoCoordinates(lab.latitude, lab.longitude);
};

/**
 * Memformat koordinat laboratorium menjadi teks 5 angka desimal atau pesan default jika belum diatur.
 * - **Mengurus**: Tampilan string koordinat `Laboratory` untuk kebutuhan antarmuka detail.
 * - **Berkaitan dengan**: `hasValidLabCoordinates` dan panel detail pada `LaboratoryMapsView`.
 */
export const formatLabCoordinates = (
  lab: Partial<Pick<Laboratory, 'latitude' | 'longitude'>> | null | undefined
): string => {
  if (!hasValidLabCoordinates(lab) || !lab) {
    return 'Koordinat belum diatur';
  }

  return `${Number(lab.latitude).toFixed(5)}, ${Number(lab.longitude).toFixed(5)}`;
};

/**
 * Menghitung jarak permukaan bumi antara dua titik koordinat menggunakan rumus Haversine dalam satuan meter.
 * - **Mengurus**: Kalkulasi jarak numerik dari dua pasang koordinat geografis (`lat1`, `lng1`, `lat2`, `lng2`).
 * - **Berkaitan dengan**: `hasValidGeoCoordinates` dan `buildLaboratoryListItems`.
 */
export const calculateDistanceMeters = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number | null => {
  if (!hasValidGeoCoordinates(lat1, lng1) || !hasValidGeoCoordinates(lat2, lng2)) {
    return null;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  return EARTH_RADIUS_METERS * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

/**
 * Membangun daftar item laboratorium lengkap dengan ringkasan aktivitas, jarak pengguna, status, serta mengurutkannya.
 * - **Mengurus**: Agregasi data `Laboratory[]`, `Session[]`, dan `GeoPoint` pengguna menjadi `LaboratoryListItem[]` terurut.
 * - **Berkaitan dengan**: `getLaboratoryActivitySummary` di `labActivityUtils`, `calculateDistanceMeters`, dan `LaboratoryMapsView`.
 */
export const buildLaboratoryListItems = (
  laboratories: Laboratory[],
  sessions: Session[],
  userLocation: GeoPoint | null = null,
  nowMs: number = Date.now()
): LaboratoryListItem[] => {
  const items = laboratories.map((laboratory) => {
    const summary = getLaboratoryActivitySummary(laboratory, sessions, nowMs);
    const validCoords = hasValidLabCoordinates(laboratory);
    const distanceMeters =
      validCoords && userLocation
        ? calculateDistanceMeters(
            userLocation.latitude,
            userLocation.longitude,
            laboratory.latitude,
            laboratory.longitude
          )
        : null;

    const statusTag: LaboratoryListItem['statusTag'] = summary.ongoingSession
      ? 'ongoing'
      : summary.nextSession
      ? 'upcoming'
      : 'idle';

    return {
      laboratory,
      summary,
      hasValidCoordinates: validCoords,
      distanceMeters,
      statusTag,
    };
  });

  const statusRank: Record<LaboratoryListItem['statusTag'], number> = {
    ongoing: 0,
    upcoming: 1,
    idle: 2,
  };

  return items.sort((a, b) => {
    const rankDiff = statusRank[a.statusTag] - statusRank[b.statusTag];
    if (rankDiff !== 0) {
      return rankDiff;
    }

    if (a.hasValidCoordinates !== b.hasValidCoordinates) {
      return a.hasValidCoordinates ? -1 : 1;
    }

    if (a.distanceMeters !== null && b.distanceMeters !== null) {
      const distDiff = a.distanceMeters - b.distanceMeters;
      if (Math.abs(distDiff) > 5) {
        return distDiff;
      }
    }

    return a.laboratory.name.localeCompare(b.laboratory.name, 'id', {
      numeric: true,
      sensitivity: 'base',
    });
  });
};

/**
 * Menyaring daftar item laboratorium berdasarkan kata kunci pencarian dan mode filter status/koordinat.
 * - **Mengurus**: Filter array `LaboratoryListItem[]` sesuai `searchQuery` dan `filterMode` (`all`, `active`, `available`, `no_coords`).
 * - **Berkaitan dengan**: `LaboratoryMapsView` untuk memperbarui daftar lab dan pin peta yang tampil.
 */
export const filterLaboratoryItems = (
  items: LaboratoryListItem[],
  options: {
    searchQuery?: string;
    filterMode?: MapFilterMode;
  }
): LaboratoryListItem[] => {
  const query = (options.searchQuery ?? '').trim().toLowerCase();
  const mode = options.filterMode ?? 'all';

  return items.filter((item) => {
    const { laboratory, summary, hasValidCoordinates } = item;

    if (mode === 'active' && !summary.ongoingSession) {
      return false;
    }

    if (mode === 'available' && summary.ongoingSession) {
      return false;
    }

    if (mode === 'no_coords' && hasValidCoordinates) {
      return false;
    }

    if (!query) {
      return true;
    }

    const searchableFields = [
      laboratory.name,
      laboratory.courseCode,
      laboratory.courseName,
      laboratory.locationName,
      laboratory.description,
      summary.ongoingSession?.courseName,
      summary.ongoingSession?.courseCode,
      summary.ongoingSession?.moduleTitle,
      summary.nextSession?.courseName,
      summary.nextSession?.courseCode,
    ];

    return searchableFields.some(
      (field) => typeof field === 'string' && field.toLowerCase().includes(query)
    );
  });
};

/**
 * Menentukan ID laboratorium yang terpilih secara efektif dari daftar hasil filter.
 * - **Mengurus**: Sinkronisasi state `currentSelectedId` agar tetap valid dengan `filteredItems` atau jatuh ke `preferredLabId`/item pertama.
 * - **Berkaitan dengan**: `LaboratoryMapsView` saat daftar laboratorium berubah akibat pencarian atau filter.
 */
export const resolveSelectedLaboratoryId = (
  filteredItems: LaboratoryListItem[],
  currentSelectedId: string,
  preferredLabId?: string
): string => {
  if (filteredItems.length === 0) {
    return '';
  }

  if (
    currentSelectedId &&
    filteredItems.some((item) => item.laboratory.id === currentSelectedId)
  ) {
    return currentSelectedId;
  }

  if (
    preferredLabId &&
    filteredItems.some((item) => item.laboratory.id === preferredLabId)
  ) {
    return preferredLabId;
  }

  return filteredItems[0].laboratory.id;
};

/**
 * Menggeser posisi marker yang berdekatan/bertumpuk secara radial agar semua pin laboratorium dapat diklik di peta.
 * - **Mengurus**: Pengelompokan klaster koordinat `Laboratory[]` dan pembentukan array `PositionedLabMarker[]`.
 * - **Berkaitan dengan**: `hasValidLabCoordinates`, `LaboratoryMapsView`, dan renderer marker di `osmMapHtml`.
 */
export const offsetOverlappingMarkerPoints = (
  laboratories: Laboratory[]
): PositionedLabMarker[] => {
  const validLabs = laboratories.filter((lab) => hasValidLabCoordinates(lab));
  const clusters: Laboratory[][] = [];

  for (const lab of validLabs) {
    const matchedCluster = clusters.find((cluster) => {
      const anchor = cluster[0];
      return (
        Math.abs(anchor.latitude - lab.latitude) <= CLUSTER_EPSILON_DEG &&
        Math.abs(anchor.longitude - lab.longitude) <= CLUSTER_EPSILON_DEG
      );
    });

    if (matchedCluster) {
      matchedCluster.push(lab);
    } else {
      clusters.push([lab]);
    }
  }

  const positioned: PositionedLabMarker[] = [];

  for (const cluster of clusters) {
    if (cluster.length === 1) {
      const lab = cluster[0];
      positioned.push({
        id: lab.id,
        latitude: lab.latitude,
        longitude: lab.longitude,
        originalLatitude: lab.latitude,
        originalLongitude: lab.longitude,
        isOffset: false,
        clusterSize: 1,
      });
      continue;
    }

    const total = cluster.length;
    cluster.forEach((lab, index) => {
      const angle = (2 * Math.PI * index) / total - Math.PI / 2;
      const latOffset = Math.sin(angle) * CLUSTER_SPREAD_DEG;
      const lngScale = Math.max(0.25, Math.cos((lab.latitude * Math.PI) / 180));
      const lngOffset = (Math.cos(angle) * CLUSTER_SPREAD_DEG) / lngScale;

      positioned.push({
        id: lab.id,
        latitude: lab.latitude + latOffset,
        longitude: lab.longitude + lngOffset,
        originalLatitude: lab.latitude,
        originalLongitude: lab.longitude,
        isOffset: true,
        clusterSize: total,
      });
    });
  }

  return positioned;
};

/**
 * Menghitung batas geografis (north, south, east, west) dan titik tengah dari seluruh laboratorium berkoordinat valid.
 * - **Mengurus**: Agregasi koordinat `Laboratory[]` menjadi objek `MapCoordinateBounds` atau `null`.
 * - **Berkaitan dengan**: `hasValidLabCoordinates` dan pemetaan batas area pada fitur peta laboratorium.
 */
export const computeMapBounds = (
  laboratories: Laboratory[]
): MapCoordinateBounds | null => {
  const validLabs = laboratories.filter((lab) => hasValidLabCoordinates(lab));

  if (validLabs.length === 0) {
    return null;
  }

  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;

  for (const lab of validLabs) {
    north = Math.max(north, lab.latitude);
    south = Math.min(south, lab.latitude);
    east = Math.max(east, lab.longitude);
    west = Math.min(west, lab.longitude);
  }

  return {
    count: validLabs.length,
    center: {
      latitude: (north + south) / 2,
      longitude: (east + west) / 2,
    },
    north,
    south,
    east,
    west,
    isSinglePoint: validLabs.length === 1 || (north === south && east === west),
  };
};
