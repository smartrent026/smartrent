import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { Search, MapPin, Bed, Bath, Sparkles, TrendingUp, ArrowUpRight, Map as MapIcon, Minimize2, Maximize2 } from 'lucide-react';
import BookmarkButton from '../components/BookmarkButton';
import PropertiesRadiusMap from '../components/PropertiesRadiusMap';
import { API_BASE, getStoredToken } from '../utils/apiConfig';

const PropertyCard = ({ prop, isSaved, onToggle }) => (
  <Link to={`/properties/${prop._id}`} className="tag-card group flex flex-col">
    <span className="tag-card-corner" />
    <div className="h-44 overflow-hidden relative" style={{ background: 'var(--surface-tint)' }}>
      <img
        src={prop.images?.[0] || 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=800&q=60'}
        alt={prop.title}
        loading="lazy"
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      {prop.matchPercentage !== undefined && (
        <span className="absolute top-3 left-3 badge badge-brand">
          <Sparkles className="w-3 h-3" /> {prop.matchPercentage}% match
        </span>
      )}
      {prop.status === 'Rented' && (
        <span className="badge badge-danger absolute bottom-2.5 left-2.5 z-10 shadow-sm">
          Rented
        </span>
      )}
      <BookmarkButton
        propertyId={prop._id}
        isSaved={isSaved}
        onToggle={onToggle}
        className="absolute top-2.5 right-2.5 z-10"
      />
    </div>
    <div className="p-4 flex-1 flex flex-col gap-1.5">
      <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--accent)' }}>{prop.propertyType}</span>
      <h3 className="font-semibold text-base line-clamp-1" style={{ color: 'var(--ink)' }}>{prop.title}</h3>
      <p className="font-bold" style={{ color: 'var(--brand)' }}>PKR {prop.price?.toLocaleString()}/mo</p>
      <p className="flex items-center text-xs" style={{ color: 'var(--ink-soft)' }}>
        <MapPin className="w-3.5 h-3.5 mr-1" /> {prop.location}
      </p>
      <div className="flex items-center gap-4 text-xs mt-1 pt-2 border-t" style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}>
        <span className="flex items-center"><Bed className="w-3.5 h-3.5 mr-1" /> {prop.bedrooms}</span>
        <span className="flex items-center"><Bath className="w-3.5 h-3.5 mr-1" /> {prop.bathrooms}</span>
      </div>
    </div>
  </Link>
);

const FALLBACK_LOCATIONS = [
  { name: 'Bahria Town - Sector C, Lahore', count: null },
  { name: 'Gulberg, Lahore', count: null },
  { name: 'Askari 11, Lahore', count: null },
  { name: 'Bahria Town - Sector E, Lahore', count: null },
  { name: 'Askari 10, Lahore', count: null },
  { name: 'DHA, Lahore', count: null },
  { name: 'Johar Town, Lahore', count: null }
];

const QUICK_LOCATIONS = [
  { label: 'Gulberg', query: 'Gulberg' },
  { label: 'Bahria Town', query: 'Bahria Town' },
  { label: 'Askari 11', query: 'Askari 11' },
  { label: 'Askari 10', query: 'Askari 10' },
  { label: 'DHA Lahore', query: 'DHA' },
  { label: 'Johar Town', query: 'Johar Town' }
];

const Home = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchLocation, setSearchLocation] = useState('');
  const [showLocationDropdown, setShowLocationDropdown] = useState(false);
  const locationBoxRef = useRef(null);
  const [searchBudget, setSearchBudget] = useState('');
  const [searchType, setSearchType] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [savedIds, setSavedIds] = useState([]);
  const [mapProperties, setMapProperties] = useState([]);
  const [loadingProps, setLoadingProps] = useState(true);
  const [mapMinimized, setMapMinimized] = useState(false);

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
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.ids) setSavedIds(data.data.ids);
      })
      .catch(err => console.error(err));
  }, [location.key]);

  const handleBookmarkToggle = (id, isSaved) => {
    setSavedIds(prev => (isSaved ? [...prev, id] : prev.filter(x => x !== id)));
  };

  useEffect(() => {
    const token = getStoredToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    fetch(`${API_BASE}/recommendations?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        ...headers,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      }
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setRecommendations(data.data?.recommendations || data.recommendations || []);
        }
      })
      .catch((err) => console.error('Failed to load recommendations:', err))
      .finally(() => setLoadingRecs(false));
  }, [location.key]);

  useEffect(() => {
    setLoadingProps(true);
    fetch(`${API_BASE}/properties?limit=500&_t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setMapProperties(data.data?.properties || data.properties || []);
        }
      })
      .catch((err) => console.error('Failed to load map properties:', err))
      .finally(() => setLoadingProps(false));
  }, [location.key]);

  const marketPulse = useMemo(() => {
    const active = mapProperties.filter((p) => p.status !== 'Rented' && Number(p.price) > 0);
    const count = active.length;
    if (count === 0) {
      return { avgRent: 0, count: 0, areaBars: [] };
    }
    const avgRent = Math.round(
      active.reduce((sum, p) => sum + Number(p.price), 0) / count
    );
    const areaBuckets = new Map();
    for (const p of active) {
      const shortArea = (p.location || '').split(',')[0].split('-')[0].trim();
      if (!shortArea) continue;
      const entry = areaBuckets.get(shortArea) || { sum: 0, count: 0 };
      entry.sum += Number(p.price);
      entry.count += 1;
      areaBuckets.set(shortArea, entry);
    }
    const topAreas = Array.from(areaBuckets.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .map(([name, stats]) => ({
        name,
        avg: Math.round(stats.sum / stats.count),
        count: stats.count
      }));
    const maxAvg = Math.max(...topAreas.map((a) => a.avg), 1);
    const areaBars = topAreas.map((a) => ({
      ...a,
      pct: Math.max(20, Math.round((a.avg / maxAvg) * 100))
    }));
    return { avgRent, count, areaBars };
  }, [mapProperties]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (locationBoxRef.current && !locationBoxRef.current.contains(e.target)) {
        setShowLocationDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const availableLocations = useMemo(() => {
    if (!mapProperties.length) return FALLBACK_LOCATIONS;
    const counts = new Map();
    for (const prop of mapProperties) {
      const loc = prop.location?.trim();
      if (!loc) continue;
      counts.set(loc, (counts.get(loc) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [mapProperties]);

  const filteredLocations = useMemo(() => {
    const q = searchLocation.trim().toLowerCase();
    if (!q) return availableLocations.slice(0, 8);
    const matches = availableLocations.filter((loc) => loc.name.toLowerCase().includes(q));
    return (matches.length > 0 ? matches : availableLocations).slice(0, 8);
  }, [availableLocations, searchLocation]);

  const handleHomeMapClick = (coords) => {
    if (!coords) return;
    navigate(`/properties?lat=${coords.lat}&lng=${coords.lng}&radius=5`);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchLocation && searchLocation.trim()) params.set('location', searchLocation.trim());
    if (searchBudget) {
      const cleanBudget = String(searchBudget).replace(/[^0-9.]/g, '');
      if (cleanBudget) params.set('maxPrice', cleanBudget);
    }
    if (searchType) params.set('type', searchType);
    navigate(`/properties?${params.toString()}`);
  };

  return (
    <div>
      {/* Hero */}
      <section
        className="relative"
        style={{ background: 'linear-gradient(180deg, var(--surface-tint) 0%, var(--bg) 70%)' }}
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-6 pt-14 sm:pt-20 pb-16 grid lg:grid-cols-[1.1fr_0.9fr] gap-12 items-center">
          <div>
            <span className="badge badge-accent mb-5">
              <Sparkles className="w-3 h-3" /> AI-matched listings, updated daily
            </span>
            <h1
              className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] leading-[1.05] font-semibold mb-5"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              A rental search that learns what you actually want.
            </h1>
            <p className="text-base sm:text-lg max-w-xl mb-8" style={{ color: 'var(--ink-soft)' }}>
              Tell SmartRent your budget and neighborhood, and the recommendation engine ranks real listings by fit —
              not just by price. No endless scrolling, no stale ads.
            </p>

            {/* Search form */}
            <form onSubmit={handleSearch} className="surface p-4 sm:p-5 grid sm:grid-cols-[1.4fr_1fr_1fr_auto] gap-3 relative z-20">
              <div ref={locationBoxRef} className="relative">
                <label className="field-label">Location</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} />
                  <input
                    type="text"
                    value={searchLocation}
                    onFocus={() => setShowLocationDropdown(true)}
                    onChange={(e) => {
                      setSearchLocation(e.target.value);
                      setShowLocationDropdown(true);
                    }}
                    placeholder="Gulberg, Bahria Town, Askari..."
                    autoComplete="off"
                    className="input has-icon-left pl-10"
                  />
                </div>
                {showLocationDropdown && filteredLocations.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border shadow-lg max-h-60 overflow-y-auto z-50"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    {filteredLocations.map((loc) => (
                      <button
                        key={loc.name}
                        type="button"
                        onClick={() => {
                          setSearchLocation(loc.name);
                          setShowLocationDropdown(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:opacity-80 transition-opacity border-b last:border-b-0"
                        style={{ borderColor: 'var(--border-soft)', color: 'var(--ink)' }}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                          <span className="truncate">{loc.name}</span>
                        </span>
                        {loc.count !== null && (
                          <span className="text-[11px] font-semibold flex-shrink-0" style={{ color: 'var(--ink-faint)' }}>
                            {loc.count}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="field-label">Max budget (PKR)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={searchBudget}
                  onChange={(e) => setSearchBudget(e.target.value)}
                  placeholder="50,000"
                  className="input"
                />
              </div>
              <div>
                <label className="field-label">Type</label>
                <select value={searchType} onChange={(e) => setSearchType(e.target.value)} className="input">
                  <option value="">Any</option>
                  <option value="Apartment">Apartment</option>
                  <option value="House">House</option>
                  <option value="Upper Portion">Upper Portion</option>
                  <option value="Lower Portion">Lower Portion</option>
                  <option value="Villa">Villa</option>
                  <option value="Studio">Studio</option>
                </select>
              </div>
              <div className="flex items-end">
                <button type="submit" className="btn btn-primary btn-block sm:w-auto h-[42px] mt-auto">
                  <Search className="w-4 h-4" /> Search
                </button>
              </div>
            </form>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs font-medium" style={{ color: 'var(--ink-faint)' }}>Popular:</span>
              {QUICK_LOCATIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => navigate(`/properties?location=${encodeURIComponent(item.query)}`)}
                  className="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors hover:opacity-80"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Market Pulse widget */}
          <div className="surface p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span className="font-semibold text-sm" style={{ color: 'var(--ink)' }}>Market pulse</span>
              </div>
              <span className="badge badge-success">{marketPulse.count} active</span>
            </div>
            <p className="text-3xl font-bold mb-1" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
              {marketPulse.avgRent > 0 ? `PKR ${marketPulse.avgRent.toLocaleString()}` : 'Loading…'}
              {marketPulse.avgRent > 0 && (
                <span className="text-sm font-medium" style={{ color: 'var(--ink-soft)' }}>/mo avg</span>
              )}
            </p>
            <p className="text-xs mb-5" style={{ color: 'var(--ink-faint)' }}>
              Average asking rent across {marketPulse.count || 'active'} verified listings right now.
            </p>
            <div className="flex items-end gap-1.5 h-20">
              {(marketPulse.areaBars.length > 0
                ? marketPulse.areaBars
                : [{ name: 'Loading', pct: 40, avg: 0 }]
              ).map((bar, i, arr) => (
                <div
                  key={bar.name}
                  title={`${bar.name}: PKR ${bar.avg.toLocaleString()}/mo avg`}
                  className="flex-1 rounded-t transition-all"
                  style={{
                    height: `${bar.pct}%`,
                    background: i === arr.length - 1 ? 'var(--brand)' : 'var(--surface-tint-strong)'
                  }}
                />
              ))}
            </div>
            <p className="text-[11px] mt-3 truncate" style={{ color: 'var(--ink-faint)' }}>
              {marketPulse.areaBars.length > 0
                ? `Top areas: ${marketPulse.areaBars.map((a) => a.name).join(' · ')}`
                : 'Computing live neighborhood averages…'}
            </p>
          </div>
        </div>
      </section>

      {/* Compact Map Section */}
      <section className="max-w-7xl mx-auto px-5 sm:px-6 pt-8 pb-4">
        <div className="surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <MapIcon className="w-4 h-4" style={{ color: 'var(--brand)' }} />
              <div>
                <h2 className="text-base sm:text-lg font-semibold leading-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                  Explore rentals on the map
                </h2>
                <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                  Click any pin to preview or click an area to search nearby ({mapProperties.length} listings)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMapMinimized((prev) => !prev)}
                className="btn btn-ghost btn-sm flex items-center gap-1 text-xs"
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
              <Link to="/properties" className="btn btn-secondary btn-sm text-xs inline-flex items-center gap-1">
                Full search <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
          {!mapMinimized && (
            <div className="h-[280px] sm:h-[320px]">
              <PropertiesRadiusMap
                properties={mapProperties}
                onCenterChange={handleHomeMapClick}
                className="min-h-[260px]"
                hintText="Click anywhere on the map to search properties in a 5 km radius"
              />
            </div>
          )}
        </div>
      </section>

      {/* Curated / Featured section */}
      <section className="max-w-7xl mx-auto px-5 sm:px-6 py-16">
        <div className="flex items-end justify-between mb-7">
          <div>
            <h2 className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
              {recommendations.length > 0 ? 'Curated for you' : 'Featured rentals'}
            </h2>
            <p className="text-sm mt-1" style={{ color: 'var(--ink-soft)' }}>
              {recommendations.length > 0
                ? 'Ranked by the recommendation engine against your saved preferences.'
                : 'Latest verified rental listings available right now.'}
            </p>
          </div>
          <Link to="/properties" className="hidden sm:inline-flex items-center gap-1 text-sm font-semibold" style={{ color: 'var(--brand)' }}>
            Browse all <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {loadingRecs && loadingProps ? (
          <p className="text-sm" style={{ color: 'var(--ink-faint)' }}>Loading listings…</p>
        ) : (recommendations.length > 0 ? recommendations : mapProperties).length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {(recommendations.length > 0 ? recommendations : mapProperties).slice(0, 6).map((prop) => (
              <PropertyCard
                key={prop._id}
                prop={prop}
                isSaved={savedIds.includes(prop._id)}
                onToggle={handleBookmarkToggle}
              />
            ))}
          </div>
        ) : (
          <div className="surface p-8 text-center">
            <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>No listings available right now.</p>
          </div>
        )}
      </section>
    </div>
  );
};

export default Home;
