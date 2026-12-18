import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';

const DEFAULT_CENTER = [31.5204, 74.3587]; // Lahore

function formatShortPrice(price) {
  const n = Number(price);
  if (!Number.isFinite(n)) return 'PKR';
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createPriceMarkerIcon(price, isHighlighted) {
  const bg = isHighlighted ? 'var(--accent)' : 'var(--brand)';
  const border = 'var(--brand-ink)';
  const label = `PKR ${formatShortPrice(price)}`;

  return L.divIcon({
    className: 'smartrent-price-marker-wrapper',
    html: `<div style="display:inline-block;width:max-content;background:${bg};color:var(--brand-ink);border:2px solid ${border};border-radius:999px;padding:3px 9px;font-size:11px;font-weight:700;line-height:1.2;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.25);transform:translate(-50%,-50%);cursor:pointer;">${label}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

function createCenterIcon() {
  return L.divIcon({
    className: 'smartrent-center-marker',
    html: `<div style="width:16px;height:16px;border-radius:50%;background:var(--accent);border:3px solid var(--surface);box-shadow:0 0 0 4px color-mix(in srgb, var(--accent) 30%, transparent);transform:translate(-50%,-50%);"></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

const PropertiesRadiusMap = ({
  properties = [],
  center,
  radiusKm = 5,
  onCenterChange,
  highlightedId,
  className = 'min-h-[280px]',
  hintText = 'Click anywhere on the map to set search center'
}) => {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const clusterGroupRef = useRef(null);
  const circleRef = useRef(null);
  const centerMarkerRef = useRef(null);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;

  // Initialize map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = center ? [center.lat, center.lng] : DEFAULT_CENTER;
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: center ? 12 : 11,
      scrollWheelZoom: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    const clusterGroup = new MarkerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 45,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false
    });
    map.addLayer(clusterGroup);
    clusterGroupRef.current = clusterGroup;

    map.on('click', (e) => {
      onCenterChangeRef.current?.({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6))
      });
    });

    // Delegate "View details" button clicks inside popups
    const handlePopupClick = (e) => {
      const btn = e.target.closest('[data-property-detail-id]');
      if (btn) {
        const id = btn.getAttribute('data-property-detail-id');
        if (id) navigate(`/properties/${id}`);
      }
    };
    containerRef.current.addEventListener('click', handlePopupClick);

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    const containerEl = containerRef.current;
    return () => {
      resizeObserver.disconnect();
      containerEl?.removeEventListener('click', handlePopupClick);
      map.remove();
      mapRef.current = null;
      clusterGroupRef.current = null;
      circleRef.current = null;
      centerMarkerRef.current = null;
    };
  }, [navigate]);

  // Update search center marker + radius circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (circleRef.current) {
      map.removeLayer(circleRef.current);
      circleRef.current = null;
    }
    if (centerMarkerRef.current) {
      map.removeLayer(centerMarkerRef.current);
      centerMarkerRef.current = null;
    }

    if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
      const latLng = [center.lat, center.lng];
      const computedBrand =
        typeof window !== 'undefined'
          ? getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#1A705E'
          : '#1A705E';
      const circle = L.circle(latLng, {
        radius: Number(radiusKm) * 1000,
        color: computedBrand,
        fillColor: computedBrand,
        fillOpacity: 0.12,
        weight: 2
      }).addTo(map);
      circleRef.current = circle;

      const centerMarker = L.marker(latLng, {
        icon: createCenterIcon(),
        interactive: false
      }).addTo(map);
      centerMarkerRef.current = centerMarker;

      map.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 15 });
    }
  }, [center?.lat, center?.lng, radiusKm]);

  // Update property markers with clustering
  useEffect(() => {
    const map = mapRef.current;
    const clusterGroup = clusterGroupRef.current;
    if (!map || !clusterGroup) return;

    clusterGroup.clearLayers();
    const validLatLngs = [];

    properties.forEach((prop) => {
      const coords = prop?.geo?.coordinates;
      if (!Array.isArray(coords) || coords.length !== 2) return;
      const [lng, lat] = coords.map(Number);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      validLatLngs.push([lat, lng]);
      const isHighlighted = highlightedId && prop._id === highlightedId;
      const marker = L.marker([lat, lng], {
        icon: createPriceMarkerIcon(prop.price, isHighlighted)
      });

      const imgSrc = prop.images && prop.images.length > 0 ? prop.images[0] : '';
      const imgBlock = imgSrc
        ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(prop.title)}" style="width:100%;height:105px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />`
        : '';

      const popupHtml = `
        <div style="width:210px;font-family:var(--font-body);">
          ${imgBlock}
          <div style="font-weight:700;font-size:13px;color:var(--ink);margin-bottom:2px;line-height:1.25;">${escapeHtml(prop.title)}</div>
          <div style="font-size:11px;color:var(--ink-soft);margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(prop.location)}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;">
            <span style="font-weight:800;font-size:13px;color:var(--brand);">PKR ${Number(prop.price || 0).toLocaleString()}/mo</span>
            <button type="button" data-property-detail-id="${escapeHtml(prop._id)}" style="background:var(--brand);color:var(--brand-ink);border:none;border-radius:6px;padding:4px 9px;font-size:11px;font-weight:600;cursor:pointer;">View details</button>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 230, minWidth: 210 });
      clusterGroup.addLayer(marker);
    });

    // If no search center is active, fit bounds to available markers
    if (!center && validLatLngs.length > 0) {
      const bounds = L.latLngBounds(validLatLngs);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [properties, highlightedId, center]);

  return (
    <div className="relative z-0 isolate w-full">
      <div
        ref={containerRef}
        className={`w-full rounded-xl overflow-hidden border ${className}`}
        style={{ borderColor: 'var(--border)' }}
      />
      {hintText && (
        <div
          className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] px-2.5 py-1 rounded-md text-[11px] font-medium border"
          style={{ background: 'var(--surface)', color: 'var(--ink)', borderColor: 'var(--border)' }}
        >
          {hintText}
        </div>
      )}
    </div>
  );
};

export default PropertiesRadiusMap;
