import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, MapPin } from 'lucide-react';

function createPinIcon() {
  return L.divIcon({
    className: 'smartrent-pin-icon',
    html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#8b5a2b;border:3px solid #fffaf1;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#fffaf1;transform:rotate(45deg);"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28]
  });
}

const PropertyMiniMap = ({ lat, lng, title, location }) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  const hasCoords =
    lat !== null &&
    lat !== undefined &&
    lat !== '' &&
    lng !== null &&
    lng !== undefined &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng));

  useEffect(() => {
    if (!hasCoords || !containerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const pos = [Number(lat), Number(lng)];
    const map = L.map(containerRef.current, {
      center: pos,
      zoom: 15,
      scrollWheelZoom: false
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    const marker = L.marker(pos, { icon: createPinIcon() }).addTo(map);
    if (title || location) {
      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;font-size:12px;"><strong>${title || 'Property'}</strong><br/><span>${location || ''}</span></div>`
      );
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [lat, lng, title, location, hasCoords]);

  if (!hasCoords) {
    return (
      <div
        className="surface p-5 flex items-center justify-between gap-3 text-sm"
        style={{ color: 'var(--ink-soft)' }}
      >
        <div className="flex items-center gap-2.5">
          <MapPin className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--brand)' }} />
          <span>Exact map pin not set for this listing yet ({location}).</span>
        </div>
      </div>
    );
  }

  return (
    <div className="surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4" style={{ color: 'var(--brand)' }} />
          <h3 className="text-sm font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            Location & neighborhood
          </h3>
        </div>
        <a
          href={`https://www.google.com/maps?q=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-semibold flex items-center gap-1 hover:underline"
          style={{ color: 'var(--brand)' }}
        >
          Open in Google Maps <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div
        ref={containerRef}
        className="w-full h-64 rounded-xl overflow-hidden border"
        style={{ borderColor: 'var(--border)' }}
      />
    </div>
  );
};

export default PropertyMiniMap;

