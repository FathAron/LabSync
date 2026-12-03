import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot } from 'firebase/firestore';
import type {
  WebView as WebViewType,
  WebViewMessageEvent,
  WebViewProps,
} from 'react-native-webview';

import EmptyState from '../../../components/EmptyState';
import { useApp } from '../../../context/AppContext';
import { useLaboratories } from '../../../hooks/useLaboratories';
import { db, isFirebaseConfigured } from '../../../services/firebaseConfig';
import {
  watchUserLocation,
  type Coordinates,
} from '../../../services/locationService';
import {
  checkLocationPermission,
  getLocationErrorMessage,
  openDeviceSettings,
} from '../../../services/permissionService';
import { normalizePracticumSnapshot } from '../../../services/practicumService';
import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  shadows,
  spacing,
} from '../../../styles/theme';
import type { Laboratory, Session } from '../../../types/models';
import { formatDisplayClass } from '../../../utils/classUtils';
import {
  STATUS_META,
  formatDateID,
  formatTimeRange,
} from '../../student/studentUtils';
import { formatDistanceMeters } from '../labActivityUtils';
import {
  buildLaboratoryListItems,
  filterLaboratoryItems,
  formatLabCoordinates,
  hasValidLabCoordinates,
  offsetOverlappingMarkerPoints,
  resolveSelectedLaboratoryId,
  type MapFilterMode,
} from '../mapFilterUtils';
import { buildOsmMapHtml } from '../osmMapHtml';

type WebViewComponent = React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewType> }
>;

/**
 * Memuat komponen `WebView` dari `react-native-webview` secara dinamis khusus untuk platform native (non-web).
 * - **Mengurus**: Pengecekan platform dan impor modul native secara aman dengan fallback `null`.
 * - **Berkaitan dengan**: Komponen `LaboratoryMapsView` saat merender peta di Android/iOS vs Web.
 */
const loadWebViewComponent = (): WebViewComponent | null => {
  if (Platform.OS === 'web') {
    return null;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview') as {
      WebView?: WebViewComponent;
      default?: WebViewComponent;
    };
    return mod?.WebView ?? mod?.default ?? null;
  } catch {
    return null;
  }
};

const NativeWebView = loadWebViewComponent();

type Props = {
  active?: boolean;
};

const DEFAULT_COORDS = {
  latitude: -7.0504,
  longitude: 110.4404,
};

/**
 * Komponen utama tampilan peta interaktif laboratorium, daftar ruang lab, pencarian/filter, dan detail aktivitas sesi.
 * - **Mengurus**: State peta, lokasi GPS pengguna, daftar sesi real-time dari Firestore, filter/pencarian, dan komunikasi bridge WebView/iframe.
 * - **Berkaitan dengan**: `useApp`, `useLaboratories`, `locationService`, `permissionService`, `mapFilterUtils`, dan `buildOsmMapHtml`.
 */
const LaboratoryMapsView = ({ active = true }: Props) => {
  const { currentUser, reportError } = useApp();
  const { laboratories, loading: labsLoading } = useLaboratories();

  const webViewRef = useRef<WebViewType | null>(null);
  const webIframeRef = useRef<{ contentWindow?: { postMessage?: (data: string, target: string) => void } | null } | null>(null);
  const pageScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const cardOffsetsRef = useRef<Record<string, number>>({});
  const listSectionOffsetRef = useRef(0);
  const detailSectionOffsetRef = useRef(0);
  const lastFittedSignatureRef = useRef('');

  const [mapReady, setMapReady] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);

  const [selectedLabId, setSelectedLabId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<MapFilterMode>('all');

  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [canOpenSettings, setCanOpenSettings] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  // ==========================================
  // REAL-TIME SESSIONS FOR LAB ACTIVITY
  // ==========================================

  useEffect(() => {
    if (!currentUser || !isFirebaseConfigured) {
      return undefined;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'sessions'),
      (snapshot) => {
        const items = snapshot.docs.map((item) =>
          normalizePracticumSnapshot.normalizeSession(item.data(), item.id)
        );
        setSessions(items);
      },
      (error) => {
        reportError(
          'firestore',
          error.message || 'Gagal memuat jadwal aktivitas laboratorium.'
        );
      }
    );

    return unsubscribe;
  }, [currentUser, reportError]);

  // ==========================================
  // USER LOCATION WATCHER
  // ==========================================

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return undefined;
      }
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (!cancelled) setLocationLoading(true);
      });
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setUserCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? null,
          });
          setLocationError(null);
          setLocationLoading(false);
        },
        () => {
          if (cancelled) return;
          setLocationLoading(false);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    let stopWatching: (() => void) | null = null;

    const startWatching = async () => {
      setLocationLoading(true);
      setLocationError(null);
      setCanOpenSettings(false);

      try {
        const stop = await watchUserLocation(
          (coords) => {
            if (cancelled) return;
            setUserCoords(coords);
            setLocationError(null);
            setCanOpenSettings(false);
            setLocationLoading(false);
          },
          async (message) => {
            if (cancelled) return;
            const perm = await checkLocationPermission();
            if (cancelled) return;
            setCanOpenSettings(Boolean(perm.shouldOpenSettings));
            setLocationError(message);
            setLocationLoading(false);
          }
        );

        if (cancelled) {
          stop();
        } else {
          stopWatching = stop;
          setLocationLoading(false);
        }
      } catch (error) {
        if (cancelled) return;
        const perm = await checkLocationPermission();
        if (cancelled) return;

        setCanOpenSettings(Boolean(perm.shouldOpenSettings));
        setLocationError(getLocationErrorMessage(error));
        setLocationLoading(false);
      }
    };

    void startWatching();

    return () => {
      cancelled = true;
      stopWatching?.();
    };
  }, [active, retryToken]);

  // ==========================================
  // LABORATORY LIST, SEARCH, FILTER & BOUNDS
  // ==========================================

  const allLabItems = useMemo(
    () => buildLaboratoryListItems(laboratories, sessions, userCoords),
    [laboratories, sessions, userCoords]
  );

  const counts = useMemo(() => {
    let activeCount = 0;
    let availableCount = 0;
    let noCoordsCount = 0;

    for (const item of allLabItems) {
      if (item.summary.ongoingSession) {
        activeCount += 1;
      } else {
        availableCount += 1;
      }
      if (!item.hasValidCoordinates) {
        noCoordsCount += 1;
      }
    }

    return {
      total: allLabItems.length,
      activeCount,
      availableCount,
      noCoordsCount,
    };
  }, [allLabItems]);

  const filteredItems = useMemo(
    () =>
      filterLaboratoryItems(allLabItems, {
        searchQuery,
        filterMode,
      }),
    [allLabItems, searchQuery, filterMode]
  );

  const effectiveSelectedId = useMemo(
    () => resolveSelectedLaboratoryId(filteredItems, selectedLabId, laboratories[0]?.id),
    [filteredItems, selectedLabId, laboratories]
  );

  const selectedItem = useMemo(
    () =>
      filteredItems.find((item) => item.laboratory.id === effectiveSelectedId) ??
      filteredItems[0] ??
      allLabItems.find((item) => item.laboratory.id === selectedLabId) ??
      allLabItems[0] ??
      null,
    [filteredItems, effectiveSelectedId, allLabItems, selectedLabId]
  );

  const selectedLab = selectedItem?.laboratory ?? null;
  const activitySummary = selectedItem?.summary ?? null;
  const distanceToSelectedLab = selectedItem?.distanceMeters ?? null;

  const positionedMarkers = useMemo(() => {
    const visibleLabs = filteredItems.map((item) => item.laboratory);
    const positioned = offsetOverlappingMarkerPoints(visibleLabs);
    const itemById = new Map(filteredItems.map((item) => [item.laboratory.id, item]));

    return positioned.map((point) => {
      const matched = itemById.get(point.id);
      return {
        id: point.id,
        name: matched?.laboratory.name ?? 'Lab',
        latitude: point.originalLatitude,
        longitude: point.originalLongitude,
        displayLatitude: point.latitude,
        displayLongitude: point.longitude,
        originalLatitude: point.originalLatitude,
        originalLongitude: point.originalLongitude,
        radiusMeters: matched?.laboratory.radiusMeters ?? 50,
        hasOngoing: Boolean(matched?.summary.ongoingSession),
      };
    });
  }, [filteredItems]);

  const visibleSignature = useMemo(
    () => positionedMarkers.map((m) => m.id).join('|'),
    [positionedMarkers]
  );

  const mapHtml = useMemo(
    () => buildOsmMapHtml(DEFAULT_COORDS.latitude, DEFAULT_COORDS.longitude),
    []
  );

  // ==========================================
  // BRIDGE COMMANDS (WEBVIEW + WEB IFRAME)
  // ==========================================

  /**
   * Mengirimkan state terbaru (marker lab, lab terpilih, lokasi pengguna, dan flag fitBounds) ke peta Leaflet di WebView/iframe.
   * - **Mengurus**: Sinkronisasi state React dengan konteks HTML peta melalui `postMessage` atau `injectJavaScript`.
   * - **Berkaitan dengan**: `buildOsmMapHtml` (`window.updateMapState`) dan `lastFittedSignatureRef`.
   */
  const dispatchMapState = useCallback(
    (forceFitBounds: boolean) => {
      if (!mapReady) return;

      const shouldFitBounds =
        forceFitBounds || lastFittedSignatureRef.current !== visibleSignature;

      if (shouldFitBounds) {
        lastFittedSignatureRef.current = visibleSignature;
      }

      const payload = {
        laboratories: positionedMarkers,
        selectedLabId: selectedLab?.id ?? null,
        userCoords,
        shouldFitBounds,
      };

      if (Platform.OS === 'web') {
        webIframeRef.current?.contentWindow?.postMessage?.(
          JSON.stringify({ type: 'UPDATE_MAP_STATE', payload }),
          '*'
        );
        return;
      }

      if (webViewRef.current) {
        const stateJson = JSON.stringify(payload);
        webViewRef.current.injectJavaScript(
          `window.updateMapState && window.updateMapState(${stateJson}); true;`
        );
      }
    },
    [mapReady, positionedMarkers, selectedLab?.id, userCoords, visibleSignature]
  );

  useEffect(() => {
    dispatchMapState(false);
  }, [dispatchMapState]);

  /**
   * Memfokuskan tampilan kamera peta ke titik koordinat tertentu dengan tingkat zoom standar.
   * - **Mengurus**: Pengiriman perintah fokus koordinat ke `iframe` web atau `WebView` native.
   * - **Berkaitan dengan**: `buildOsmMapHtml` (`window.focusMapPoint`), `handleSelectLab`, dan `handleFocusUser`.
   */
  const focusPoint = useCallback(
    (latitude: number, longitude: number) => {
      if (!mapReady) return;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

      if (Platform.OS === 'web') {
        webIframeRef.current?.contentWindow?.postMessage?.(
          JSON.stringify({ type: 'FOCUS_POINT', latitude, longitude, zoom: 17 }),
          '*'
        );
        return;
      }

      if (webViewRef.current) {
        webViewRef.current.injectJavaScript(
          `window.focusMapPoint && window.focusMapPoint(${latitude}, ${longitude}, 17); true;`
        );
      }
    },
    [mapReady]
  );

  /**
   * Menyesuaikan viewport peta agar seluruh pin laboratorium yang sedang tampil masuk ke dalam layar.
   * - **Mengurus**: Pengiriman perintah `FIT_ALL_LABS` ke `iframe` web atau `WebView` native.
   * - **Berkaitan dengan**: `buildOsmMapHtml` (`window.fitAllLabs`) dan `handleResetFilters`.
   */
  const handleFitAllLabs = useCallback(() => {
    if (!mapReady) return;

    if (Platform.OS === 'web') {
      webIframeRef.current?.contentWindow?.postMessage?.(
        JSON.stringify({ type: 'FIT_ALL_LABS' }),
        '*'
      );
      return;
    }

    webViewRef.current?.injectJavaScript(
      `window.fitAllLabs && window.fitAllLabs(); true;`
    );
  }, [mapReady]);

  /**
   * Menggulirkan halaman ke posisi kartu laboratorium tertentu pada daftar di bawah peta.
   * - **Mengurus**: Referensi scroll `pageScrollRef` serta offset posisi kartu di `cardOffsetsRef`.
   * - **Berkaitan dengan**: `processBridgeMessage` saat pengguna mengetuk pin lab pada peta.
   */
  const scrollToLabCard = useCallback((labId: string) => {
    const relativeY = cardOffsetsRef.current[labId];
    if (typeof relativeY === 'number' && pageScrollRef.current) {
      pageScrollRef.current.scrollTo({
        y: Math.max(0, listSectionOffsetRef.current + relativeY - 12),
        animated: true,
      });
    }
  }, []);

  /**
   * Memilih laboratorium dari daftar atau panel detail dan secara opsional memfokuskan peta ke titiknya.
   * - **Mengurus**: State `selectedLabId` dan pemanggilan `focusPoint` jika koordinat lab valid.
   * - **Berkaitan dengan**: `hasValidLabCoordinates`, `positionedMarkers`, dan `focusPoint`.
   */
  const handleSelectLab = (lab: Laboratory, focusMap: boolean = true) => {
    setSelectedLabId(lab.id);
    if (focusMap && hasValidLabCoordinates(lab)) {
      const marker = positionedMarkers.find((m) => m.id === lab.id);
      focusPoint(
        marker?.displayLatitude ?? lab.latitude,
        marker?.displayLongitude ?? lab.longitude
      );
    }
  };

  /**
   * Mengatur ulang kata kunci pencarian dan mode filter ke kondisi awal lalu menyesuaikan ulang batas peta.
   * - **Mengurus**: State `searchQuery`, `filterMode`, `lastFittedSignatureRef`, dan pemanggilan `handleFitAllLabs`.
   * - **Berkaitan dengan**: Tombol reset filter di bilah filter dan empty state daftar laboratorium.
   */
  const handleResetFilters = () => {
    setSearchQuery('');
    setFilterMode('all');
    lastFittedSignatureRef.current = '';
    setTimeout(() => {
      handleFitAllLabs();
    }, 80);
  };

  /**
   * Memfokuskan peta ke posisi GPS pengguna saat ini, atau memicu ulang pengambilan lokasi jika belum tersedia.
   * - **Mengurus**: State `userCoords`, `retryToken`, dan pemanggilan `focusPoint`.
   * - **Berkaitan dengan**: Tombol FAB lokasi saya di sudut kanan bawah peta.
   */
  const handleFocusUser = () => {
    if (!userCoords) {
      setRetryToken((prev) => prev + 1);
      return;
    }
    focusPoint(userCoords.latitude, userCoords.longitude);
  };

  /**
   * Menggulirkan tampilan langsung ke bagian panel detail laboratorium yang sedang dipilih.
   * - **Mengurus**: Referensi `pageScrollRef` dan posisi Y bagian detail pada `detailSectionOffsetRef`.
   * - **Berkaitan dengan**: Tombol pintasan detail lab pada baris legenda peta.
   */
  const handleJumpToDetail = () => {
    if (pageScrollRef.current && detailSectionOffsetRef.current > 0) {
      pageScrollRef.current.scrollTo({
        y: Math.max(0, detailSectionOffsetRef.current - 12),
        animated: true,
      });
    }
  };

  /**
   * Memproses pesan JSON yang dikirim dari peta Leaflet (seperti `MAP_READY` dan `SELECT_LAB`).
   * - **Mengurus**: Parsing event bridge serta pembaruan state `mapReady` dan `selectedLabId`.
   * - **Berkaitan dengan**: `handleWebViewMessage`, listener `message` iframe web, dan `scrollToLabCard`.
   */
  const processBridgeMessage = useCallback(
    (rawData: unknown) => {
      try {
        const payload = (
          typeof rawData === 'string' ? JSON.parse(rawData) : rawData
        ) as { type?: string; labId?: string };

        if (payload?.type === 'MAP_READY') {
          setMapReady(true);
          return;
        }

        if (payload?.type === 'SELECT_LAB' && typeof payload.labId === 'string') {
          setSelectedLabId(payload.labId);
          scrollToLabCard(payload.labId);
        }
      } catch {
        // Ignore malformed bridge events
      }
    },
    [scrollToLabCard]
  );

  /**
   * Menangani event pesan masuk dari `WebView` native dan meneruskannya ke pemroses bridge.
   * - **Mengurus**: Ekstraksi `event.nativeEvent.data` dari komponen `NativeWebView`.
   * - **Berkaitan dengan**: `processBridgeMessage` dan komponen `NativeWebView`.
   */
  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    processBridgeMessage(event.nativeEvent.data);
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return undefined;
    }

    const onWindowMessage = (event: MessageEvent) => {
      if (
        webIframeRef.current?.contentWindow &&
        event.source !== (webIframeRef.current.contentWindow as unknown)
      ) {
        return;
      }
      processBridgeMessage(event.data);
    };

    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, [processBridgeMessage]);

  // ==========================================
  // LOADING / EMPTY STATES
  // ==========================================

  if (labsLoading && laboratories.length === 0) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.teal} />
        <Text style={styles.loadingText}>
          Memuat peta dan data laboratorium...
        </Text>
      </View>
    );
  }

  if (laboratories.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <EmptyState
          icon="map-outline"
          title="Belum Ada Titik Laboratorium"
          message="Lokasi laboratorium belum ditambahkan oleh asisten. Peta akan menampilkan posisi lab setelah didaftarkan."
        />
      </View>
    );
  }

  /**
   * Merender satu baris informasi sesi praktikum (sedang berlangsung atau berikutnya) pada panel detail lab.
   * - **Mengurus**: Tampilan UI kartu aktivitas sesi lengkap dengan badge status, mata kuliah, kelas, dan jadwal.
   * - **Berkaitan dengan**: `STATUS_META`, `formatDateID`, `formatTimeRange` dari `studentUtils`, dan `formatDisplayClass`.
   */
  const renderSessionRow = (
    title: string,
    session: Session | null,
    emptyText: string
  ) => {
    if (!session) {
      return (
        <View style={styles.activityBox}>
          <Text style={styles.activityLabel}>{title}</Text>
          <Text style={styles.activityEmpty}>{emptyText}</Text>
        </View>
      );
    }

    const meta = STATUS_META[session.status];
    const dateLabel = formatDateID(session.date) ?? session.date;
    const timeLabel =
      formatTimeRange(session.startTime, session.endTime) ?? session.time;

    return (
      <View style={styles.activityBox}>
        <View style={styles.activityHeader}>
          <Text style={styles.activityLabel}>{title}</Text>

          <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: meta.dot }]} />
            <Text style={[styles.statusText, { color: meta.fg }]}>
              {meta.label}
            </Text>
          </View>
        </View>

        <Text style={styles.courseTitle}>
          {session.courseName} ({session.moduleCode})
        </Text>

        <Text style={styles.sessionMeta}>
          {formatDisplayClass(session.className)} • {dateLabel} • {timeLabel}
        </Text>
      </View>
    );
  };

  const hasActiveFilter = Boolean(searchQuery.trim()) || filterMode !== 'all';
  const filterOptions: {
    key: MapFilterMode;
    label: string;
    count: number;
  }[] = [
    { key: 'all', label: 'Semua Lab', count: counts.total },
    { key: 'active', label: 'Ada Sesi', count: counts.activeCount },
    { key: 'available', label: 'Tersedia', count: counts.availableCount },
    ...(counts.noCoordsCount > 0
      ? [
          {
            key: 'no_coords' as const,
            label: 'Tanpa GPS',
            count: counts.noCoordsCount,
          },
        ]
      : []),
  ];

  /**
   * Mengembalikan label dan palet warna badge status aktivitas laboratorium berdasarkan tag statusnya.
   * - **Mengurus**: Pemetaan `statusTag` (`ongoing`, `upcoming`, `idle`) ke warna dan teks UI.
   * - **Berkaitan dengan**: Daftar kartu laboratorium pada `LaboratoryMapsView` dan token warna `theme`.
   */
  const getStatusPillInfo = (statusTag: 'ongoing' | 'upcoming' | 'idle') => {
    if (statusTag === 'ongoing') {
      return {
        label: 'Sedang Berlangsung',
        bg: colors.successSoft,
        fg: colors.successDark,
        dot: colors.success,
      };
    }
    if (statusTag === 'upcoming') {
      return {
        label: 'Terjadwal',
        bg: colors.warningSoft,
        fg: colors.warningDark,
        dot: colors.warning,
      };
    }
    return {
      label: 'Tersedia',
      bg: colors.tealSoft,
      fg: colors.tealDark,
      dot: colors.teal,
    };
  };

  return (
    <View style={styles.root}>
      <View style={styles.container}>
        {/* Top Header Bar */}
        <View style={styles.topInfoBar}>
          <View style={styles.topTitleWrap}>
            <View style={styles.topBadgeIcon}>
              <Ionicons name="map" size={18} color={colors.teal} />
            </View>
            <View>
              <Text style={styles.topInfoTitle}>Peta Laboratorium</Text>
              <Text style={styles.topInfoSubtitle}>
                {counts.total} Lab • {counts.activeCount} Sesi Berlangsung
              </Text>
            </View>
          </View>

          <View style={styles.liveIndicator}>
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor: userCoords
                    ? colors.success
                    : locationLoading
                    ? colors.warning
                    : colors.neutral,
                },
              ]}
            />
            <Text style={styles.liveText}>
              {userCoords
                ? 'GPS Aktif'
                : Platform.OS === 'web'
                ? 'Mode Peta'
                : 'GPS Stand-by'}
            </Text>
          </View>
        </View>

        {/* Location Warning Banner */}
        {locationError ? (
          <View style={styles.warningBanner}>
            <Ionicons
              name="warning-outline"
              size={16}
              color={colors.warningDark}
            />
            <Text style={styles.warningText} numberOfLines={2}>
              {locationError}
            </Text>
            <View style={styles.warningActions}>
              {canOpenSettings ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void openDeviceSettings();
                  }}
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryBtnText}>Pengaturan</Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => setRetryToken((prev) => prev + 1)}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Coba Lagi</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Search Input + Filter Chips */}
        <View style={styles.searchSection}>
          <View style={styles.searchInputWrap}>
            <Ionicons name="search-outline" size={17} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari nama lab, mata kuliah, atau gedung..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={17}
                  color={colors.textMuted}
                />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterChipsContent}
          >
            {filterOptions.map((option) => {
              const isActive = filterMode === option.key;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  onPress={() => setFilterMode(option.key)}
                  style={[
                    styles.filterChip,
                    isActive ? styles.filterChipActive : null,
                    option.key === 'no_coords' && !isActive
                      ? styles.filterChipWarn
                      : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      isActive ? styles.filterChipTextActive : null,
                      option.key === 'no_coords' && !isActive
                        ? styles.filterChipTextWarn
                        : null,
                    ]}
                  >
                    {option.label} ({option.count})
                  </Text>
                </Pressable>
              );
            })}

            {hasActiveFilter ? (
              <Pressable
                accessibilityRole="button"
                onPress={handleResetFilters}
                style={styles.resetPillBtn}
              >
                <Ionicons
                  name="refresh-outline"
                  size={13}
                  color={colors.accentDark}
                />
                <Text style={styles.resetPillText}>Reset</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>

        {/* Scrollable Body: Interactive Map -> Selected Strip -> All Labs List -> Selected Detail */}
        <ScrollView
          ref={pageScrollRef}
          style={styles.pageScroll}
          contentContainerStyle={styles.pageScrollContent}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          {/* 1. Interactive Map Container */}
          <View
            style={[
              styles.mapCard,
              mapExpanded ? styles.mapCardExpanded : null,
            ]}
          >
            {Platform.OS === 'web' ? (
              React.createElement('iframe', {
                ref: webIframeRef,
                title: 'Peta Interaktif Laboratorium LabSync',
                srcDoc: mapHtml,
                onLoad: () => setMapReady(true),
                style: {
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  display: 'block',
                },
              })
            ) : NativeWebView ? (
              <NativeWebView
                ref={webViewRef}
                originWhitelist={['*']}
                source={{ html: mapHtml }}
                style={styles.webview}
                javaScriptEnabled
                domStorageEnabled
                onMessage={handleWebViewMessage}
                onLoadEnd={() => {
                  setMapReady(true);
                }}
              />
            ) : (
              <View style={styles.fallbackMap}>
                <Ionicons
                  name="map-outline"
                  size={28}
                  color={colors.textMuted}
                />
                <Text style={styles.fallbackText}>
                  Komponen peta belum tersedia di perangkat ini. Anda tetap dapat
                  memilih laboratorium dari daftar di bawah.
                </Text>
              </View>
            )}

            {/* Top-left Map Telemetry Pill */}
            <View style={styles.mapCountPill}>
              <View style={styles.mapCountDot} />
              <Text style={styles.mapCountText}>
                {positionedMarkers.length} Pin di Peta
              </Text>
            </View>

            {/* Top-right Map Size Toggle */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                mapExpanded ? 'Perkecil tampilan peta' : 'Perbesar tampilan peta'
              }
              onPress={() => setMapExpanded((prev) => !prev)}
              style={styles.mapExpandFab}
            >
              <Ionicons
                name={mapExpanded ? 'contract-outline' : 'expand-outline'}
                size={17}
                color={colors.primary}
              />
            </Pressable>

            {/* Bottom-right Map Controls: Fit All & My Location */}
            <View style={styles.mapBottomFabs}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tampilkan semua laboratorium di peta"
                onPress={handleFitAllLabs}
                style={styles.mapFabBtn}
              >
                <Ionicons name="scan-outline" size={17} color={colors.accent} />
                <Text style={styles.mapFabLabel}>Semua Pin</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fokus ke lokasi saya"
                onPress={handleFocusUser}
                style={styles.myLocationFab}
              >
                {locationLoading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons
                    name="locate"
                    size={19}
                    color={userCoords ? colors.tealDark : colors.textMuted}
                  />
                )}
              </Pressable>
            </View>
          </View>

          {/* 2. Legend + Active Quick Strip */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.primaryDark }]} />
              <Text style={styles.legendText}>Dipilih</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
              <Text style={styles.legendText}>Ada Sesi</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.teal }]} />
              <Text style={styles.legendText}>Tersedia</Text>
            </View>
            {selectedLab ? (
              <Pressable
                accessibilityRole="button"
                onPress={handleJumpToDetail}
                style={styles.jumpDetailPill}
              >
                <Text style={styles.jumpDetailText}>
                  Detail: {selectedLab.name}
                </Text>
                <Ionicons
                  name="arrow-down"
                  size={12}
                  color={colors.accentDark}
                />
              </Pressable>
            ) : null}
          </View>

          {/* 3. Interactive Bottom Laboratory List (Clickable & Scrollable) */}
          <View
            style={styles.listSection}
            onLayout={(e) => {
              listSectionOffsetRef.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={styles.sectionHeaderRow}>
              <View>
                <Text style={styles.sectionTitle}>
                  Daftar Laboratorium ({filteredItems.length})
                </Text>
                <Text style={styles.sectionHint}>
                  Ketuk salah satu ruang lab untuk memfokuskan peta & jadwalnya
                </Text>
              </View>
            </View>

            {filteredItems.length === 0 ? (
              <View style={styles.emptyFilteredCard}>
                <Ionicons
                  name="search-outline"
                  size={28}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyFilteredTitle}>
                  Tidak ada laboratorium yang cocok
                </Text>
                <Text style={styles.emptyFilteredMsg}>
                  Coba ubah kata kunci pencarian atau reset filter untuk melihat
                  seluruh {counts.total} laboratorium.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleResetFilters}
                  style={styles.resetCtaBtn}
                >
                  <Ionicons name="refresh" size={15} color={colors.textInverse} />
                  <Text style={styles.resetCtaText}>Reset Pencarian & Filter</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.labCardsColumn}>
                {filteredItems.map((item) => {
                  const { laboratory, hasValidCoordinates, distanceMeters, statusTag, summary } =
                    item;
                  const isSelected = selectedLab?.id === laboratory.id;
                  const pill = getStatusPillInfo(statusTag);
                  const activeCourse =
                    summary.ongoingSession?.courseName ??
                    summary.nextSession?.courseName ??
                    laboratory.courseName;
                  const courseLine = laboratory.courseCode
                    ? `${laboratory.courseCode}${activeCourse ? ` • ${activeCourse}` : ''}`
                    : activeCourse || 'Laboratorium Praktikum';

                  return (
                    <Pressable
                      key={laboratory.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onLayout={(e) => {
                        cardOffsetsRef.current[laboratory.id] =
                          e.nativeEvent.layout.y;
                      }}
                      onPress={() => handleSelectLab(laboratory, true)}
                      style={({ pressed }) => [
                        styles.labListCard,
                        isSelected ? styles.labListCardSelected : null,
                        pressed ? styles.labListCardPressed : null,
                      ]}
                    >
                      <View
                        style={[
                          styles.labCardAccentBar,
                          {
                            backgroundColor: isSelected
                              ? colors.accent
                              : statusTag === 'ongoing'
                              ? colors.success
                              : colors.teal,
                          },
                        ]}
                      />

                      <View style={styles.labListCardBody}>
                        <View style={styles.labListTopRow}>
                          <View style={styles.labNameRow}>
                            <Text style={styles.labCardTitle} numberOfLines={1}>
                              {laboratory.name}
                            </Text>
                            {isSelected ? (
                              <View style={styles.selectedTag}>
                                <Text style={styles.selectedTagText}>Dipilih</Text>
                              </View>
                            ) : null}
                          </View>

                          <View
                            style={[
                              styles.miniStatusPill,
                              { backgroundColor: pill.bg },
                            ]}
                          >
                            <View
                              style={[
                                styles.miniStatusDot,
                                { backgroundColor: pill.dot },
                              ]}
                            />
                            <Text
                              style={[styles.miniStatusText, { color: pill.fg }]}
                            >
                              {pill.label}
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.labCourseSubtitle} numberOfLines={1}>
                          {courseLine}
                        </Text>

                        <View style={styles.labMetaFooter}>
                          <View style={styles.labMetaItem}>
                            <Ionicons
                              name="location-outline"
                              size={13}
                              color={colors.tealDark}
                            />
                            <Text style={styles.labMetaText} numberOfLines={1}>
                              {laboratory.locationName ||
                                laboratory.description ||
                                'Lokasi belum diisi'}
                            </Text>
                          </View>

                          <View style={styles.labChipsRight}>
                            {hasValidCoordinates ? (
                              <View style={styles.distancePill}>
                                <Ionicons
                                  name="navigate-outline"
                                  size={11}
                                  color={colors.accentDark}
                                />
                                <Text style={styles.distancePillText}>
                                  {distanceMeters !== null
                                    ? formatDistanceMeters(distanceMeters)
                                    : `${laboratory.radiusMeters} m`}
                                </Text>
                              </View>
                            ) : (
                              <View style={styles.missingGpsBadge}>
                                <Ionicons
                                  name="alert-circle-outline"
                                  size={11}
                                  color={colors.warningDark}
                                />
                                <Text style={styles.missingGpsText}>
                                  Tanpa GPS
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* 4. Selected Laboratory Rich Detail Panel */}
          {selectedLab ? (
            <View
              style={styles.detailCard}
              onLayout={(e) => {
                detailSectionOffsetRef.current = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.detailHeaderRow}>
                <View style={styles.detailTitleBlock}>
                  <Text style={styles.detailEyebrow}>DETAIL LABORATORIUM</Text>
                  <Text style={styles.detailTitle}>{selectedLab.name}</Text>
                  <Text style={styles.detailDesc}>
                    {selectedLab.courseCode
                      ? `${selectedLab.courseCode}${
                          selectedLab.courseName
                            ? ` • ${selectedLab.courseName}`
                            : ''
                        }`
                      : selectedLab.courseName ||
                        selectedLab.description ||
                        'Ruang praktikum standar geofencing LabSync'}
                  </Text>
                  {selectedLab.locationName ? (
                    <View style={styles.locationInlineRow}>
                      <Ionicons
                        name="business-outline"
                        size={14}
                        color={colors.tealDark}
                      />
                      <Text style={styles.locationInlineText}>
                        {selectedLab.locationName}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {hasValidLabCoordinates(selectedLab) ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleSelectLab(selectedLab, true)}
                    style={styles.focusChipBtn}
                  >
                    <Ionicons
                      name="locate-outline"
                      size={14}
                      color={colors.accentDark}
                    />
                    <Text style={styles.focusChipText}>Fokus Peta</Text>
                  </Pressable>
                ) : (
                  <View style={styles.noCoordsPill}>
                    <Ionicons
                      name="warning-outline"
                      size={13}
                      color={colors.warningDark}
                    />
                    <Text style={styles.noCoordsPillText}>GPS Kosong</Text>
                  </View>
                )}
              </View>

              {/* Colorful Telemetry Metrics */}
              <View style={styles.metricsRow}>
                <View style={[styles.metricBox, { backgroundColor: colors.cyanSoft }]}>
                  <Text style={[styles.metricValue, { color: colors.cyanDark }]}>
                    {selectedLab.radiusMeters || 50} m
                  </Text>
                  <Text style={styles.metricLabel}>Radius Lab</Text>
                </View>

                <View style={[styles.metricBox, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.metricValue, { color: colors.accentDark }]}>
                    {distanceToSelectedLab !== null
                      ? formatDistanceMeters(distanceToSelectedLab)
                      : '-'}
                  </Text>
                  <Text style={styles.metricLabel}>Jarak Anda</Text>
                </View>

                <View style={[styles.metricBox, { backgroundColor: colors.tealSoft }]}>
                  <Text style={[styles.metricValue, { color: colors.tealDark }]}>
                    {selectedLab.studentIds?.length ?? 0}
                  </Text>
                  <Text style={styles.metricLabel}>Praktikan</Text>
                </View>

                <View style={[styles.metricBox, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.metricValue, { color: colors.primary }]}>
                    {selectedLab.assistantIds?.length ?? 0}
                  </Text>
                  <Text style={styles.metricLabel}>Asprak</Text>
                </View>
              </View>

              {/* Coordinate & Grace Banner */}
              <View style={styles.coordBar}>
                <View style={styles.coordItem}>
                  <Ionicons
                    name="compass-outline"
                    size={14}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.coordText}>
                    {formatLabCoordinates(selectedLab)}
                  </Text>
                </View>
                <View style={styles.coordItem}>
                  <Ionicons
                    name="time-outline"
                    size={14}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.coordText}>
                    Grace {selectedLab.gracePeriodMinutes ?? 15} mnt
                  </Text>
                </View>
              </View>

              {renderSessionRow(
                'SEDANG BERLANGSUNG',
                activitySummary?.ongoingSession ?? null,
                'Belum ada sesi praktikum yang sedang dibuka di lab ini.'
              )}

              {renderSessionRow(
                'PRAKTIKUM BERIKUTNYA',
                activitySummary?.nextSession ?? null,
                'Tidak ada jadwal praktikum berikutnya yang terjadwal.'
              )}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
};

export default LaboratoryMapsView;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  loadingRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  topInfoBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  topTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  topBadgeIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: '#99F6E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topInfoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  topInfoSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  warningBanner: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    backgroundColor: colors.warningSoft,
    borderColor: '#FCD34D',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.warningDark,
  },
  warningActions: {
    flexDirection: 'row',
    gap: 6,
  },
  retryBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warningDark,
  },
  searchSection: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 42,
    gap: spacing.xs,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
  },
  filterChipsContent: {
    gap: spacing.xs,
    paddingVertical: 2,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipWarn: {
    backgroundColor: colors.warningSoft,
    borderColor: '#FCD34D',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.primaryText,
  },
  filterChipTextWarn: {
    color: colors.warningDark,
  },
  resetPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  resetPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentDark,
  },
  pageScroll: {
    flex: 1,
  },
  pageScrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: 120,
    gap: spacing.md,
  },
  mapCard: {
    height: 235,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    position: 'relative',
    ...shadows.card,
  },
  mapCardExpanded: {
    height: 330,
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  fallbackMap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  fallbackText: {
    fontSize: 13,
    textAlign: 'center',
    color: colors.textSecondary,
    lineHeight: 19,
  },
  mapCountPill: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  mapCountDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.teal,
  },
  mapCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  mapExpandFab: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapBottomFabs: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  mapFabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  mapFabLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  myLocationFab: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 2,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  jumpDetailPill: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  jumpDetailText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accentDark,
  },
  listSection: {
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  sectionHint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  emptyFilteredCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyFilteredTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyFilteredMsg: {
    fontSize: 13,
    textAlign: 'center',
    color: colors.textSecondary,
    lineHeight: 19,
  },
  resetCtaBtn: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
  },
  resetCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
  },
  labCardsColumn: {
    gap: spacing.sm,
  },
  labListCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    minHeight: 74,
    ...shadows.subtle,
  },
  labListCardSelected: {
    borderColor: colors.accent,
    borderWidth: 1.5,
    backgroundColor: colors.accentSoft,
  },
  labListCardPressed: {
    opacity: 0.88,
  },
  labCardAccentBar: {
    width: 5,
  },
  labListCardBody: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 5,
  },
  labListTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  labNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  labCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  selectedTag: {
    backgroundColor: colors.accent,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  selectedTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textInverse,
  },
  miniStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  miniStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  miniStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  labCourseSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  labMetaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginTop: 2,
  },
  labMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  labMetaText: {
    fontSize: 11,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  labChipsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  distancePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  missingGpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  missingGpsText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warningDark,
  },
  detailCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadows.card,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  detailTitleBlock: {
    flex: 1,
    gap: 3,
  },
  detailEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: colors.tealDark,
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  detailDesc: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  locationInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  locationInlineText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.tealDark,
  },
  focusChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  focusChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentDark,
  },
  noCoordsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  noCoordsPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warningDark,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  metricBox: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    gap: 2,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  coordBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
  },
  coordItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  coordText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  activityBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  activityLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.primary,
  },
  activityEmpty: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  courseTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sessionMeta: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
