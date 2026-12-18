import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Calendar, Bell, Sparkles, BarChart3, PlusSquare, LayoutDashboard } from 'lucide-react';
import { API_BASE, getStoredToken } from '../../utils/apiConfig';
import { getStoredUser } from '../../utils/authStorage';

export default function HomeQuickStrip({ savedCount = 0 }) {
  const token = getStoredToken();
  const user = getStoredUser();
  const role = user?.role || 'renter';
  const isOwner = role === 'owner';
  const isAdmin = role === 'admin';

  const [counts, setCounts] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;

    const loadCounts = async () => {
      try {
        if (isOwner) {
          const res = await fetch(`${API_BASE}/owner/analytics?_t=${Date.now()}`, {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await res.json().catch(() => null);
          if (active && res.ok && data?.success && data?.data?.totals) {
            const t = data.data.totals;
            setCounts({
              totalListings: Number(t.totalListings) || 0,
              pendingRequests: (Number(t.pendingBookings) || 0) + (Number(t.totalVisitsRequested) || 0)
            });
          }
        } else {
          const [visitsRes, searchRes] = await Promise.all([
            fetch(`${API_BASE}/visits?limit=1&_t=${Date.now()}`, {
              cache: 'no-store',
              headers: { Authorization: `Bearer ${token}` }
            }).catch(() => null),
            fetch(`${API_BASE}/saved-searches?_t=${Date.now()}`, {
              cache: 'no-store',
              headers: { Authorization: `Bearer ${token}` }
            }).catch(() => null)
          ]);

          const visitsData = visitsRes ? await visitsRes.json().catch(() => null) : null;
          const searchData = searchRes ? await searchRes.json().catch(() => null) : null;

          if (!active) return;

          const upcomingVisits = visitsData?.success
            ? Number(visitsData.data?.pagination?.total ?? visitsData.data?.visits?.length ?? 0)
            : null;
          const savedSearches = searchData?.success
            ? Number(searchData.data?.savedSearches?.length ?? 0)
            : null;

          setCounts({ upcomingVisits, savedSearches });
        }
      } catch {
        // Leave counts null on network error so no fake zeros appear
      }
    };

    loadCounts();
    return () => {
      active = false;
    };
  }, [token, isOwner]);

  if (!token) return null;

  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'Account';

  return (
    <section
      aria-label="Your quick actions"
      className="border-b"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
    >
      <div className="w-full px-5 sm:px-6 lg:px-10 py-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs sm:text-sm font-medium" style={{ color: 'var(--ink-soft)' }}>
          Signed in as <span className="font-semibold" style={{ color: 'var(--ink)' }}>{firstName}</span>
        </p>

        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin" className="btn btn-primary btn-sm">
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin dashboard</span>
            </Link>
            <Link to="/add-property" className="btn btn-secondary btn-sm">
              <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List a property</span>
            </Link>
          </div>
        ) : isOwner ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/owner/dashboard" className="btn btn-secondary btn-sm">
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Owner dashboard
                {typeof counts?.totalListings === 'number' ? ` (${counts.totalListings})` : ''}
              </span>
            </Link>
            <Link to="/visits" className="btn btn-secondary btn-sm">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Requests
                {typeof counts?.pendingRequests === 'number' ? ` (${counts.pendingRequests})` : ''}
              </span>
            </Link>
            <Link to="/add-property" className="btn btn-primary btn-sm">
              <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List a property</span>
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/saved" className="btn btn-secondary btn-sm">
              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved ({savedCount})</span>
            </Link>
            <Link to="/visits" className="btn btn-secondary btn-sm">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Visits
                {typeof counts?.upcomingVisits === 'number' ? ` (${counts.upcomingVisits})` : ''}
              </span>
            </Link>
            <Link to="/saved-searches" className="btn btn-secondary btn-sm">
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Saved searches
                {typeof counts?.savedSearches === 'number' ? ` (${counts.savedSearches})` : ''}
              </span>
            </Link>
            <Link to="/recommendations" className="btn btn-primary btn-sm">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI matches</span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

