import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Building2 } from 'lucide-react';
import PropertyCard from '../PropertyCard';
import StateCard from '../StateCard';
import { API_BASE, getStoredToken } from '../../utils/apiConfig';

const SHOWCASE_TABS = [
  { id: 'curated', label: 'Recommended', sortParam: 'popular' },
  { id: 'popular', label: 'Most viewed', sortParam: 'popular' },
  { id: 'newest', label: 'Newest', sortParam: 'newest' },
  { id: 'budget', label: 'Lowest rent', sortParam: 'price_asc' }
];

export default function HomeTabbedListings({ savedIds = [], onSaveToggle }) {
  const [activeTab, setActiveTab] = useState('curated');
  const [tabCache, setTabCache] = useState({});
  const fetchedTabsRef = useRef(new Set());
  const tabRefs = useRef({});

  const loadTab = useCallback(async (tabId, { force = false } = {}) => {
    if (!force && fetchedTabsRef.current.has(tabId)) return;
    fetchedTabsRef.current.add(tabId);

    setTabCache((prev) => ({
      ...prev,
      [tabId]: { items: prev[tabId]?.items || [], loading: true, error: '' }
    }));

    const token = getStoredToken();
    try {
      let items = [];
      if (tabId === 'curated' && token) {
        const recRes = await fetch(`${API_BASE}/recommendations?_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const recData = await recRes.json().catch(() => null);
        if (recRes.status === 429) {
          throw new Error(
            recData?.message ||
              'Too many recommendation requests. Wait a minute and try again.'
          );
        }
        if (recRes.ok && recData?.success) {
          items = recData.data?.recommendations || [];
        }
      }

      if (items.length === 0) {
        const sortParam =
          tabId === 'newest' ? 'newest' : tabId === 'budget' ? 'price_asc' : 'popular';
        const res = await fetch(`${API_BASE}/properties?sort=${sortParam}&limit=6&_t=${Date.now()}`, {
          cache: 'no-store'
        });
        const data = await res.json().catch(() => null);
        if (res.status === 429) {
          throw new Error(
            data?.message || 'Too many requests right now. Wait a minute and try again.'
          );
        }
        if (!res.ok) throw new Error(data?.message || `Server responded with ${res.status}`);
        if (!data?.success) throw new Error(data?.message || 'Could not load listings');
        items = data.data?.properties || data.properties || [];
      }

      setTabCache((prev) => ({
        ...prev,
        [tabId]: { items: items.slice(0, 6), loading: false, error: '' }
      }));
    } catch (err) {
      fetchedTabsRef.current.delete(tabId);
      setTabCache((prev) => ({
        ...prev,
        [tabId]: {
          items: [],
          loading: false,
          error: err?.message || 'Unable to load listings right now.'
        }
      }));
    }
  }, []);

  useEffect(() => {
    loadTab(activeTab);
  }, [activeTab, loadTab]);

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % SHOWCASE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + SHOWCASE_TABS.length) % SHOWCASE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = SHOWCASE_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = SHOWCASE_TABS[nextIdx];
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  const currentTabConfig = SHOWCASE_TABS.find((t) => t.id === activeTab) || SHOWCASE_TABS[0];
  const currentState = tabCache[activeTab] || { items: [], loading: true, error: '' };
  const viewAllUrl =
    activeTab === 'curated' && getStoredToken()
      ? '/recommendations'
      : `/properties?sort=${currentTabConfig.sortParam}`;

  return (
    <section aria-labelledby="home-showcase-heading" className="w-full px-5 sm:px-6 lg:px-10 py-12 border-t" style={{ borderColor: 'var(--border-soft)' }}>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
        <div className="space-y-1">
          <h2
            id="home-showcase-heading"
            className="text-2xl sm:text-3xl font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
          >
            Available rentals across Lahore
          </h2>
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            Sorted by real views, newest postings, or lowest monthly rent.
          </p>
        </div>

        <Link
          to={viewAllUrl}
          className="inline-flex items-center min-h-[44px] text-sm font-semibold hover:underline shrink-0"
          style={{ color: 'var(--brand)' }}
        >
          View all listings
        </Link>
      </div>

      {/* Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Listing showcase categories"
        className="flex items-center gap-6 overflow-x-auto border-b mb-6"
        style={{ borderColor: 'var(--border)' }}
      >
        {SHOWCASE_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className="min-h-[44px] py-2.5 text-sm whitespace-nowrap transition cursor-pointer shrink-0 border-b-2 -mb-px"
              style={
                isSelected
                  ? {
                      borderColor: 'var(--brand)',
                      color: 'var(--brand-strong)',
                      fontWeight: 700
                    }
                  : {
                      borderColor: 'transparent',
                      color: 'var(--ink-soft)',
                      fontWeight: 500
                    }
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Panel */}
      <div
        id={`tabpanel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
      >
        {currentState.loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="listing-card animate-pulse flex flex-col">
                <div className="aspect-[16/10]" style={{ background: 'var(--surface-tint)' }} />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-20 rounded" style={{ background: 'var(--surface-tint)' }} />
                  <div className="h-5 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                  <div className="h-4 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
                  <div className="h-3 w-2/3 rounded" style={{ background: 'var(--surface-tint)' }} />
                </div>
              </div>
            ))}
          </div>
        ) : currentState.error ? (
          <StateCard
            icon={AlertCircle}
            tone="error"
            title="Could not load listings"
            description={currentState.error}
            actionLabel="Try again"
            onAction={() => loadTab(activeTab, { force: true })}
          />
        ) : currentState.items.length === 0 ? (
          <StateCard
            icon={Building2}
            title="No listings in this view yet"
            description="Browse the full property directory to explore available homes across Lahore."
            actionLabel="Browse all listings"
            actionTo="/properties"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {currentState.items.map((prop) => (
              <PropertyCard
                key={prop._id}
                property={prop}
                isSaved={savedIds.includes(prop._id)}
                onSaveToggle={onSaveToggle}
                reason={prop.reason}
                matchReasons={prop.matchReasons}
                showAnalytics
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
