import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  WebView as WebViewType,
  WebViewMessageEvent,
  WebViewProps,
} from 'react-native-webview';

import { hasValidGeoCoordinates } from '../../maps/mapFilterUtils';
import { buildOsmMapHtml } from '../../maps/osmMapHtml';
import { colors, radius, spacing } from '../../../styles/theme';

type WebViewComponent = React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewType> }
>;

/**
 * Memuat komponen `WebView` dari `react-native-webview` secara dinamis khusus platform native.
 * - Tugas: Menghindari error import modul native saat aplikasi dijalankan di platform web.
 * - Mengurus: Resolusi komponen `WebView` pada runtime Android/iOS.
 * - Berkaitan dengan: `LabGeofenceMapPreview` dan library `react-native-webview`.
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

interface LabGeofenceMapPreviewProps {
  name: string;
  latitudeText: string;
  longitudeText: string;
  radiusText: string;
}

/**
 * Pratinjau mini peta OSM untuk membantu Aslab memverifikasi pin lokasi dan lingkaran radius geofencing lab.
 * - Tugas: Merender peta interaktif (iframe di web / WebView di native) dan menyinkronkan titik koordinat serta radius secara realtime.
 * - Mengurus: State `mapReady`, referensi `webViewRef`/`webIframeRef`, serta validasi koordinat via `hasValidGeoCoordinates`.
 * - Berkaitan dengan: `LaboratoryManagementModal`, `osmMapHtml`, dan `mapFilterUtils`.
 */
const LabGeofenceMapPreview: React.FC<LabGeofenceMapPreviewProps> = ({
  name,
  latitudeText,
  longitudeText,
  radiusText,
}) => {
  const lat = Number(String(latitudeText || '').trim().replace(',', '.'));
  const lng = Number(String(longitudeText || '').trim().replace(',', '.'));
  const parsedRadius = Number(String(radiusText || '').trim().replace(',', '.'));
  const safeRadius =
    Number.isFinite(parsedRadius) && parsedRadius > 0 ? Math.round(parsedRadius) : 50;
  const coordsValid = hasValidGeoCoordinates(lat, lng);

  const webViewRef = useRef<WebViewType | null>(null);
  const webIframeRef = useRef<{
    contentWindow?: { postMessage?: (data: string, target: string) => void } | null;
  } | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const mapHtml = useMemo(
    () => buildOsmMapHtml(coordsValid ? lat : -6.973007, coordsValid ? lng : 107.630432),
    // Rebuild hanya saat pertama kali validasi peta dibuka agar tidak berkedip saat radius diketik
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coordsValid]
  );

  useEffect(() => {
    if (!coordsValid || !mapReady) return;

    const payload = {
      laboratories: [
        {
          id: 'preview-lab',
          name: String(name || '').trim() || 'Lokasi Laboratorium',
          latitude: lat,
          longitude: lng,
          radiusMeters: safeRadius,
          hasOngoing: true,
        },
      ],
      selectedLabId: 'preview-lab',
      shouldFitBounds: false,
    };

    if (Platform.OS === 'web') {
      webIframeRef.current?.contentWindow?.postMessage?.(
        JSON.stringify({ type: 'UPDATE_MAP_STATE', payload }),
        '*'
      );
      webIframeRef.current?.contentWindow?.postMessage?.(
        JSON.stringify({ type: 'FOCUS_POINT', latitude: lat, longitude: lng, zoom: 17 }),
        '*'
      );
      return;
    }

    if (webViewRef.current) {
      const stateJson = JSON.stringify(payload);
      webViewRef.current.injectJavaScript(
        `window.updateMapState && window.updateMapState(${stateJson}); window.focusMapPoint && window.focusMapPoint(${lat}, ${lng}, 17); true;`
      );
    }
  }, [coordsValid, lat, lng, mapReady, name, safeRadius]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onMessage = (event: MessageEvent) => {
      try {
        const parsed =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (parsed?.type === 'MAP_READY') {
          setMapReady(true);
        }
      } catch {
        // Abaikan payload non-JSON
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!coordsValid) {
    return (
      <View style={styles.placeholderBox}>
        <Ionicons name="map-outline" size={18} color={colors.textMuted} />
        <Text style={styles.placeholderText}>
          Isi Latitude & Longitude valid untuk melihat pratinjau titik & radius geofencing lab.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons name="locate" size={14} color={colors.primary} />
          <Text style={styles.headerTitle}>Pratinjau Geofence ({safeRadius} m)</Text>
        </View>
        <Text style={styles.coordsCaption}>
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </Text>
      </View>

      <View style={styles.mapFrame}>
        {Platform.OS === 'web' ? (
          React.createElement('iframe', {
            ref: webIframeRef,
            title: 'Pratinjau Lokasi Lab',
            srcDoc: mapHtml,
            style: { width: '100%', height: '100%', border: 'none' },
          })
        ) : NativeWebView ? (
          <NativeWebView
            ref={webViewRef}
            source={{ html: mapHtml }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            onMessage={(event: WebViewMessageEvent) => {
              try {
                const msg = JSON.parse(event.nativeEvent.data);
                if (msg?.type === 'MAP_READY') {
                  setMapReady(true);
                }
              } catch {
                // Abaikan
              }
            }}
            style={styles.webView}
          />
        ) : (
          <View style={styles.placeholderBox}>
            <Text style={styles.placeholderText}>
              Pratinjau peta memerlukan modul WebView. Koordinat tetap tersimpan dengan radius {safeRadius}m.
            </Text>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headerTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.text,
  },
  coordsCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
  },
  mapFrame: {
    height: 165,
    width: '100%',
    backgroundColor: '#EEF2F6',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  placeholderBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  placeholderText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
  },
});

export default LabGeofenceMapPreview;
