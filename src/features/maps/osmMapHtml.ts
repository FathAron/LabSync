/**
 * Menghasilkan dokumen HTML lengkap berisi peta interaktif Leaflet/OpenStreetMap beserta jembatan komunikasi ke WebView/iframe.
 * - **Mengurus**: Markup HTML, gaya CSS pin/tooltip, inisialisasi peta Leaflet, serta skrip global (`updateMapState`, `focusMapPoint`, `fitAllLabs`).
 * - **Berkaitan dengan**: `LaboratoryMapsView` yang menyuntikkan HTML ini ke `WebView` native maupun `iframe` web.
 */
export const buildOsmMapHtml = (
  initialLat: number,
  initialLng: number
): string => {
  const safeLat =
    typeof initialLat === 'number' && Number.isFinite(initialLat)
      ? initialLat
      : -6.973007;
  const safeLng =
    typeof initialLng === 'number' && Number.isFinite(initialLng)
      ? initialLng
      : 107.630432;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
  />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #F5EFEB;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .lab-pin-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
    }
    .lab-pin {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 3px solid #FFFFFF;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.34);
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .lab-pin-ongoing {
      box-shadow: 0 0 0 4px rgba(5, 150, 105, 0.24), 0 3px 10px rgba(5, 150, 105, 0.35);
    }
    .lab-pin-selected {
      width: 24px;
      height: 24px;
      border: 3.5px solid #FFFFFF;
      transform: scale(1.12);
      box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.28), 0 6px 16px rgba(37, 99, 235, 0.45);
    }
    .user-pin {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #2C2718;
      border: 3px solid #FFFFFF;
      box-shadow: 0 0 0 6px rgba(44, 39, 24, 0.24);
    }
    .leaflet-tooltip.lab-tooltip {
      background: #2C2718;
      color: #FFFDF9;
      border: none;
      border-radius: 8px;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 700;
      box-shadow: 0 4px 12px rgba(44, 39, 24, 0.28);
    }
    .leaflet-tooltip-top.lab-tooltip::before {
      border-top-color: #2C2718;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(248, 250, 252, 0.88) !important;
      color: #475569 !important;
      border-top-left-radius: 6px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      function isValidCoord(lat, lng) {
        return (
          typeof lat === 'number' &&
          typeof lng === 'number' &&
          isFinite(lat) &&
          isFinite(lng) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180 &&
          !(lat === 0 && lng === 0)
        );
      }

      function escapeHtml(text) {
        return String(text || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      var map = L.map('map', {
        zoomControl: false,
        attributionControl: true
      }).setView([${safeLat}, ${safeLng}], 16);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      var labLayer = L.layerGroup().addTo(map);
      var userLayer = L.layerGroup().addTo(map);
      var currentBoundsPoints = [];

      function postMessage(payload) {
        var serialized = JSON.stringify(payload);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(serialized);
        }
        if (window.parent && window.parent !== window && window.parent.postMessage) {
          window.parent.postMessage(serialized, '*');
        }
      }

      window.fitAllLabs = function () {
        if (!currentBoundsPoints.length) return;
        if (currentBoundsPoints.length === 1) {
          map.setView(currentBoundsPoints[0], 17, { animate: true });
          return;
        }
        var bounds = L.latLngBounds(currentBoundsPoints);
        map.fitBounds(bounds, {
          padding: [40, 40],
          maxZoom: 17,
          animate: true
        });
      };

      window.focusMapPoint = function (lat, lng, zoom) {
        if (isValidCoord(lat, lng)) {
          map.setView([lat, lng], zoom || 17, { animate: true });
        }
      };

      window.updateMapState = function (state) {
        if (!state) return;

        labLayer.clearLayers();
        var labs = Array.isArray(state.laboratories) ? state.laboratories : [];
        var selectedId = state.selectedLabId || null;
        var nextBoundsPoints = [];

        labs.forEach(function (lab) {
          var markerLat =
            typeof lab.displayLatitude === 'number'
              ? lab.displayLatitude
              : lab.latitude;
          var markerLng =
            typeof lab.displayLongitude === 'number'
              ? lab.displayLongitude
              : lab.longitude;
          var circleLat =
            typeof lab.originalLatitude === 'number'
              ? lab.originalLatitude
              : lab.latitude;
          var circleLng =
            typeof lab.originalLongitude === 'number'
              ? lab.originalLongitude
              : lab.longitude;

          if (!isValidCoord(markerLat, markerLng)) {
            return;
          }

          nextBoundsPoints.push([markerLat, markerLng]);

          var isSelected = lab.id === selectedId;
          var hasOngoing = Boolean(lab.hasOngoing);
          var pinColor = isSelected
            ? '#D94C8F'
            : hasOngoing
            ? '#4E7A55'
            : '#8EB694';

          if (isValidCoord(circleLat, circleLng)) {
            L.circle([circleLat, circleLng], {
              radius:
                typeof lab.radiusMeters === 'number' && lab.radiusMeters > 0
                  ? lab.radiusMeters
                  : 50,
              color: pinColor,
              weight: isSelected ? 2.5 : 1.25,
              fillColor: pinColor,
              fillOpacity: isSelected ? 0.2 : 0.08
            }).addTo(labLayer);
          }

          var classes = ['lab-pin'];
          if (hasOngoing) classes.push('lab-pin-ongoing');
          if (isSelected) classes.push('lab-pin-selected');

          var icon = L.divIcon({
            className: 'lab-pin-wrap',
            html:
              '<div class="' +
              classes.join(' ') +
              '" style="background:' +
              pinColor +
              ';"></div>',
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          });

          var tooltipText =
            escapeHtml(lab.name || 'Lab') +
            (hasOngoing ? ' (Aktif)' : '');

          var marker = L.marker([markerLat, markerLng], {
            icon: icon,
            zIndexOffset: isSelected ? 1000 : hasOngoing ? 450 : 150
          })
            .addTo(labLayer)
            .bindTooltip(tooltipText, {
              className: 'lab-tooltip',
              direction: 'top',
              offset: [0, -14]
            });

          marker.on('click', function () {
            postMessage({ type: 'SELECT_LAB', labId: lab.id });
          });
        });

        currentBoundsPoints = nextBoundsPoints;

        userLayer.clearLayers();
        if (
          state.userCoords &&
          isValidCoord(state.userCoords.latitude, state.userCoords.longitude)
        ) {
          var u = state.userCoords;
          if (typeof u.accuracy === 'number' && u.accuracy > 0) {
            L.circle([u.latitude, u.longitude], {
              radius: Math.min(u.accuracy, 200),
              color: '#474329',
              weight: 1.5,
              fillColor: '#8EB694',
              fillOpacity: 0.16
            }).addTo(userLayer);
          }

          var userIcon = L.divIcon({
            className: '',
            html: '<div class="user-pin"></div>',
            iconSize: [22, 22],
            iconAnchor: [11, 11]
          });

          L.marker([u.latitude, u.longitude], {
            icon: userIcon,
            zIndexOffset: 900
          })
            .addTo(userLayer)
            .bindTooltip('Posisi Anda', {
              className: 'lab-tooltip',
              direction: 'top',
              offset: [0, -10]
            });
        }

        if (state.shouldFitBounds && currentBoundsPoints.length > 0) {
          window.fitAllLabs();
        }
      };

      // Support Web iframe postMessage bridge
      window.addEventListener('message', function (event) {
        try {
          var msg =
            typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          if (!msg || typeof msg.type !== 'string') return;
          if (msg.type === 'UPDATE_MAP_STATE') {
            window.updateMapState(msg.payload);
          } else if (msg.type === 'FOCUS_POINT') {
            window.focusMapPoint(msg.latitude, msg.longitude, msg.zoom);
          } else if (msg.type === 'FIT_ALL_LABS') {
            window.fitAllLabs();
          }
        } catch (err) {
          // Ignore malformed parent postMessage
        }
      });

      postMessage({ type: 'MAP_READY' });
    })();
  </script>
</body>
</html>`;
};
