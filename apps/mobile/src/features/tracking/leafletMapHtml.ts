export interface MapCoordPoint {
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
}

export interface LeafletTrackingState {
  restaurantCoords: MapCoordPoint | null;
  destinationCoords: MapCoordPoint | null;
  driverLocation: {
    latitude: number;
    longitude: number;
    recorded_at?: string | null;
  } | null;
  driverLabel: string;
}

export interface LiveMapBadgeMeta {
  backgroundColor: string;
  text: string;
  headline: string;
}

export function buildLiveMapBadgeMeta(params: {
  orderStatus?: string;
  etaMinutes?: number | null;
  statusMessage: string;
}): LiveMapBadgeMeta {
  if (params.orderStatus === 'out_for_delivery') {
    const etaText =
      typeof params.etaMinutes === 'number' && params.etaMinutes > 0
        ? `Arriving in ${params.etaMinutes} min`
        : 'On the way';
    return {
      backgroundColor: '#0F8A3B',
      text: etaText,
      headline: 'Your order is on the way',
    };
  }

  if (params.orderStatus === 'delivered') {
    return {
      backgroundColor: '#16794C',
      text: 'Delivered',
      headline: 'Order delivered',
    };
  }

  if (
    params.orderStatus === 'cancelled' ||
    params.orderStatus === 'rejected' ||
    params.orderStatus === 'payment_failed'
  ) {
    return {
      backgroundColor: '#B91C1C',
      text:
        params.orderStatus === 'rejected'
          ? 'Rejected'
          : params.orderStatus === 'cancelled'
            ? 'Cancelled'
            : 'Payment Failed',
      headline:
        params.orderStatus === 'rejected'
          ? 'Order rejected'
          : params.orderStatus === 'cancelled'
            ? 'Order cancelled'
            : 'Payment failed',
    };
  }

  const headline =
    params.orderStatus === 'ready_for_pickup'
      ? 'Ready for pickup'
      : params.orderStatus === 'preparing'
        ? 'Preparing your order'
        : params.orderStatus === 'accepted'
          ? 'Kitchen accepted your order'
          : 'Order received';

  return {
    backgroundColor: '#241E1B',
    text: headline,
    headline,
  };
}

export function buildOpenStreetMapDirectionsUrl(params: {
  from?: MapCoordPoint | null;
  to?: MapCoordPoint | null;
}): string | null {
  if (params.from && params.to) {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${params.from.latitude}%2C${params.from.longitude}%3B${params.to.latitude}%2C${params.to.longitude}`;
  }
  const single = params.from ?? params.to;
  if (single) {
    return `https://www.openstreetmap.org/?mlat=${single.latitude}&mlon=${single.longitude}#map=15/${single.latitude}/${single.longitude}`;
  }
  return null;
}

export function escapeMapHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatRelativePingAge(iso: string | null | undefined): string {
  if (!iso) return 'Live GPS';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Live GPS';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  return `${mins}m ago`;
}

export function buildLeafletStatePayload(state: LeafletTrackingState) {
  return {
    restaurantCoords: state.restaurantCoords
      ? {
          latitude: state.restaurantCoords.latitude,
          longitude: state.restaurantCoords.longitude,
          title: escapeMapHtml(state.restaurantCoords.title || 'Kitchen'),
        }
      : null,
    destinationCoords: state.destinationCoords
      ? {
          latitude: state.destinationCoords.latitude,
          longitude: state.destinationCoords.longitude,
          title: escapeMapHtml(state.destinationCoords.title || 'Home'),
          subtitle: escapeMapHtml(state.destinationCoords.subtitle || ''),
        }
      : null,
    driverLocation: state.driverLocation
      ? {
          latitude: state.driverLocation.latitude,
          longitude: state.driverLocation.longitude,
          ageLabel: escapeMapHtml(formatRelativePingAge(state.driverLocation.recorded_at)),
        }
      : null,
    driverLabel: escapeMapHtml(state.driverLabel || 'Rider'),
  };
}

/**
 * Generates a self-contained, zero-API-key Leaflet map HTML document with soft pastel
 * OpenStreetMap street styling, Kitchen & Home pins, pulsing scooter rider halo with
 * smooth movement transitions, recenter support, and emerald OSRM driving route.
 */
export function buildLeafletTrackingHtml(initialState: LeafletTrackingState): string {
  const safeInitialJson = JSON.stringify(buildLeafletStatePayload(initialState)).replace(
    /<\//g,
    '<\\/',
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    crossorigin=""
  />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #F4F5F2;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
    }
    .leaflet-tile-pane {
      filter: saturate(0.52) contrast(0.78) brightness(1.14);
    }
    /* Keep bottom-left attribution clear of overlapping rounded sheet */
    .leaflet-bottom {
      bottom: 24px !important;
    }
    .cw-store-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      pointer-events: none;
    }
    .cw-store-pill {
      margin-top: 2px;
      background: rgba(20, 24, 31, 0.90);
      color: #FFFFFF;
      font-size: 9.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      white-space: nowrap;
      max-width: 130px;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.20);
    }
    .cw-teardrop {
      width: 34px;
      height: 42px;
      filter: drop-shadow(0 4px 8px rgba(0,0,0,0.28));
    }
    .cw-home-wrap {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      pointer-events: none;
    }
    .cw-home-card {
      background: #FFFFFF;
      border-radius: 10px;
      padding: 7px 11px;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16);
      border: 1px solid rgba(15, 23, 42, 0.06);
      max-width: 180px;
    }
    .cw-home-title {
      font-size: 11px;
      font-weight: 800;
      color: #111827;
      line-height: 1.25;
      margin-bottom: 2px;
    }
    .cw-home-sub {
      font-size: 10px;
      font-weight: 500;
      color: #4B5563;
      line-height: 1.3;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .cw-rider-marker-icon {
      transition: transform 0.85s linear;
    }
    .cw-rider-wrap {
      position: relative;
      width: 60px;
      height: 60px;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    .cw-rider-pulse {
      position: absolute;
      width: 56px;
      height: 56px;
      border-radius: 999px;
      background: rgba(15, 138, 59, 0.24);
      animation: cwRiderPulse 2s ease-out infinite;
    }
    @keyframes cwRiderPulse {
      0% { transform: scale(0.75); opacity: 0.9; }
      75% { transform: scale(1.18); opacity: 0.15; }
      100% { transform: scale(1.22); opacity: 0; }
    }
    .cw-rider-core {
      position: relative;
      width: 34px;
      height: 34px;
      border-radius: 999px;
      background: #FFFFFF;
      border: 2.5px solid #0F8A3B;
      box-shadow: 0 4px 12px rgba(0,0,0,0.24);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .leaflet-control-attribution {
      font-size: 8px !important;
      background: rgba(255,255,255,0.72) !important;
      padding: 1px 6px !important;
      border-radius: 4px !important;
      margin-left: 8px !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""></script>
  <script>
    (function () {
      var initial = ${safeInitialJson};
      var fallbackPoint =
        initial.driverLocation ||
        initial.destinationCoords ||
        initial.restaurantCoords ||
        { latitude: 19.076, longitude: 72.8777 };

      var map = L.map('map', {
        zoomControl: false,
        attributionControl: false
      }).setView([fallbackPoint.latitude, fallbackPoint.longitude], 15);

      L.control.attribution({ position: 'bottomleft', prefix: '' })
        .addAttribution('&copy; OpenStreetMap')
        .addTo(map);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      }).addTo(map);

      var kitchenMarker = null;
      var homeMarker = null;
      var riderMarker = null;
      var activeHalo = null;
      var activeLine = null;
      var traveledHalo = null;
      var traveledLine = null;
      var lastActiveKey = '';
      var lastTraveledKey = '';
      var lastBounds = [];
      var hasFitOnce = false;
      var userPanned = false;

      map.on('dragstart zoomstart', function (ev) {
        if (ev && ev.originalEvent) userPanned = true;
      });

      function storePinIcon(title) {
        var safeTitle = title || 'Kitchen';
        return L.divIcon({
          className: '',
          iconSize: [120, 62],
          iconAnchor: [60, 42],
          html:
            '<div class="cw-store-wrap">' +
              '<svg class="cw-teardrop" viewBox="0 0 36 44" fill="none">' +
                '<path d="M18 1C8.611 1 1 8.611 1 18c0 12.1 17 25 17 25s17-12.9 17-25C35 8.611 27.389 1 18 1Z" fill="#14181F" stroke="#FFFFFF" stroke-width="2"/>' +
                '<path d="M12.5 14h11l1 3.5a2 2 0 0 1-2 2 2 2 0 0 1-2-1.5 2 2 0 0 1-2 1.5 2 2 0 0 1-2-1.5 2 2 0 0 1-2 1.5 2 2 0 0 1-2-2l1-3.5Zm1 5.5V24h9v-4.5" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
              '</svg>' +
              '<div class="cw-store-pill">' + safeTitle + '</div>' +
            '</div>'
        });
      }

      function homePinIcon(title, subtitle) {
        var subHtml = subtitle ? '<div class="cw-home-sub">' + subtitle + '</div>' : '';
        return L.divIcon({
          className: '',
          iconSize: [220, 56],
          iconAnchor: [200, 42],
          html:
            '<div class="cw-home-wrap">' +
              '<div class="cw-home-card">' +
                '<div class="cw-home-title">' + (title || 'Home') + '</div>' +
                subHtml +
              '</div>' +
              '<svg class="cw-teardrop" viewBox="0 0 36 44" fill="none">' +
                '<path d="M18 1C8.611 1 1 8.611 1 18c0 12.1 17 25 17 25s17-12.9 17-25C35 8.611 27.389 1 18 1Z" fill="#14181F" stroke="#FFFFFF" stroke-width="2"/>' +
                '<path d="M12 18.5 18 13l6 5.5V24h-4v-3.5h-4V24h-4v-5.5Z" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
              '</svg>' +
            '</div>'
        });
      }

      function riderScooterIcon() {
        return L.divIcon({
          className: 'cw-rider-marker-icon',
          iconSize: [60, 60],
          iconAnchor: [30, 30],
          html:
            '<div class="cw-rider-wrap">' +
              '<div class="cw-rider-pulse"></div>' +
              '<div class="cw-rider-core">' +
                '<svg width="20" height="20" viewBox="0 0 24 24" fill="none">' +
                  '<circle cx="18" cy="17" r="3" stroke="#14181F" stroke-width="2"/>' +
                  '<circle cx="6" cy="17" r="3" stroke="#14181F" stroke-width="2"/>' +
                  '<path d="M9 17h4l3-6h-3l-1-3H9" stroke="#EAB308" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
                  '<path d="M5 12h4l2 5" stroke="#DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
                '</svg>' +
              '</div>' +
            '</div>'
        });
      }

      function clearTraveled() {
        if (traveledHalo) map.removeLayer(traveledHalo);
        if (traveledLine) map.removeLayer(traveledLine);
        traveledHalo = null;
        traveledLine = null;
      }

      function clearActive() {
        if (activeHalo) map.removeLayer(activeHalo);
        if (activeLine) map.removeLayer(activeLine);
        activeHalo = null;
        activeLine = null;
      }

      function drawTraveled(latLngs) {
        clearTraveled();
        if (!latLngs || latLngs.length < 2) return;
        traveledHalo = L.polyline(latLngs, {
          color: '#CBD5E1',
          weight: 7,
          opacity: 0.75,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);
        traveledLine = L.polyline(latLngs, {
          color: '#FFFFFF',
          weight: 3.5,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);
      }

      function drawActive(latLngs, isDashed) {
        clearActive();
        if (!latLngs || latLngs.length < 2) return;
        activeHalo = L.polyline(latLngs, {
          color: '#FFFFFF',
          weight: 8.5,
          opacity: 0.92,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);
        activeLine = L.polyline(latLngs, {
          color: '#0F8A3B',
          weight: 5.5,
          opacity: 0.96,
          dashArray: isDashed ? '6 7' : null,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(map);
      }

      function fetchOsrm(fromCoord, toCoord, onCoords) {
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 3500) : null;
        var url =
          'https://router.project-osrm.org/route/v1/driving/' +
          fromCoord.longitude + ',' + fromCoord.latitude + ';' +
          toCoord.longitude + ',' + toCoord.latitude +
          '?overview=full&geometries=geojson';

        fetch(url, controller ? { signal: controller.signal } : undefined)
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (timer) clearTimeout(timer);
            var coords = data && data.routes && data.routes[0] && data.routes[0].geometry && data.routes[0].geometry.coordinates;
            if (Array.isArray(coords) && coords.length >= 2) {
              onCoords(coords.map(function (c) { return [c[1], c[0]]; }));
            }
          })
          .catch(function () {
            if (timer) clearTimeout(timer);
          });
      }

      function updateRoutes(state) {
        if (state.restaurantCoords && state.driverLocation && state.destinationCoords) {
          var tKey =
            state.restaurantCoords.latitude.toFixed(4) + ',' + state.restaurantCoords.longitude.toFixed(4) + '->' +
            state.driverLocation.latitude.toFixed(4) + ',' + state.driverLocation.longitude.toFixed(4);
          if (tKey !== lastTraveledKey) {
            lastTraveledKey = tKey;
            drawTraveled([
              [state.restaurantCoords.latitude, state.restaurantCoords.longitude],
              [state.driverLocation.latitude, state.driverLocation.longitude]
            ]);
            fetchOsrm(state.restaurantCoords, state.driverLocation, function (pts) {
              if (tKey === lastTraveledKey) drawTraveled(pts);
            });
          }
        } else {
          lastTraveledKey = '';
          clearTraveled();
        }

        var activeFrom = state.driverLocation || state.restaurantCoords;
        if (activeFrom && state.destinationCoords) {
          var aKey =
            activeFrom.latitude.toFixed(4) + ',' + activeFrom.longitude.toFixed(4) + '->' +
            state.destinationCoords.latitude.toFixed(4) + ',' + state.destinationCoords.longitude.toFixed(4);
          if (aKey !== lastActiveKey) {
            lastActiveKey = aKey;
            drawActive(
              [
                [activeFrom.latitude, activeFrom.longitude],
                [state.destinationCoords.latitude, state.destinationCoords.longitude]
              ],
              true
            );
            fetchOsrm(activeFrom, state.destinationCoords, function (pts) {
              if (aKey === lastActiveKey) drawActive(pts, false);
            });
          }
        } else {
          lastActiveKey = '';
          clearActive();
        }
      }

      function fitToCurrentBounds(animate) {
        if (lastBounds.length >= 2) {
          map.fitBounds(lastBounds, {
            paddingTopLeft: [58, 50],
            paddingBottomRight: [54, 72],
            maxZoom: 15,
            animate: Boolean(animate)
          });
        } else if (lastBounds.length === 1) {
          map.setView(lastBounds[0], 15, { animate: Boolean(animate) });
        }
      }

      window.recenterMap = function () {
        userPanned = false;
        fitToCurrentBounds(true);
      };

      window.updateMapState = function (state) {
        if (!state) return;
        var bounds = [];

        if (state.restaurantCoords) {
          var rPos = [state.restaurantCoords.latitude, state.restaurantCoords.longitude];
          bounds.push(rPos);
          var sIcon = storePinIcon(state.restaurantCoords.title || 'Kitchen');
          if (!kitchenMarker) {
            kitchenMarker = L.marker(rPos, { icon: sIcon, zIndexOffset: 100 }).addTo(map);
          } else {
            kitchenMarker.setLatLng(rPos);
            kitchenMarker.setIcon(sIcon);
          }
        } else if (kitchenMarker) {
          map.removeLayer(kitchenMarker);
          kitchenMarker = null;
        }

        if (state.destinationCoords) {
          var dPos = [state.destinationCoords.latitude, state.destinationCoords.longitude];
          bounds.push(dPos);
          var hIcon = homePinIcon(
            state.destinationCoords.title || 'Home',
            state.destinationCoords.subtitle || ''
          );
          if (!homeMarker) {
            homeMarker = L.marker(dPos, { icon: hIcon, zIndexOffset: 200 }).addTo(map);
          } else {
            homeMarker.setLatLng(dPos);
            homeMarker.setIcon(hIcon);
          }
        } else if (homeMarker) {
          map.removeLayer(homeMarker);
          homeMarker = null;
        }

        if (state.driverLocation) {
          var drvPos = [state.driverLocation.latitude, state.driverLocation.longitude];
          bounds.push(drvPos);
          if (!riderMarker) {
            riderMarker = L.marker(drvPos, { icon: riderScooterIcon(), zIndexOffset: 500 }).addTo(map);
          } else {
            riderMarker.setLatLng(drvPos);
          }
        } else if (riderMarker) {
          map.removeLayer(riderMarker);
          riderMarker = null;
        }

        lastBounds = bounds;
        updateRoutes(state);

        if (!userPanned) {
          fitToCurrentBounds(hasFitOnce);
          hasFitOnce = true;
        }
      };

      window.addEventListener('message', function (ev) {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'CW_MAP_UPDATE') {
          window.updateMapState(ev.data.payload);
        } else if (ev.data.type === 'CW_MAP_RECENTER') {
          window.recenterMap();
        }
      });

      window.updateMapState(initial);
    })();
  </script>
</body>
</html>`;
}
