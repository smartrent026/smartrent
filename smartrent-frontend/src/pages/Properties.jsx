import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import {
  MapPin,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
  Crosshair,
  Search,
  Map as MapIcon,
  List as ListIcon,
  Loader2,
  X,
  Minimize2,
  Maximize2,
  AlertCircle,
  Building2,
  BadgeCheck,
  Bell
} from 'lucide-react';
import PropertiesRadiusMap from '../components/PropertiesRadiusMap';
import PropertyCard from '../components/PropertyCard';
import StateCard from '../components/StateCard';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { AMENITY_OPTIONS } from '../utils/amenities';
import { LAHORE_LANDMARKS } from '../utils/landmarks';
import { showToast } from '../utils/toast';
import { searchAddress } from '../utils/geocoding';

const ALLOWED_AMENITY_SET = new Set(AMENITY_OPTIONS.map((a) => a.value));
const parseAmenitiesParam = (raw) => {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter((v, i, arr) => v && ALLOWED_AMENITY_SET.has(v) && arr.indexOf(v) === i);
};

const Properties = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1, hasMore: false });
  const [error, setError] = useState('');
  const [geoMeta, setGeoMeta] = useState(null);
  const [selectedLandmark, setSelectedLandmark] = useState(
    () => searchParams.get('landmark') || ''
  );
  const [isFallback, setIsFallback] = useState(false);
  const [fallbackMessage, setFallbackMessage] = useState('');
  const [savedIds, setSavedIds] = useState([]);
  const [highlightedId, setHighlightedId] = useState(null);
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'
  const [mapMinimized, setMapMinimized] = useState(false);
  const [showSaveSearchModal, setShowSaveSearchModal] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState('');
  const [saveNotifyInApp, setSaveNotifyInApp] = useState(true);
  const [saveNotifyEmail, setSaveNotifyEmail] = useState(true);
  const [savingSearch, setSavingSearch] = useState(false);

  // Filter states
  const [filterLoc, setFilterLoc] = useState(
    searchParams.get('location') || searchParams.get('area') || ''
  );
  const [filterType, setFilterType] = useState(searchParams.get('type') || '');
  const [filterPrice, setFilterPrice] = useState(
    searchParams.get('maxPrice') || searchParams.get('budget') || ''
  );
  const [selectedAmenities, setSelectedAmenities] = useState(() =>
    parseAmenitiesParam(searchParams.get('amenities'))
  );
  const [verifiedOnly, setVerifiedOnly] = useState(
    () => searchParams.get('verified') === 'true'
  );

  // Radius / Map states
  const initialLat = searchParams.get('lat') ? Number(searchParams.get('lat')) : null;
  const initialLng = searchParams.get('lng') ? Number(searchParams.get('lng')) : null;
  const initialRadius = searchParams.get('radius') ? Number(searchParams.get('radius')) : 5;

  const [center, setCenter] = useState(
    Number.isFinite(initialLat) && Number.isFinite(initialLng)
      ? { lat: initialLat, lng: initialLng }
      : null
  );
  const [radiusKm, setRadiusKm] = useState(
    Number.isFinite(initialRadius) && initialRadius >= 1 && initialRadius <= 20 ? initialRadius : 5
  );

  // Area autocomplete for map center
  const [areaResults, setAreaResults] = useState([]);
  const [searchingArea, setSearchingArea] = useState(false);
  const [showAreaDropdown, setShowAreaDropdown] = useState(false);
  const [locating, setLocating] = useState(false);
  const radiusDebounceRef = useRef(null);
  const skipNextAreaSearchRef = useRef(false);
  const areaAbortRef = useRef(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    fetch(`${API_BASE}/saved-properties/ids?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Cache-Control': 'no-cache'
      }
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data?.ids) setSavedIds(data.data.ids);
      })
      .catch((err) => console.error(err));
  }, [location.key]);

  const handleBookmarkToggle = (id, isSaved) => {
    setSavedIds((prev) => (isSaved ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  const fetchProperties = async ({
    loc,
    type,
    price,
    minPrice,
    bedrooms,
    sort,
    amenities = [],
    verified = false,
    geoCenter,
    radius,
    page = 1,
    append = false
  }) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setIsFallback(false);
      setFallbackMessage('');
    }
    setError('');
    try {
      const params = new URLSearchParams();
      if (geoCenter && Number.isFinite(geoCenter.lat) && Number.isFinite(geoCenter.lng)) {
        params.set('lat', String(geoCenter.lat));
        params.set('lng', String(geoCenter.lng));
        params.set('radius', String(radius || 5));
      } else if (loc && loc.trim()) {
        params.set('location', loc.trim());
      }
      if (type && type.trim()) params.set('type', type.trim());
      const cleanPrice = price ? String(price).replace(/[^0-9.]/g, '') : '';
      if (cleanPrice) params.set('maxPrice', cleanPrice);
      const cleanMinPrice = minPrice ? String(minPrice).replace(/[^0-9.]/g, '') : '';
      if (cleanMinPrice) params.set('minPrice', cleanMinPrice);
      if (bedrooms && !isNaN(Number(bedrooms))) params.set('bedrooms', String(bedrooms));
      if (sort && sort.trim()) params.set('sort', sort.trim());
      if (Array.isArray(amenities) && amenities.length > 0) {
        params.set('amenities', amenities.join(','));
      }
      if (verified) params.set('verified', 'true');
      params.set('page', String(page));
      params.set('limit', '12');
      params.set('_t', Date.now().toString());

      const request = async (targetUrl) => {
        const res = await fetch(targetUrl, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache'
          },
          signal: AbortSignal.timeout(20000)
        });
        if (!res.ok) throw new Error(`Server responded with ${res.status}`);
        const data = await res.json();
        if (!data.success) throw new Error(data.message || 'Failed to load listings');
        return {
          list: data.data?.properties || data.properties || [],
          pagination: data.data?.pagination || null,
          geoMeta: data.data?.geoMeta || null,
          fallback: Boolean(data.data?.isFallback),
          message: data.data?.fallbackMessage || ''
        };
      };

      const url = `${API_BASE}/properties?${params.toString()}`;
      let result;
      try {
        result = await request(url);
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 800));
        result = await request(url);
      }

      const hasAnyFilter = Boolean(
        (loc && loc.trim()) ||
          (type && type.trim()) ||
          cleanPrice ||
          cleanMinPrice ||
          (bedrooms && !isNaN(Number(bedrooms))) ||
          (Array.isArray(amenities) && amenities.length > 0) ||
          verified ||
          geoCenter
      );

      // Frontend safety net: if a filtered search still returned 0, fetch general listings
      if (!append && result.list.length === 0 && hasAnyFilter) {
        const fallbackRes = await request(`${API_BASE}/properties?limit=12&_t=${Date.now()}`);
        let fallbackList = fallbackRes.list;
        const targetBudget = cleanPrice ? Number(cleanPrice) : NaN;
        if (Number.isFinite(targetBudget) && targetBudget > 0) {
          fallbackList = [...fallbackList].sort(
            (a, b) =>
              Math.abs((a.price || 0) - targetBudget) - Math.abs((b.price || 0) - targetBudget)
          );
        }
        result = {
          list: fallbackList,
          pagination: fallbackRes.pagination,
          fallback: fallbackList.length > 0,
          message: 'Showing closest available rentals near your search.'
        };
      }

      setProperties((prev) => (append ? [...prev, ...result.list] : result.list));
      if (result.pagination) {
        setPagination(result.pagination);
      } else {
        setPagination({
          page,
          limit: 12,
          total: result.list.length,
          totalPages: 1,
          hasMore: false
        });
      }
      setIsFallback(result.fallback);
      setFallbackMessage(result.message);
      setGeoMeta(result.geoMeta || null);
    } catch (err) {
      console.error('Failed to fetch properties:', err);
      if (!append) setProperties([]);
      setIsFallback(false);
      setFallbackMessage('');
      setGeoMeta(null);
      setError(err?.message || 'Could not reach the server.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const loc = searchParams.get('location') || searchParams.get('area') || '';
    const type = searchParams.get('type') || '';
    const price = searchParams.get('maxPrice') || searchParams.get('budget') || '';
    const minPrice = searchParams.get('minPrice') || '';
    const bedrooms = searchParams.get('bedrooms') || '';
    const sort = searchParams.get('sort') || '';
    const parsedAmenities = parseAmenitiesParam(searchParams.get('amenities'));
    const parsedVerified = searchParams.get('verified') === 'true';
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');
    const radParam = searchParams.get('radius');
    const landmarkParam = searchParams.get('landmark') || '';

    const parsedLat = latParam !== null && latParam !== '' ? Number(latParam) : NaN;
    const parsedLng = lngParam !== null && lngParam !== '' ? Number(lngParam) : NaN;
    const parsedCenter =
      Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
        ? { lat: parsedLat, lng: parsedLng }
        : null;
    const parsedRadius =
      radParam && Number.isFinite(Number(radParam)) ? Number(radParam) : 5;

    setFilterLoc(loc);
    setFilterType(type);
    setFilterPrice(price);
    setSelectedAmenities(parsedAmenities);
    setVerifiedOnly(parsedVerified);
    setSelectedLandmark(landmarkParam);
    setCenter(parsedCenter);
    setRadiusKm(parsedRadius);

    fetchProperties({
      loc,
      type,
      price,
      minPrice,
      bedrooms,
      sort,
      amenities: parsedAmenities,
      verified: parsedVerified,
      geoCenter: parsedCenter,
      radius: parsedRadius
    });
  }, [searchParams, location.key]);

  // Debounced area autocomplete
  useEffect(() => {
    if (skipNextAreaSearchRef.current) {
      skipNextAreaSearchRef.current = false;
      return;
    }

    const q = filterLoc.trim();
    if (q.length < 3) {
      setAreaResults([]);
      setSearchingArea(false);
      return;
    }

    const timer = setTimeout(async () => {
      if (areaAbortRef.current) areaAbortRef.current.abort();
      const controller = new AbortController();
      areaAbortRef.current = controller;

      setSearchingArea(true);
      try {
        const found = await searchAddress(q, 5, controller.signal);
        if (!controller.signal.aborted) {
          setAreaResults(found);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingArea(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      if (areaAbortRef.current) areaAbortRef.current.abort();
    };
  }, [filterLoc]);

  const updateSearchParams = ({
    loc,
    type,
    price,
    geoCenter,
    radius,
    landmark = selectedLandmark,
    amenities = selectedAmenities,
    verified = verifiedOnly
  }) => {
    const params = new URLSearchParams();
    if (loc && loc.trim()) params.set('location', loc.trim());
    if (type && type.trim()) params.set('type', type.trim());
    if (price) {
      const cleanPrice = String(price).replace(/[^0-9.]/g, '');
      if (cleanPrice) params.set('maxPrice', cleanPrice);
    }
    if (Array.isArray(amenities) && amenities.length > 0) {
      params.set('amenities', amenities.join(','));
    }
    if (verified) {
      params.set('verified', 'true');
    }
    if (geoCenter && Number.isFinite(geoCenter.lat) && Number.isFinite(geoCenter.lng)) {
      params.set('lat', String(geoCenter.lat));
      params.set('lng', String(geoCenter.lng));
      params.set('radius', String(radius || 5));
      if (landmark) params.set('landmark', landmark);
    }
    setSearchParams(params);
  };

  const handleSelectLandmark = (landmarkId) => {
    if (!landmarkId) {
      setSelectedLandmark('');
      handleClearCenter();
      return;
    }
    const landmark = LAHORE_LANDMARKS.find((l) => l.id === landmarkId);
    if (!landmark) return;
    const nextCenter = { lat: landmark.lat, lng: landmark.lng };
    const nextRadius = [1, 3, 5].includes(radiusKm) ? radiusKm : 3;
    setSelectedLandmark(landmark.id);
    setCenter(nextCenter);
    setRadiusKm(nextRadius);
    updateSearchParams({
      loc: '',
      type: filterType,
      price: filterPrice,
      geoCenter: nextCenter,
      radius: nextRadius,
      landmark: landmark.id
    });
  };

  const handleToggleAmenityFilter = (amenityValue) => {
    const next = selectedAmenities.includes(amenityValue)
      ? selectedAmenities.filter((a) => a !== amenityValue)
      : [...selectedAmenities, amenityValue];
    setSelectedAmenities(next);
    updateSearchParams({
      loc: filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: center,
      radius: radiusKm,
      amenities: next,
      verified: verifiedOnly
    });
  };

  const handleToggleVerifiedFilter = () => {
    const next = !verifiedOnly;
    setVerifiedOnly(next);
    updateSearchParams({
      loc: filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: center,
      radius: radiusKm,
      amenities: selectedAmenities,
      verified: next
    });
  };

  const handleApply = async (e) => {
    if (e) e.preventDefault();
    setShowAreaDropdown(false);
    let nextCenter = center;
    if (filterLoc.trim() && filterLoc !== 'My current location') {
      const found = await searchAddress(filterLoc.trim(), 1);
      if (found.length > 0) {
        nextCenter = { lat: Number(found[0].lat.toFixed(6)), lng: Number(found[0].lng.toFixed(6)) };
      }
    }
    updateSearchParams({
      loc: filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: nextCenter,
      radius: radiusKm
    });
  };

  const handleSelectArea = (item) => {
    const newCenter = {
      lat: Number(item.lat.toFixed(6)),
      lng: Number(item.lng.toFixed(6))
    };
    skipNextAreaSearchRef.current = true;
    setFilterLoc(item.label);
    setShowAreaDropdown(false);
    setSearchingArea(false);
    setCenter(newCenter);
    updateSearchParams({
      loc: item.label,
      type: filterType,
      price: filterPrice,
      geoCenter: newCenter,
      radius: radiusKm
    });
  };

  const handleMapCenterChange = ({ lat, lng }) => {
    const newCenter = { lat, lng };
    setCenter(newCenter);
    updateSearchParams({
      loc: filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: newCenter,
      radius: radiusKm
    });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by your browser.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const newCenter = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6))
        };
        setCenter(newCenter);
        setFilterLoc('My current location');
        setLocating(false);
        updateSearchParams({
          loc: 'My current location',
          type: filterType,
          price: filterPrice,
          geoCenter: newCenter,
          radius: radiusKm
        });
      },
      () => {
        setLocating(false);
        showToast('Could not get your location. Please allow location permission or click on the map.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleRadiusChange = (newRadius) => {
    setRadiusKm(newRadius);
    if (!center) return;
    if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
    radiusDebounceRef.current = setTimeout(() => {
      updateSearchParams({
        loc: filterLoc,
        type: filterType,
        price: filterPrice,
        geoCenter: center,
        radius: newRadius
      });
    }, 250);
  };

  const handleClearCenter = () => {
    setCenter(null);
    setSelectedLandmark('');
    setGeoMeta(null);
    updateSearchParams({
      loc: filterLoc === 'My current location' ? '' : filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: null,
      landmark: '',
      radius: 5
    });
  };

  const handleClear = () => {
    setFilterLoc('');
    setFilterType('');
    setFilterPrice('');
    setSelectedAmenities([]);
    setVerifiedOnly(false);
    setSelectedLandmark('');
    setGeoMeta(null);
    setCenter(null);
    setRadiusKm(5);
    setAreaResults([]);
    setSearchParams(new URLSearchParams());
  };

  const handleRetry = () => {
    fetchProperties({
      loc: searchParams.get('location') || searchParams.get('area') || '',
      type: searchParams.get('type') || '',
      price: searchParams.get('maxPrice') || searchParams.get('budget') || '',
      minPrice: searchParams.get('minPrice') || '',
      bedrooms: searchParams.get('bedrooms') || '',
      sort: searchParams.get('sort') || '',
      amenities: parseAmenitiesParam(searchParams.get('amenities')),
      verified: searchParams.get('verified') === 'true',
      geoCenter: center,
      radius: radiusKm
    });
  };

  const handleLoadMore = () => {
    if (loadingMore || !pagination.hasMore) return;
    fetchProperties({
      loc: searchParams.get('location') || searchParams.get('area') || '',
      type: searchParams.get('type') || '',
      price: searchParams.get('maxPrice') || searchParams.get('budget') || '',
      minPrice: searchParams.get('minPrice') || '',
      bedrooms: searchParams.get('bedrooms') || '',
      sort: searchParams.get('sort') || '',
      amenities: parseAmenitiesParam(searchParams.get('amenities')),
      verified: searchParams.get('verified') === 'true',
      geoCenter: center,
      radius: radiusKm,
      page: (pagination.page || 1) + 1,
      append: true
    });
  };

  const handleBook = async (propertyId, price) => {
    const token = getStoredToken();
    if (!token) {
      showToast('Please log in as a renter to book properties', 'error');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId,
          startDate: new Date(),
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          totalPrice: price
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Booking request submitted successfully!', 'success');
      } else {
        showToast(data.message || 'Failed to submit booking', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Error booking property', 'error');
    }
  };

  const hasActiveFilters = Boolean(
    filterLoc ||
      filterType ||
      filterPrice ||
      center ||
      verifiedOnly ||
      selectedAmenities.length > 0
  );

  const handleOpenSaveSearch = () => {
    if (!getStoredToken()) {
      showToast('Please sign in to save search alerts.', 'error');
      return;
    }
    const hasCriteria = Boolean(
      filterLoc.trim() ||
        filterType ||
        filterPrice ||
        verifiedOnly ||
        selectedAmenities.length > 0
    );
    if (!hasCriteria) {
      showToast('Set an area, type, price, verified, or amenity filter first.', 'error');
      return;
    }
    const parts = [filterLoc.trim(), filterType, filterPrice ? `Under ${filterPrice}` : ''].filter(Boolean);
    setSaveSearchName(parts.join(' · ').slice(0, 80) || 'My Lahore Search');
    setShowSaveSearchModal(true);
  };

  const handleCreateSavedSearch = async (e) => {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    if (!saveSearchName.trim()) {
      showToast('Please name your saved search.', 'error');
      return;
    }
    setSavingSearch(true);
    try {
      const cleanMaxPrice = filterPrice ? Number(String(filterPrice).replace(/[^0-9.]/g, '')) : null;
      const res = await fetch(`${API_BASE}/saved-searches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: saveSearchName.trim(),
          filters: {
            location: filterLoc.trim(),
            type: filterType,
            maxPrice: Number.isFinite(cleanMaxPrice) && cleanMaxPrice > 0 ? cleanMaxPrice : null,
            amenities: selectedAmenities,
            verified: verifiedOnly
          },
          notifyInApp: saveNotifyInApp,
          notifyEmail: saveNotifyEmail
        })
      });
      const data = await res.json();
      if (data.success) {
        setShowSaveSearchModal(false);
        showToast('Search saved! You will get alerted when new matches arrive.', 'success');
      } else {
        showToast(data.message || 'Could not save search.', 'error');
      }
    } catch {
      showToast('Network error while saving search.', 'error');
    } finally {
      setSavingSearch(false);
    }
  };

  return (
    <div className="w-full py-2">
      {location.state?.message && (
        <div
          className="mb-5 p-3.5 rounded-xl flex items-center gap-2 text-sm font-semibold"
          style={{ background: 'var(--success-soft)', color: 'var(--success)', border: '1px solid var(--success)' }}
        >
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span>{location.state.message}</span>
        </div>
      )}

      {/* Header + Filters */}
      <div className="flex flex-col gap-4 mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
              Browse properties
            </h1>
            <p className="text-sm mt-0.5" style={{ color: 'var(--ink-soft)' }}>
              {loading
                ? 'Searching listings…'
                : error
                ? 'Listings could not be loaded'
                : isFallback
                ? `${properties.length} closest listing${properties.length === 1 ? '' : 's'} shown`
                : `Showing ${properties.length} of ${pagination.total || properties.length} listing${(pagination.total || properties.length) === 1 ? '' : 's'}`}
              {center && !loading && !isFallback && ` within ${radiusKm} km`}
              {hasActiveFilters && !loading && !isFallback && ' (filtered)'}
            </p>
          </div>

          {/* Mobile List / Map toggle */}
          <div className="flex lg:hidden items-center gap-1 surface p-1">
            <button
              type="button"
              onClick={() => setMobileView('list')}
              className={`btn btn-sm ${mobileView === 'list' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <ListIcon className="w-3.5 h-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`btn btn-sm ${mobileView === 'map' ? 'btn-primary' : 'btn-ghost'}`}
            >
              <MapIcon className="w-3.5 h-3.5" /> Map
            </button>
          </div>
        </div>

        {/* Search & Radius Bar */}
        <form onSubmit={handleApply} className="surface p-3.5 flex flex-col lg:flex-row flex-wrap gap-3 lg:items-end">
          {/* Area search with autocomplete */}
          <div className="relative flex-1 min-w-[220px]">
            <label className="field-label flex items-center gap-1">
              <Search className="w-3 h-3" /> Search area or address
            </label>
            <div className="relative">
              <input
                type="text"
                value={filterLoc}
                onChange={(e) => {
                  setFilterLoc(e.target.value);
                  setShowAreaDropdown(true);
                }}
                onFocus={() => areaResults.length > 0 && setShowAreaDropdown(true)}
                placeholder="e.g. Gulberg III, Lahore"
                className="input text-xs pr-8"
              />
              {searchingArea && (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--brand)' }}
                />
              )}
            </div>
            {showAreaDropdown && areaResults.length > 0 && (
              <ul
                className="absolute z-[1100] left-0 right-0 mt-1 rounded-xl border shadow-lg max-h-52 overflow-y-auto"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                {areaResults.map((item, idx) => (
                  <li key={`${item.lat}-${item.lng}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => handleSelectArea(item)}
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

          {/* Use my location button */}
          <div>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="btn btn-secondary btn-sm flex items-center gap-1.5 h-[38px]"
            >
              {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
              Use my location
            </button>
          </div>

          {/* Radius slider (1 - 20 km) */}
          <div className="min-w-[180px]">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold flex items-center gap-1" style={{ color: 'var(--ink-soft)' }}>
                <SlidersHorizontal className="w-3 h-3" /> Radius
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold" style={{ color: 'var(--brand)' }}>
                  {radiusKm} km
                </span>
                {center && (
                  <button
                    type="button"
                    onClick={handleClearCenter}
                    title="Clear map radius"
                    className="p-0.5 rounded hover:opacity-75"
                    style={{ color: 'var(--ink-faint)' }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min="1"
              max="20"
              step="1"
              value={radiusKm}
              onChange={(e) => handleRadiusChange(Number(e.target.value))}
              className="w-full cursor-pointer"
              style={{ accentColor: 'var(--brand)' }}
            />
            <div className="flex items-center gap-1 mt-1.5">
              {[1, 3, 5].map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => handleRadiusChange(km)}
                  className="px-2 py-0.5 rounded-md border text-[10px] font-semibold transition cursor-pointer"
                  style={{
                    background: radiusKm === km ? 'var(--brand-soft)' : 'var(--surface-2)',
                    borderColor: radiusKm === km ? 'var(--brand)' : 'var(--border-soft)',
                    color: radiusKm === km ? 'var(--brand-strong)' : 'var(--ink-soft)'
                  }}
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>

          {/* Near Lahore Landmark Preset */}
          <div>
            <label htmlFor="near-landmark" className="field-label">Near landmark</label>
            <select
              id="near-landmark"
              value={selectedLandmark}
              onChange={(e) => handleSelectLandmark(e.target.value)}
              className="input text-xs"
              style={{ minWidth: '175px' }}
            >
              <option value="">Any landmark</option>
              {LAHORE_LANDMARKS.map((lm) => (
                <option key={lm.id} value={lm.id}>
                  {lm.name}
                </option>
              ))}
            </select>
          </div>

          {/* Max price */}
          <div>
            <label className="field-label">Max price (PKR)</label>
            <input
              type="text"
              inputMode="numeric"
              value={filterPrice}
              onChange={(e) => setFilterPrice(e.target.value)}
              placeholder="e.g. 50,000"
              className="input text-xs"
              style={{ minWidth: '120px' }}
            />
          </div>

          {/* Property Type */}
          <div>
            <label className="field-label">Type</label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="input text-xs"
              style={{ minWidth: '115px' }}
            >
              <option value="">Any</option>
              <option value="Apartment">Apartment</option>
              <option value="House">House</option>
              <option value="Upper Portion">Upper Portion</option>
              <option value="Lower Portion">Lower Portion</option>
              <option value="Villa">Villa</option>
              <option value="Studio">Studio</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button type="submit" className="btn btn-primary btn-sm h-[38px]">
              Apply
            </button>
            <button
              type="button"
              onClick={handleOpenSaveSearch}
              className="btn btn-secondary btn-sm flex items-center gap-1 h-[38px]"
              title="Save these filters for new-listing alerts"
            >
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save this search</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClear}
                className="btn btn-ghost btn-sm flex items-center gap-1 h-[38px]"
                title="Clear all filters"
              >
                <RotateCcw className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
        </form>

        {/* Structured Amenity & Verification Filters */}
        <div
          className="mt-3 pt-3 border-t flex flex-wrap items-center gap-2"
          style={{ borderColor: 'var(--border-soft)' }}
        >
          <button
            type="button"
            onClick={handleToggleVerifiedFilter}
            aria-pressed={verifiedOnly}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            style={{
              background: verifiedOnly ? 'var(--accent-soft)' : 'var(--surface-2)',
              borderColor: verifiedOnly ? 'var(--accent)' : 'var(--border)',
              color: verifiedOnly ? 'var(--accent)' : 'var(--ink-soft)'
            }}
          >
            <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Verified only</span>
          </button>

          <span
            className="text-[11px] font-medium px-1"
            style={{ color: 'var(--ink-faint)' }}
          >
            Amenities:
          </span>

          {AMENITY_OPTIONS.map((item) => {
            const Icon = item.icon;
            const active = selectedAmenities.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => handleToggleAmenityFilter(item.value)}
                aria-pressed={active}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-medium transition min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{
                  background: active ? 'var(--brand-soft)' : 'var(--surface-2)',
                  borderColor: active ? 'var(--brand)' : 'var(--border)',
                  color: active ? 'var(--brand)' : 'var(--ink-soft)'
                }}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Removable Active Filter Chips */}
        {hasActiveFilters && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Active filters">
            <span className="text-[11px] font-medium mr-1" style={{ color: 'var(--ink-faint)' }}>
              Active:
            </span>
            {verifiedOnly && (
              <button
                type="button"
                onClick={handleToggleVerifiedFilter}
                aria-label="Remove Verified only filter"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition hover:opacity-80"
                style={{
                  background: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)'
                }}
              >
                <BadgeCheck className="w-3 h-3" aria-hidden="true" />
                <span>Verified only</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
            {selectedAmenities.map((am) => (
              <button
                key={am}
                type="button"
                onClick={() => handleToggleAmenityFilter(am)}
                aria-label={`Remove ${am} filter`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition hover:opacity-80"
                style={{
                  background: 'var(--brand-soft)',
                  borderColor: 'var(--brand)',
                  color: 'var(--brand)'
                }}
              >
                <span>{am}</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            ))}
            {filterLoc && (
              <button
                type="button"
                onClick={() => {
                  setFilterLoc('');
                  updateSearchParams({
                    loc: '',
                    type: filterType,
                    price: filterPrice,
                    geoCenter: center,
                    radius: radiusKm
                  });
                }}
                aria-label="Remove location filter"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition hover:opacity-80"
                style={{
                  background: 'var(--surface-tint)',
                  borderColor: 'var(--border)',
                  color: 'var(--ink-soft)'
                }}
              >
                <span>Area: {filterLoc}</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
            {filterType && (
              <button
                type="button"
                onClick={() => {
                  setFilterType('');
                  updateSearchParams({
                    loc: filterLoc,
                    type: '',
                    price: filterPrice,
                    geoCenter: center,
                    radius: radiusKm
                  });
                }}
                aria-label="Remove type filter"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition hover:opacity-80"
                style={{
                  background: 'var(--surface-tint)',
                  borderColor: 'var(--border)',
                  color: 'var(--ink-soft)'
                }}
              >
                <span>Type: {filterType}</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
            {filterPrice && (
              <button
                type="button"
                onClick={() => {
                  setFilterPrice('');
                  updateSearchParams({
                    loc: filterLoc,
                    type: filterType,
                    price: '',
                    geoCenter: center,
                    radius: radiusKm
                  });
                }}
                aria-label="Remove max price filter"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition hover:opacity-80"
                style={{
                  background: 'var(--surface-tint)',
                  borderColor: 'var(--border)',
                  color: 'var(--ink-soft)'
                }}
              >
                <span>Max PKR {filterPrice}</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
            {center && (
              <button
                type="button"
                onClick={handleClearCenter}
                aria-label="Remove map radius filter"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition hover:opacity-80"
                style={{
                  background: 'var(--surface-tint)',
                  borderColor: 'var(--border)',
                  color: 'var(--ink-soft)'
                }}
              >
                <span>Within {radiusKm} km</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {showSaveSearchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-search-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateSavedSearch}
            className="surface max-w-md w-full p-6 rounded-2xl border shadow-2xl space-y-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="save-search-modal-title"
                className="text-lg font-semibold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
              >
                Save this search
              </h2>
              <button
                type="button"
                onClick={() => setShowSaveSearchModal(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg hover:bg-[var(--surface-tint)]"
                style={{ color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="saved-search-name" className="field-label">
                Alert name
              </label>
              <input
                id="saved-search-name"
                type="text"
                required
                maxLength={80}
                value={saveSearchName}
                onChange={(e) => setSaveSearchName(e.target.value)}
                placeholder="e.g. DHA 3-Bed House"
                className="input"
              />
            </div>

            <div className="space-y-2 text-xs" style={{ color: 'var(--ink)' }}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveNotifyInApp}
                  onChange={(e) => setSaveNotifyInApp(e.target.checked)}
                />
                <span>Notify me in-app when matching listings are posted</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveNotifyEmail}
                  onChange={(e) => setSaveNotifyEmail(e.target.checked)}
                />
                <span>Send batched email digest (includes unsubscribe link)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSaveSearchModal(false)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingSearch} className="btn btn-primary btn-sm">
                {savingSearch ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save alert'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Zameen-style Split View: Left Listings, Right Compact Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Listings */}
        <div className={`${mapMinimized ? 'lg:col-span-9' : 'lg:col-span-7'} ${mobileView === 'map' ? 'hidden lg:block' : 'block'}`}>
          {loading ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="tag-card animate-pulse flex flex-col">
                  <div className="aspect-[16/10]" style={{ background: 'var(--surface-tint)' }} />
                  <div className="p-4 space-y-2.5">
                    <div className="h-3 w-20 rounded" style={{ background: 'var(--surface-tint)' }} />
                    <div className="h-4 rounded w-3/4" style={{ background: 'var(--surface-tint-strong)' }} />
                    <div className="h-4 rounded w-1/3" style={{ background: 'var(--surface-tint)' }} />
                    <div className="h-3 rounded w-2/3" style={{ background: 'var(--surface-tint)' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <StateCard
              icon={AlertCircle}
              tone="error"
              title="Couldn't load rentals"
              description={`${error} Check your connection and try again.`}
              actionLabel="Try again"
              onAction={handleRetry}
            />
          ) : properties.length === 0 ? (
            <StateCard
              icon={Building2}
              title={hasActiveFilters ? 'No rentals match those filters' : 'No rentals listed yet'}
              description={
                hasActiveFilters
                  ? 'Try clearing your area or budget filters to view all available listings.'
                  : 'Check back soon or refresh to see newly published homes.'
              }
              actionLabel={hasActiveFilters ? 'Clear filters' : 'Refresh listings'}
              onAction={hasActiveFilters ? handleClear : handleRetry}
            />
          ) : (
            <>
              {center && geoMeta && geoMeta.unmappedCount > 0 && (
                <div
                  className="surface p-3 mb-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
                >
                  <span style={{ color: 'var(--ink-soft)' }}>
                    Showing listings with map coordinates within {geoMeta.radiusKm} km.{' '}
                    <strong style={{ color: 'var(--ink)' }}>{geoMeta.unmappedCount}</strong>{' '}
                    {geoMeta.unmappedCount === 1 ? 'listing without coordinates is' : 'listings without coordinates are'} not included in distance search.
                  </span>
                </div>
              )}
              {isFallback && (
                <div
                  className="surface p-3 mb-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{ borderColor: 'var(--brand)', background: 'var(--surface-tint)' }}
                >
                  <span style={{ color: 'var(--ink)' }}>
                    {fallbackMessage || 'Showing closest available matches for your search.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="btn btn-secondary btn-sm text-xs"
                  >
                    Show all
                  </button>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-4">
              {properties.map((p) => (
                <PropertyCard
                  key={p._id}
                  property={p}
                  isSaved={savedIds.includes(p._id)}
                  onSaveToggle={handleBookmarkToggle}
                  onMouseEnter={() => setHighlightedId(p._id)}
                  onMouseLeave={() => setHighlightedId(null)}
                  showAnalytics
                  showDescription
                  showActions
                  onBook={handleBook}
                />
              ))}
              </div>
              {pagination.hasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="btn btn-secondary btn-sm px-6 flex items-center gap-2"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading more…
                      </>
                    ) : (
                      `Load more (${properties.length} of ${pagination.total})`
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right: Compact Sticky Map */}
        <div
          className={`${mapMinimized ? 'lg:col-span-3' : 'lg:col-span-5'} lg:sticky lg:top-20 ${
            mobileView === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="surface p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <MapIcon className="w-4 h-4" style={{ color: 'var(--brand)' }} />
                <span className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                  Map View ({properties.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMapMinimized((prev) => !prev)}
                className="btn btn-ghost btn-sm flex items-center gap-1 px-2 py-1 text-xs"
                title={mapMinimized ? 'Expand map' : 'Minimize map'}
              >
                {mapMinimized ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" /> Expand
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" /> Minimize
                  </>
                )}
              </button>
            </div>
            {!mapMinimized && (
              <div className="h-[300px] lg:h-[340px]">
                <PropertiesRadiusMap
                  properties={properties}
                  center={center}
                  radiusKm={radiusKm}
                  onCenterChange={handleMapCenterChange}
                  highlightedId={highlightedId}
                  className="min-h-[280px]"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Properties;
