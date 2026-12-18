import React, { useEffect, useMemo, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import {
  Search,
  MapPin,
  Wallet,
  Home as HomeIcon,
  Building2,
  Building,
  Layers,
  Castle,
  DoorOpen,
  AlertCircle,
  TrendingUp
} from 'lucide-react';
import StateCard from '../components/StateCard';
import HomeQuickStrip from '../components/home/HomeQuickStrip';
import HomeRentCalculator from '../components/home/HomeRentCalculator';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { LAHORE_LANDMARKS } from '../utils/landmarks';

const HomeMapPreview = lazy(() => import('../components/home/HomeMapPreview'));
const HomeTabbedListings = lazy(() => import('../components/home/HomeTabbedListings'));
const HomeLowerSections = lazy(() => import('../components/home/HomeLowerSections'));

const AREA_OPTIONS = ['DHA', 'Gulberg', 'Bahria Town', 'Johar Town', 'Askari 10', 'Askari 11'];

const TYPE_META = {
  House: { icon: HomeIcon, tagline: 'Independent homes' },
  Apartment: { icon: Building2, tagline: 'Multi-storey flats' },
  'Upper Portion': { icon: Layers, tagline: 'Upper floor units' },
  'Lower Portion': { icon: Building, tagline: 'Ground floor units' },
  Villa: { icon: Castle, tagline: 'Larger family villas' },
  Studio: { icon: DoorOpen, tagline: 'Single-room studios' }
};

const BUDGET_TIERS = [
  { key: 'under30000', maxPrice: 30000, label: 'Under PKR 30k' },
  { key: 'under50000', maxPrice: 50000, label: 'Under PKR 50k' },
  { key: 'under80000', maxPrice: 80000, label: 'Under PKR 80k' },
  { key: 'under120000', maxPrice: 120000, label: 'Under PKR 120k' }
];

const QUICK_SEARCH_CHIPS = [
  { label: 'DHA 3 bed', to: '/properties?location=DHA&bedrooms=3' },
  {
    label: 'Near LUMS',
    to: `/properties?landmark=lums&lat=${LAHORE_LANDMARKS[0].lat}&lng=${LAHORE_LANDMARKS[0].lng}&radius=3`
  },
  { label: 'Furnished Gulberg', to: '/properties?location=Gulberg&amenities=Furnished' },
  { label: 'Under 50k', to: '/properties?maxPrice=50000' }
];

const HERO_AI_PROMPTS = [
  { label: '2 bed apartment in Gulberg under 60k', isUrdu: false },
  { label: 'گلبرگ میں 60 ہزار تک فلیٹ', isUrdu: true }
];

const MapFallback = () => (
  <div className="w-full px-5 sm:px-6 lg:px-10 py-12">
    <div className="h-[340px] rounded-xl animate-pulse border" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }} />
  </div>
);

const TabbedFallback = () => (
  <div className="w-full px-5 sm:px-6 lg:px-10 py-12">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {[1, 2, 3].map((n) => (
        <div key={n} className="listing-card animate-pulse flex flex-col">
          <div className="aspect-[16/10]" style={{ background: 'var(--surface-tint)' }} />
          <div className="p-4 space-y-2.5">
            <div className="h-3 w-20 rounded" style={{ background: 'var(--surface-tint)' }} />
            <div className="h-5 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
            <div className="h-4 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
          </div>
        </div>
      ))}
    </div>
  </div>
);

const LowerFallback = () => (
  <div className="w-full px-5 sm:px-6 lg:px-10 py-10">
    <div className="h-44 animate-pulse rounded-xl border" style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }} />
  </div>
);

const Home = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [searchLocation, setSearchLocation] = useState('');
  const [searchBudget, setSearchBudget] = useState('');
  const [searchType, setSearchType] = useState('');
  const [showLocationDropdown, setShowLocationDropdown] = useState(false);
  const locationBoxRef = useRef(null);

  const [savedIds, setSavedIds] = useState([]);
  const [homeStats, setHomeStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');

  const fetchHomeStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError('');
    try {
      const res = await fetch(`${API_BASE}/properties/home-stats?_t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) throw new Error(`Server responded with ${res.status}`);
      const data = await res.json();
      if (!data.success || !data.data) {
        throw new Error(data.message || 'Could not load marketplace statistics');
      }
      setHomeStats(data.data);
    } catch (err) {
      console.error('Failed to fetch home stats:', err);
      setStatsError(err?.message || 'Unable to load live market numbers.');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHomeStats();
  }, [fetchHomeStats, location.key]);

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

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (locationBoxRef.current && !locationBoxRef.current.contains(e.target)) {
        setShowLocationDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleBookmarkToggle = useCallback((id, isSaved) => {
    setSavedIds((prev) => (isSaved ? [...prev, id] : prev.filter((x) => x !== id)));
  }, []);

  const areaSuggestions = useMemo(() => {
    const list = homeStats?.byArea
      ? homeStats.byArea.map((a) => ({ name: `${a.area}, Lahore`, count: a.count }))
      : AREA_OPTIONS.map((area) => ({ name: `${area}, Lahore`, count: null }));
    const q = searchLocation.trim().toLowerCase();
    if (!q) return list;
    const matches = list.filter((item) => item.name.toLowerCase().includes(q));
    return matches.length > 0 ? matches : list;
  }, [homeStats, searchLocation]);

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

  const openChatbotPrompt = (prompt) => {
    window.dispatchEvent(
      new CustomEvent('smartrent:open-chatbot', {
        detail: { prompt }
      })
    );
  };

  const activeTotal = homeStats?.totals?.active || 0;
  const verifiedCount = homeStats?.verifiedCount || 0;
  const marketTotals = homeStats?.totals || {};

  const pulseAreas = useMemo(() => {
    const raw = homeStats?.byArea
      ? [...homeStats.byArea]
      : AREA_OPTIONS.map((area) => ({ area, count: 0, avgRent: null }));
    return raw.sort((a, b) => {
      const aVal = a.count > 0 && Number.isFinite(a.avgRent) ? a.avgRent : -1;
      const bVal = b.count > 0 && Number.isFinite(b.avgRent) ? b.avgRent : -1;
      return bVal - aVal;
    });
  }, [homeStats]);

  const maxAreaAvgRent = useMemo(() => {
    const maxVal = Math.max(...pulseAreas.map((a) => (a.count > 0 && a.avgRent ? a.avgRent : 0)), 1);
    return maxVal;
  }, [pulseAreas]);

  return (
    <div>
      {/* 1. Asymmetric Hero + Large Real Featured Listing Photography */}
      <section
        className="border-b"
        style={{ background: 'var(--bg)', borderColor: 'var(--border)' }}
      >
        <div className="w-full px-5 sm:px-6 lg:px-10 py-10 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left: Headline, Single Search Bar, Quick Chips & Ask AI Chips */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              {activeTotal > 0 && (
                <p className="text-xs sm:text-sm font-semibold tabular-nums" style={{ color: 'var(--brand-strong)' }}>
                  {activeTotal} active {activeTotal === 1 ? 'listing' : 'listings'} in Lahore
                  {verifiedCount > 0 ? `, including ${verifiedCount} verified` : ''}
                </p>
              )}

              <h1
                className="text-3xl sm:text-5xl lg:text-[3.15rem] font-bold leading-[1.08]"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', letterSpacing: '-0.028em' }}
              >
                Rent a home in Lahore with real market context.
              </h1>

              <p className="text-base sm:text-lg max-w-2xl leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                Search active houses, portions, and flats across DHA, Gulberg, Bahria Town, and Johar Town. Compare asking rents against local listings and book visits directly with owners.
              </p>
            </div>

            {/* Search Bar */}
            <form
              onSubmit={handleSearch}
              className="p-3.5 sm:p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.45fr_1fr_0.95fr_auto] gap-3 relative z-20"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <div ref={locationBoxRef} className="relative sm:col-span-2 lg:col-span-1">
                <label htmlFor="home-search-location" className="field-label">
                  Area or address
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--ink-faint)' }}
                    aria-hidden="true"
                  />
                  <input
                    id="home-search-location"
                    type="text"
                    value={searchLocation}
                    onFocus={() => setShowLocationDropdown(true)}
                    onChange={(e) => {
                      setSearchLocation(e.target.value);
                      setShowLocationDropdown(true);
                    }}
                    placeholder="Gulberg, DHA, Bahria Town..."
                    autoComplete="off"
                    className="input has-icon-left pl-10"
                  />
                </div>
                {showLocationDropdown && areaSuggestions.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-full mt-1.5 rounded-lg border shadow-lg max-h-60 overflow-y-auto z-50"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    {areaSuggestions.map((loc) => (
                      <button
                        key={loc.name}
                        type="button"
                        onClick={() => {
                          setSearchLocation(loc.name);
                          setShowLocationDropdown(false);
                        }}
                        className="w-full min-h-[44px] text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-[var(--surface-tint)] transition border-b last:border-b-0"
                        style={{ borderColor: 'var(--border-soft)', color: 'var(--ink)' }}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                          <span className="truncate">{loc.name}</span>
                        </span>
                        {loc.count !== null && (
                          <span className="text-[11px] font-semibold shrink-0 tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                            {loc.count}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="home-search-budget" className="field-label">
                  Max rent (PKR)
                </label>
                <input
                  id="home-search-budget"
                  type="text"
                  inputMode="numeric"
                  value={searchBudget}
                  onChange={(e) => setSearchBudget(e.target.value)}
                  placeholder="50,000"
                  className="input"
                />
              </div>

              <div>
                <label htmlFor="home-search-type" className="field-label">
                  Home type
                </label>
                <select
                  id="home-search-type"
                  value={searchType}
                  onChange={(e) => setSearchType(e.target.value)}
                  className="input"
                >
                  <option value="">Any type</option>
                  {Object.keys(TYPE_META).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end sm:col-span-2 lg:col-span-1">
                <button type="submit" className="btn btn-primary btn-block lg:w-auto mt-auto">
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Search listings</span>
                </button>
              </div>
            </form>

            {/* Quick Search Chips + Ask AI Chips */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
                  Quick filters:
                </span>
                {QUICK_SEARCH_CHIPS.map((chip) => (
                  <Link
                    key={chip.label}
                    to={chip.to}
                    className="inline-flex items-center min-h-[36px] px-3 py-1 rounded-md border text-xs font-semibold transition hover:border-[var(--brand)]"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink)' }}
                  >
                    {chip.label}
                  </Link>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--accent-strong)' }}>
                  Ask assistant:
                </span>
                {HERO_AI_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => openChatbotPrompt(item.label)}
                    dir={item.isUrdu ? 'rtl' : 'ltr'}
                    lang={item.isUrdu ? 'ur' : undefined}
                    className={`inline-flex items-center min-h-[36px] px-3 py-1 rounded-md border text-xs font-medium transition hover:border-[var(--accent)] cursor-pointer ${
                      item.isUrdu ? 'font-urdu' : ''
                    }`}
                    style={{ background: 'var(--accent-soft)', borderColor: 'var(--border)', color: 'var(--accent-strong)' }}
                  >
                    &ldquo;{item.label}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live Lahore Rent Pulse */}
          <div className="lg:col-span-5">
            {statsLoading ? (
              <div
                className="rounded-2xl border p-5 sm:p-6 space-y-5 animate-pulse"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div className="space-y-1.5">
                  <div className="h-5 w-40 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                  <div className="h-3.5 w-56 rounded" style={{ background: 'var(--surface-tint)' }} />
                </div>
                <div className="grid grid-cols-3 gap-3 py-3 border-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="space-y-1.5">
                      <div className="h-3 w-12 rounded" style={{ background: 'var(--surface-tint)' }} />
                      <div className="h-4 w-20 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                    </div>
                  ))}
                </div>
                <div className="space-y-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="space-y-1.5">
                      <div className="h-3.5 w-full rounded" style={{ background: 'var(--surface-tint)' }} />
                      <div className="h-2 w-full rounded-full" style={{ background: 'var(--surface-tint-strong)' }} />
                    </div>
                  ))}
                </div>
              </div>
            ) : activeTotal === 0 ? (
              <StateCard
                icon={TrendingUp}
                title="No active market data yet"
                description="Browse all Lahore listings or estimate rent for a specific home below."
                actionLabel="Browse listings"
                actionTo="/properties"
              />
            ) : (
              <div
                className="rounded-2xl border p-5 sm:p-6 space-y-4"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                  boxShadow: 'var(--shadow-hero)'
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold" style={{ color: 'var(--ink)' }}>
                      Lahore rent pulse
                    </h2>
                    <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                      Live monthly averages from {activeTotal} active {activeTotal === 1 ? 'listing' : 'listings'}
                    </p>
                  </div>
                  <a
                    href="#rent-calculator"
                    className="text-xs font-semibold hover:underline shrink-0 py-1"
                    style={{ color: 'var(--brand)' }}
                  >
                    Fair rent check
                  </a>
                </div>

                {/* Min / Average / Max Summary */}
                <div
                  className="grid grid-cols-3 divide-x border-y py-3"
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  <div className="pr-3">
                    <span className="text-[11px] block" style={{ color: 'var(--ink-soft)' }}>
                      Lowest
                    </span>
                    <span className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 block" style={{ color: 'var(--ink)' }}>
                      {marketTotals.minRent ? `PKR ${marketTotals.minRent.toLocaleString()}` : '—'}
                    </span>
                  </div>
                  <div className="px-3" style={{ borderColor: 'var(--border-soft)' }}>
                    <span className="text-[11px] block" style={{ color: 'var(--ink-soft)' }}>
                      Lahore avg
                    </span>
                    <span className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 block" style={{ color: 'var(--brand-strong)' }}>
                      {marketTotals.avgRent ? `PKR ${marketTotals.avgRent.toLocaleString()}` : '—'}
                    </span>
                  </div>
                  <div className="pl-3" style={{ borderColor: 'var(--border-soft)' }}>
                    <span className="text-[11px] block" style={{ color: 'var(--ink-soft)' }}>
                      Highest
                    </span>
                    <span className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 block" style={{ color: 'var(--ink)' }}>
                      {marketTotals.maxRent ? `PKR ${marketTotals.maxRent.toLocaleString()}` : '—'}
                    </span>
                  </div>
                </div>

                {/* Neighborhood Proportional Bars */}
                <div className="space-y-1">
                  {pulseAreas.map((item) => {
                    const hasRent = item.count > 0 && Number.isFinite(item.avgRent);
                    const pct = hasRent
                      ? Math.max(12, Math.round((item.avgRent / maxAreaAvgRent) * 100))
                      : 0;
                    return (
                      <Link
                        key={item.area}
                        to={`/properties?location=${encodeURIComponent(item.area)}`}
                        className="block rounded-lg px-2.5 py-2 -mx-2.5 transition hover:bg-[var(--surface-tint)]"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                            {item.area}{' '}
                            <span className="text-[11px] font-normal tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                              ({item.count})
                            </span>
                          </span>
                          <span
                            className="text-xs sm:text-sm font-bold tabular-nums shrink-0"
                            style={{ color: hasRent ? 'var(--brand-strong)' : 'var(--ink-faint)' }}
                          >
                            {hasRent ? `PKR ${item.avgRent.toLocaleString()}/mo` : 'No active listings'}
                          </span>
                        </div>
                        <div
                          className="h-2 w-full rounded-full overflow-hidden mt-1.5"
                          style={{ background: 'var(--surface-tint-strong)' }}
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              background: 'var(--brand)'
                            }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>

                <p className="text-[11px] pt-1" style={{ color: 'var(--ink-faint)' }}>
                  Select any neighborhood to browse its active listings, or check a specific home below.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Conditional Logged-In Quick-Action Strip */}
      <HomeQuickStrip savedCount={savedIds.length} />

      {/* 3. Hairline Budgets + Lahore Landmarks Strip */}
      <section
        aria-label="Quick budgets and Lahore landmarks"
        className="border-b"
        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
      >
        <div className="w-full px-5 sm:px-6 lg:px-10 py-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Wallet className="w-4 h-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                Browse by monthly budget
              </h2>
            </div>

            {statsLoading ? (
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-10 w-32 rounded-md animate-pulse"
                    style={{ background: 'var(--surface-tint)' }}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {BUDGET_TIERS.map((tier) => {
                  const count = homeStats?.budget?.[tier.key];
                  return (
                    <Link
                      key={tier.key}
                      to={`/properties?maxPrice=${tier.maxPrice}`}
                      className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-md border text-xs sm:text-sm font-semibold transition hover:border-[var(--brand)]"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink)' }}
                    >
                      <span>{tier.label}</span>
                      {typeof count === 'number' && (
                        <span
                          className="px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums"
                          style={{ background: 'var(--brand-soft)', color: 'var(--brand-strong)' }}
                        >
                          {count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-4 border-t"
            style={{ borderColor: 'var(--border-soft)' }}
          >
            <div className="flex items-center gap-2 shrink-0">
              <MapPin className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                Rent near Lahore landmarks
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {LAHORE_LANDMARKS.slice(0, 7).map((lm) => (
                <Link
                  key={lm.id}
                  to={`/properties?landmark=${encodeURIComponent(lm.id)}&lat=${lm.lat}&lng=${lm.lng}&radius=3`}
                  className="inline-flex items-center min-h-[38px] px-3 py-1 rounded-md border text-xs font-medium transition hover:border-[var(--accent)]"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink)' }}
                >
                  {lm.name.split(' (')[0]}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Stats Error Banner */}
      {statsError && !statsLoading && (
        <div className="w-full px-5 sm:px-6 lg:px-10 pt-8">
          <StateCard
            icon={AlertCircle}
            tone="error"
            title="Live market counts unavailable"
            description={statsError}
            actionLabel="Try again"
            onAction={fetchHomeStats}
          />
        </div>
      )}

      {/* 4. Asymmetric Full-Bleed Photo Grid: Lahore Neighborhoods */}
      <section aria-labelledby="home-areas-heading" className="w-full px-5 sm:px-6 lg:px-10 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div className="space-y-1">
            <h2
              id="home-areas-heading"
              className="text-2xl sm:text-3xl font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Lahore neighborhoods
            </h2>
            <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
              Real listing counts and average asking rents across six residential pockets.
            </p>
          </div>
          <Link
            to="/properties"
            className="inline-flex items-center min-h-[44px] text-sm font-semibold hover:underline"
            style={{ color: 'var(--brand)' }}
          >
            Browse all areas
          </Link>
        </div>

        {statsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`${idx < 2 ? 'lg:col-span-6 aspect-[16/9]' : 'lg:col-span-3 aspect-[4/3]'} rounded-xl animate-pulse border`}
                style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            {(homeStats?.byArea || AREA_OPTIONS.map((area) => ({ area, count: null, avgRent: null, coverImage: null }))).map(
              (item, idx) => {
                const isLead = idx < 2;
                const hasListings = typeof item.count === 'number' && item.count > 0;
                const hasCover = Boolean(item.coverImage);

                return (
                  <Link
                    key={item.area}
                    to={`/properties?location=${encodeURIComponent(item.area)}`}
                    className={`${isLead ? 'lg:col-span-6 aspect-[16/10]' : 'lg:col-span-3 aspect-[4/3]'} relative rounded-xl overflow-hidden border group flex items-end transition hover:border-[var(--brand)]`}
                    style={{
                      background: 'var(--surface-tint)',
                      borderColor: 'var(--border)'
                    }}
                  >
                    {hasCover ? (
                      <img
                        src={item.coverImage}
                        alt={`${item.area}, Lahore rentals`}
                        loading="lazy"
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div
                        className="absolute inset-0 flex items-center justify-center opacity-25"
                        style={{ color: 'var(--ink-faint)' }}
                        aria-hidden="true"
                      >
                        <Building2 className="w-10 h-10" />
                      </div>
                    )}

                    <div
                      className="relative z-10 w-full p-4 sm:p-5 flex items-end justify-between gap-3"
                      style={
                        hasCover
                          ? { background: 'var(--overlay-scrim)', color: 'var(--photo-ink)' }
                          : { background: 'transparent', color: 'var(--ink)' }
                      }
                    >
                      <div className="min-w-0">
                        <h3 className="text-lg sm:text-xl font-bold truncate">
                          {item.area}
                        </h3>
                        <p className="text-xs opacity-90 tabular-nums mt-0.5">
                          {typeof item.count === 'number'
                            ? `${item.count} active ${item.count === 1 ? 'listing' : 'listings'}`
                            : 'View listings'}
                        </p>
                      </div>

                      {hasListings && item.avgRent && (
                        <div className="text-right shrink-0">
                          <span className="text-[11px] block opacity-80">Avg rent</span>
                          <span className="text-sm font-bold tabular-nums">
                            PKR {item.avgRent.toLocaleString()}
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* 5. Quiet Hairline Grid: Browse by Property Type */}
      <section aria-labelledby="home-types-heading" className="w-full px-5 sm:px-6 lg:px-10 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <h2
            id="home-types-heading"
            className="text-xl sm:text-2xl font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
          >
            Browse by property type
          </h2>
          <Link
            to="/properties"
            className="inline-flex items-center min-h-[44px] text-sm font-semibold hover:underline"
            style={{ color: 'var(--brand)' }}
          >
            All categories
          </Link>
        </div>

        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border rounded-xl overflow-hidden"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          {(homeStats?.byType || Object.keys(TYPE_META).map((type) => ({ type, count: null, avgRent: null }))).map(
            (item) => {
              const meta = TYPE_META[item.type] || { icon: Building2, tagline: 'Rentals' };
              const Icon = meta.icon;
              return (
                <Link
                  key={item.type}
                  to={`/properties?type=${encodeURIComponent(item.type)}`}
                  className="p-4 flex flex-col justify-between gap-3 border-b sm:border-r transition hover:bg-[var(--surface-tint)]"
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon className="w-4 h-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                        {item.count}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                      {item.type}
                    </h3>
                    {item.count > 0 && item.avgRent ? (
                      <p className="text-xs font-semibold tabular-nums mt-0.5" style={{ color: 'var(--brand-strong)' }}>
                        Avg PKR {item.avgRent.toLocaleString()}
                      </p>
                    ) : (
                      <p className="text-xs mt-0.5" style={{ color: 'var(--ink-faint)' }}>
                        {item.count === 0 ? 'No active listings' : meta.tagline}
                      </p>
                    )}
                  </div>
                </Link>
              );
            }
          )}
        </div>
      </section>

      {/* 6. Dedicated Fair Rent Calculator with Visual Range Meter */}
      <HomeRentCalculator />

      {/* 7. Lazy-loaded Compact Interactive Lahore Map Preview */}
      <Suspense fallback={<MapFallback />}>
        <HomeMapPreview listings={homeStats?.mapPreview || []} loading={statsLoading} />
      </Suspense>

      {/* 8. Lazy-loaded Tabbed Listings Showcase */}
      <Suspense fallback={<TabbedFallback />}>
        <HomeTabbedListings savedIds={savedIds} onSaveToggle={handleBookmarkToggle} />
      </Suspense>

      {/* 9. Lazy-loaded Verified Reviews, Capabilities & Solid Landlord Band */}
      <Suspense fallback={<LowerFallback />}>
        <HomeLowerSections topReviews={homeStats?.topReviews || []} />
      </Suspense>
    </div>
  );
};

export default Home;
