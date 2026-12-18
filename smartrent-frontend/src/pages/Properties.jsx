import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import {
  MapPin,
  Bed,
  Bath,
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
  Maximize2
} from 'lucide-react';
import PropertyAnalyticsBadge from '../components/PropertyAnalyticsBadge';
import BookmarkButton from '../components/BookmarkButton';
import PropertiesRadiusMap from '../components/PropertiesRadiusMap';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';
import { searchAddress } from '../utils/geocoding';

const Properties = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1, hasMore: false });
  const [error, setError] = useState('');
  const [isFallback, setIsFallback] = useState(false);
  const [fallbackMessage, setFallbackMessage] = useState('');
  const [savedIds, setSavedIds] = useState([]);
  const [highlightedId, setHighlightedId] = useState(null);
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'
  const [mapMinimized, setMapMinimized] = useState(false);

  // Filter states
  const [filterLoc, setFilterLoc] = useState(searchParams.get('location') || '');
  const [filterType, setFilterType] = useState(searchParams.get('type') || '');
  const [filterPrice, setFilterPrice] = useState(
    searchParams.get('maxPrice') || searchParams.get('budget') || ''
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

  const fetchProperties = async ({ loc, type, price, geoCenter, radius, page = 1, append = false }) => {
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
      if (cleanPrice) params.set('budget', cleanPrice);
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
        (loc && loc.trim()) || (type && type.trim()) || cleanPrice || geoCenter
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
    } catch (err) {
      console.error('Failed to fetch properties:', err);
      if (!append) setProperties([]);
      setIsFallback(false);
      setFallbackMessage('');
      setError(err?.message || 'Could not reach the server.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const loc = searchParams.get('location') || '';
    const type = searchParams.get('type') || '';
    const price = searchParams.get('maxPrice') || searchParams.get('budget') || '';
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');
    const radParam = searchParams.get('radius');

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
    setCenter(parsedCenter);
    setRadiusKm(parsedRadius);

    fetchProperties({
      loc,
      type,
      price,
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

  const updateSearchParams = ({ loc, type, price, geoCenter, radius }) => {
    const params = new URLSearchParams();
    if (loc && loc.trim()) params.set('location', loc.trim());
    if (type && type.trim()) params.set('type', type.trim());
    if (price) {
      const cleanPrice = String(price).replace(/[^0-9.]/g, '');
      if (cleanPrice) params.set('maxPrice', cleanPrice);
    }
    if (geoCenter && Number.isFinite(geoCenter.lat) && Number.isFinite(geoCenter.lng)) {
      params.set('lat', String(geoCenter.lat));
      params.set('lng', String(geoCenter.lng));
      params.set('radius', String(radius || 5));
    }
    setSearchParams(params);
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
    updateSearchParams({
      loc: filterLoc === 'My current location' ? '' : filterLoc,
      type: filterType,
      price: filterPrice,
      geoCenter: null,
      radius: 5
    });
  };

  const handleClear = () => {
    setFilterLoc('');
    setFilterType('');
    setFilterPrice('');
    setCenter(null);
    setRadiusKm(5);
    setAreaResults([]);
    setSearchParams(new URLSearchParams());
  };

  const handleRetry = () => {
    fetchProperties({
      loc: searchParams.get('location') || '',
      type: searchParams.get('type') || '',
      price: searchParams.get('maxPrice') || searchParams.get('budget') || '',
      geoCenter: center,
      radius: radiusKm
    });
  };

  const handleLoadMore = () => {
    if (loadingMore || !pagination.hasMore) return;
    fetchProperties({
      loc: searchParams.get('location') || '',
      type: searchParams.get('type') || '',
      price: searchParams.get('maxPrice') || searchParams.get('budget') || '',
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

  const hasActiveFilters = Boolean(filterLoc || filterType || filterPrice || center);

  return (
    <div className="max-w-[1440px] mx-auto px-1 sm:px-2 py-2">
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
      </div>

      {/* Zameen-style Split View: Left Listings, Right Compact Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Listings */}
        <div className={`${mapMinimized ? 'lg:col-span-9' : 'lg:col-span-7'} ${mobileView === 'map' ? 'hidden lg:block' : 'block'}`}>
          {loading ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="tag-card animate-pulse flex flex-col">
                  <div className="h-44" style={{ background: 'var(--surface-tint)' }} />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 rounded w-3/4" style={{ background: 'var(--surface-tint-strong)' }} />
                    <div className="h-3 rounded w-1/2" style={{ background: 'var(--surface-tint)' }} />
                    <div className="h-3 rounded w-full" style={{ background: 'var(--surface-tint)' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="surface p-10 text-center space-y-3">
              <p className="text-base font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Couldn't load listings
              </p>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--ink-soft)' }}>
                {error} Check your connection and try again.
              </p>
              <button onClick={handleRetry} className="btn btn-primary btn-sm mt-2">
                Retry
              </button>
            </div>
          ) : properties.length === 0 ? (
            <div className="surface p-10 text-center space-y-3">
              <p className="text-base font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Loading available rentals
              </p>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--ink-soft)' }}>
                Please refresh to load listings.
              </p>
              <button onClick={handleRetry} className="btn btn-secondary btn-sm mt-2">
                Refresh
              </button>
            </div>
          ) : (
            <>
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
                <div
                  key={p._id}
                  onMouseEnter={() => setHighlightedId(p._id)}
                  onMouseLeave={() => setHighlightedId(null)}
                  className="tag-card flex flex-col"
                >
                  <span className="tag-card-corner" />
                  <div className="h-44 overflow-hidden relative" style={{ background: 'var(--surface-tint)' }}>
                    <img
                      src={
                        p.images?.[0] ||
                        'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=800&q=60'
                      }
                      alt={p.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <BookmarkButton
                      propertyId={p._id}
                      isSaved={savedIds.includes(p._id)}
                      onToggle={handleBookmarkToggle}
                      className="absolute top-2.5 right-2.5 z-10"
                    />
                    {p.status === 'Rented' && (
                      <span className="badge badge-danger absolute top-2.5 left-2.5 z-10 shadow-sm">
                        Rented
                      </span>
                    )}
                    {typeof p.distanceKm === 'number' && (
                      <span
                        className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full text-[11px] font-bold shadow-sm"
                        style={{ background: 'rgba(42,29,18,0.85)', color: '#fffaf1' }}
                      >
                        {p.distanceKm} km away
                      </span>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-base line-clamp-1" style={{ color: 'var(--ink)' }}>
                        {p.title}
                      </h3>
                      <span className="font-bold whitespace-nowrap" style={{ color: 'var(--brand)' }}>
                        PKR {p.price?.toLocaleString()}/mo
                      </span>
                    </div>
                    <PropertyAnalyticsBadge
                      demand={p.demand}
                      locationAnalytics={p.locationAnalytics}
                      viewsCount={p.viewsCount}
                    />
                    <p className="flex items-center text-xs" style={{ color: 'var(--ink-soft)' }}>
                      <MapPin className="w-3.5 h-3.5 mr-1 flex-shrink-0" /> {p.location}
                    </p>
                    <p className="text-xs line-clamp-2" style={{ color: 'var(--ink-soft)' }}>
                      {p.description}
                    </p>
                    <div
                      className="flex items-center gap-4 text-xs mt-1 pt-2 border-t"
                      style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}
                    >
                      <span className="flex items-center">
                        <Bed className="w-3.5 h-3.5 mr-1" /> {p.bedrooms}
                      </span>
                      <span className="flex items-center">
                        <Bath className="w-3.5 h-3.5 mr-1" /> {p.bathrooms}
                      </span>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <Link
                        to={`/properties/${p._id}`}
                        className="btn btn-secondary btn-sm flex-1 justify-center"
                      >
                        View details
                      </Link>
                      <button
                        onClick={() => handleBook(p._id, p.price)}
                        disabled={p.status === 'Rented'}
                        className="btn btn-primary btn-sm flex-1"
                      >
                        {p.status === 'Rented' ? 'Currently rented' : 'Book now'}
                      </button>
                    </div>
                  </div>
                </div>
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
