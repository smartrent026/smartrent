const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

// Pakistan center & bounding box for accurate local bias
const PK_CENTER = { lat: 30.3753, lng: 69.3451 };

function formatPhotonFeature(feature) {
  const props = feature?.properties || {};
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;

  const parts = [
    props.name,
    props.street,
    props.district || props.suburb,
    props.city || props.town || props.village,
    props.state,
    props.country
  ].filter(Boolean);

  const uniqueParts = parts.filter((val, idx) => idx === 0 || val !== parts[idx - 1]);

  return {
    label: uniqueParts.join(', ') || `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`,
    lat: Number(coords[1]),
    lng: Number(coords[0])
  };
}

function combineSignals(externalSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal]);
  }
  return externalSignal;
}

async function queryPhoton(q, limit, signal) {
  const url =
    `${PHOTON_SEARCH_URL}?q=${encodeURIComponent(q)}&limit=${limit}&lang=en` +
    `&lat=${PK_CENTER.lat}&lon=${PK_CENTER.lng}`;
  const res = await fetch(url, { signal: combineSignals(signal, 4000) });
  if (!res.ok) return [];
  const data = await res.json();
  const features = Array.isArray(data?.features) ? data.features : [];
  return features.map(formatPhotonFeature).filter(Boolean);
}

async function queryNominatim(q, limit, signal, countryCodes = 'pk') {
  const ccParam = countryCodes ? `&countrycodes=${countryCodes}` : '';
  const url = `${NOMINATIM_SEARCH_URL}?format=json&limit=${limit}&q=${encodeURIComponent(q)}${ccParam}`;
  const res = await fetch(url, {
    headers: { 'Accept-Language': 'en' },
    signal: combineSignals(signal, 4500)
  });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => ({
      label: item.display_name,
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon)
    }))
    .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
}

function deduplicateResults(items, limit) {
  const seen = [];
  for (const item of items) {
    const isDup = seen.some(
      (s) => Math.abs(s.lat - item.lat) < 0.0015 && Math.abs(s.lng - item.lng) < 0.0015
    );
    if (!isDup) {
      seen.push(item);
      if (seen.length >= limit) break;
    }
  }
  return seen;
}

/**
 * Search addresses/areas fast and accurately using Nominatim (PK-biased) + Photon in parallel.
 * Returns [{ label, lat, lng }]
 */
export async function searchAddress(query, limit = 5, signal) {
  const q = String(query || '').trim();
  if (!q || q.length < 2) return [];

  // Query Nominatim (Pakistan-focused) and Photon (PK-biased) in parallel
  const [nomRes, phoRes] = await Promise.allSettled([
    queryNominatim(q, limit, signal, 'pk'),
    queryPhoton(q, limit, signal)
  ]);

  const nomList = nomRes.status === 'fulfilled' ? nomRes.value : [];
  const phoList = phoRes.status === 'fulfilled' ? phoRes.value : [];

  const combined = deduplicateResults([...nomList, ...phoList], limit);
  if (combined.length > 0) return combined;

  if (signal?.aborted) return [];

  // Retry with simplified query (remove commas/duplicate words) if exact phrase failed
  const simplified = q.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (simplified !== q) {
    const [nom2, pho2] = await Promise.allSettled([
      queryNominatim(simplified, limit, signal, 'pk'),
      queryPhoton(simplified, limit, signal)
    ]);
    const list2 = deduplicateResults(
      [
        ...(nom2.status === 'fulfilled' ? nom2.value : []),
        ...(pho2.status === 'fulfilled' ? pho2.value : [])
      ],
      limit
    );
    if (list2.length > 0) return list2;
  }

  // Final global Nominatim fallback if nothing found in PK
  try {
    return await queryNominatim(simplified, limit, signal, '');
  } catch {
    return [];
  }
}

/**
 * Reverse geocode lat/lng to a readable address via Nominatim.
 */
export async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(
      `${NOMINATIM_REVERSE_URL}?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      {
        headers: { 'Accept-Language': 'en' },
        signal: AbortSignal.timeout(4500)
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.address) return data?.display_name || null;

    const a = data.address;
    const shortParts = [
      a.road || a.neighbourhood || a.suburb,
      a.city_district || a.city || a.town || a.village,
      a.state
    ].filter(Boolean);
    return shortParts.length > 0 ? shortParts.join(', ') : data.display_name || null;
  } catch {
    return null;
  }
}
