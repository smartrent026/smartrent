import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, Crosshair, MapPin, Loader2 } from 'lucide-react';
import { searchAddress, reverseGeocode } from '../utils/geocoding';

const DEFAULT_CENTER = [31.5204, 74.3587]; // Lahore

function isValidCoord(v) {
  return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
}

function createPinIcon() {
  return L.divIcon({
    className: 'smartrent-pin-icon',
    html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#8b5a2b;border:3px solid #fffaf1;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#fffaf1;transform:rotate(45deg);"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28]
  });
}

const LocationPickerMap = ({ lat, lng, onChange }) => {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const skipNextSearchRef = useRef(false);
  const abortControllerRef = useRef(null);

  const hasCoords = isValidCoord(lat) && isValidCoord(lng);

  const placeOrMoveMarker = (newLat, newLng, pan = true) => {
    const map = mapRef.current;
    if (!map) return;

    if (!markerRef.current) {
      const marker = L.marker([newLat, newLng], {
        draggable: true,
        icon: createPinIcon()
      }).addTo(map);

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        const addr = await reverseGeocode(pos.lat, pos.lng);
        onChangeRef.current?.({
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
          address: addr || undefined
        });
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([newLat, newLng]);
    }

    if (pan) {
      map.setView([newLat, newLng], Math.max(map.getZoom(), 15), { animate: true });
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialCenter = hasCoords ? [Number(lat), Number(lng)] : DEFAULT_CENTER;
    const initialZoom = hasCoords ? 15 : 12;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      scrollWheelZoom: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    map.on('click', async (e) => {
      const clickedLat = Number(e.latlng.lat.toFixed(6));
      const clickedLng = Number(e.latlng.lng.toFixed(6));
      placeOrMoveMarker(clickedLat, clickedLng, false);
      const addr = await reverseGeocode(clickedLat, clickedLng);
      onChangeRef.current?.({
        lat: clickedLat,
        lng: clickedLng,
        address: addr || undefined
      });
    });

    mapRef.current = map;

    if (hasCoords) {
      placeOrMoveMarker(Number(lat), Number(lng), false);
    }

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync external lat/lng updates (e.g. when EditProperty finishes loading)
  useEffect(() => {
    if (hasCoords && mapRef.current) {
      placeOrMoveMarker(Number(lat), Number(lng), true);
    }
  }, [lat, lng]);

  // Debounced address search
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const q = searchQuery.trim();
    if (q.length < 3) {
      setResults([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setSearching(true);
      try {
        const found = await searchAddress(q, 5, controller.signal);
        if (!controller.signal.aborted) {
          setResults(found);
          setShowDropdown(found.length > 0);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [searchQuery]);

  const handleManualSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSearching(true);
    try {
      const found = await searchAddress(q, 5, controller.signal);
      if (!controller.signal.aborted) {
        setResults(found);
        setShowDropdown(found.length > 0);
        if (found.length > 0) {
          handleSelectResult(found[0]);
        }
      }
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  const handleSelectResult = (item) => {
    const newLat = Number(item.lat.toFixed(6));
    const newLng = Number(item.lng.toFixed(6));
    skipNextSearchRef.current = true;
    placeOrMoveMarker(newLat, newLng, true);
    setSearchQuery(item.label);
    setShowDropdown(false);
    setSearching(false);
    onChange?.({
      lat: newLat,
      lng: newLng,
      address: item.label
    });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const newLat = Number(pos.coords.latitude.toFixed(6));
        const newLng = Number(pos.coords.longitude.toFixed(6));
        placeOrMoveMarker(newLat, newLng, true);
        const addr = await reverseGeocode(newLat, newLng);
        onChange?.({
          lat: newLat,
          lng: newLng,
          address: addr || undefined
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => results.length > 0 && setShowDropdown(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleManualSearch();
                }
              }}
              placeholder="Search address or area on map (e.g. Gulberg III, Lahore)"
              className="input pl-9 pr-8 text-sm"
            />
            {searching && (
              <Loader2 className="w-4 h-4 animate-spin absolute right-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--brand)' }} />
            )}
          </div>
          <button
            type="button"
            onClick={handleManualSearch}
            className="btn btn-secondary btn-sm px-3"
          >
            Find
          </button>
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            title="Use my current location"
            className="btn btn-secondary btn-sm px-3 flex items-center gap-1.5"
          >
            {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            <span className="hidden sm:inline">My location</span>
          </button>
        </div>

        {showDropdown && results.length > 0 && (
          <ul
            className="absolute z-[1000] left-0 right-0 mt-1 rounded-xl border shadow-lg max-h-52 overflow-y-auto"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            {results.map((item, idx) => (
              <li key={`${item.lat}-${item.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelectResult(item)}
                  className="w-full text-left px-3 py-2 text-xs flex items-start gap-2 hover:opacity-80 border-b last:border-b-0"
                  style={{ borderColor: 'var(--border-soft)', color: 'var(--ink)' }}
                >
                  <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        ref={mapContainerRef}
        className="w-full h-64 rounded-xl overflow-hidden border"
        style={{ borderColor: 'var(--border)' }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--ink-faint)' }}>
        <span>Click on the map or drag the pin to set exact property coordinates.</span>
        {hasCoords ? (
          <span className="font-mono font-semibold" style={{ color: 'var(--brand-strong)' }}>
            Pin: {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}
          </span>
        ) : (
          <span>No pin placed yet</span>
        )}
      </div>
    </div>
  );
};

export default LocationPickerMap;

