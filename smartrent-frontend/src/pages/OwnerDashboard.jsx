import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Eye,
  Bookmark,
  Clock,
  DollarSign,
  Calendar,
  Star,
  Home,
  Pencil,
  ArrowUpDown,
  Loader2,
  AlertCircle,
  AlertTriangle,
  PlusSquare,
  Building2
} from 'lucide-react';
import StateCard from '../components/StateCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';

const OwnerAnalyticsCharts = lazy(() => import('../components/owner/OwnerAnalyticsCharts'));

const SORTABLE_COLUMNS = [
  { key: 'title', label: 'Listing', align: 'left' },
  { key: 'price', label: 'Monthly Rent', align: 'right' },
  { key: 'viewsCount', label: 'Views', align: 'right' },
  { key: 'savesCount', label: 'Saves', align: 'right' },
  { key: 'pendingBookingsCount', label: 'Pending', align: 'right' },
  { key: 'approvedRevenue', label: 'Revenue', align: 'right' },
  { key: 'visitsRequestedCount', label: 'Visits', align: 'right' },
  { key: 'ratingAverage', label: 'Rating', align: 'right' },
  { key: 'status', label: 'Status', align: 'left' }
];

export default function OwnerDashboard() {
  const [listings, setListings] = useState([]);
  const [totals, setTotals] = useState(null);
  const [trend, setTrend] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sortBy, setSortBy] = useState('viewsCount');
  const [sortDir, setSortDir] = useState('desc');
  const [togglingId, setTogglingId] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);

  const fetchAnalytics = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/owner/analytics?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Could not load owner analytics.');
      }
      setListings(data.data?.listings || []);
      setTotals(data.data?.totals || null);
      setTrend(data.data?.trend || {});
    } catch (err) {
      setError(err?.message || 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleSort = (columnKey) => {
    if (sortBy === columnKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(columnKey);
      setSortDir(columnKey === 'title' || columnKey === 'status' ? 'asc' : 'desc');
    }
  };

  const applyStatusUpdate = async (propertyId, nextStatus, confirmActiveBooking = false) => {
    const token = getStoredToken();
    setTogglingId(propertyId);
    try {
      const res = await fetch(`${API_BASE}/properties/${propertyId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          status: nextStatus,
          ...(confirmActiveBooking ? { confirmActiveBooking: true } : {})
        })
      });
      const data = await res.json();

      if (res.status === 409 && data.code === 'ACTIVE_APPROVED_BOOKING') {
        const target = listings.find((l) => l._id === propertyId);
        setConfirmModal({
          propertyId,
          title: target?.title || 'this listing',
          activeCount: data.activeBookingsCount || 1
        });
        return;
      }

      if (data.success && data.data?.property) {
        const updatedStatus = data.data.property.status;
        setListings((prev) =>
          prev.map((item) =>
            item._id === propertyId ? { ...item, status: updatedStatus } : item
          )
        );
        setTotals((prev) => {
          if (!prev) return prev;
          const delta = updatedStatus === 'Available' ? 1 : -1;
          return {
            ...prev,
            availableListings: Math.max(0, prev.availableListings + delta),
            rentedListings: Math.max(0, prev.rentedListings - delta)
          };
        });
        setConfirmModal(null);
        showToast(`Listing marked as ${updatedStatus}.`, 'success');
      } else {
        showToast(data.message || 'Failed to update status.', 'error');
      }
    } catch {
      showToast('Network error while updating listing status.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleClick = (row) => {
    const nextStatus = row.status === 'Rented' ? 'Available' : 'Rented';
    if (nextStatus === 'Available' && row.activeApprovedBookingsCount > 0) {
      setConfirmModal({
        propertyId: row._id,
        title: row.title,
        activeCount: row.activeApprovedBookingsCount
      });
      return;
    }
    applyStatusUpdate(row._id, nextStatus, false);
  };

  const sortedListings = [...listings].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const valA = a[sortBy];
    const valB = b[sortBy];
    if (typeof valA === 'string' || typeof valB === 'string') {
      return String(valA || '').localeCompare(String(valB || '')) * dir;
    }
    return ((Number(valA) || 0) - (Number(valB) || 0)) * dir;
  });

  const kpiCards = totals
    ? [
        {
          label: 'Active Listings',
          value: `${totals.availableListings} / ${totals.totalListings}`,
          sub: `${totals.rentedListings} rented`,
          icon: Home,
          tone: 'brand'
        },
        {
          label: 'Total Views',
          value: totals.totalViews.toLocaleString(),
          sub: 'Cumulative across listings',
          icon: Eye,
          tone: 'accent'
        },
        {
          label: 'Total Saves',
          value: totals.totalSaves.toLocaleString(),
          sub: 'Bookmarked by renters',
          icon: Bookmark,
          tone: 'brand'
        },
        {
          label: 'Pending Requests',
          value: totals.pendingBookings.toLocaleString(),
          sub: `${totals.approvedBookings} approved total`,
          icon: Clock,
          tone: 'gold'
        },
        {
          label: 'Approved Revenue',
          value: `PKR ${totals.approvedRevenue.toLocaleString()}`,
          sub: 'From approved bookings',
          icon: DollarSign,
          tone: 'success'
        },
        {
          label: 'Visits Requested',
          value: totals.visitsRequested.toLocaleString(),
          sub: 'In-person & video tours',
          icon: Calendar,
          tone: 'accent'
        },
        {
          label: 'Average Rating',
          value: totals.averageRating !== null ? `${totals.averageRating.toFixed(1)} / 5` : 'N/A',
          sub: `${totals.totalReviews} verified ${totals.totalReviews === 1 ? 'review' : 'reviews'}`,
          icon: Star,
          tone: 'gold'
        }
      ]
    : [];

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>
            <BarChart3 className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Owner Analytics Dashboard
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
              Live performance, booking demand, visits, and status controls for your listings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/bookings" className="btn btn-secondary btn-sm">
            Booking requests
          </Link>
          <Link to="/visits" className="btn btn-secondary btn-sm">
            Visit requests
          </Link>
          <Link to="/add-property" className="btn btn-primary btn-sm">
            <PlusSquare className="w-4 h-4" aria-hidden="true" /> Add property
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="surface p-5 rounded-2xl border h-24" style={{ borderColor: 'var(--border)' }} />
            ))}
          </div>
          <div className="surface p-6 rounded-2xl border h-64" style={{ borderColor: 'var(--border)' }} />
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load owner analytics"
          description={error}
          actionLabel="Try again"
          onAction={fetchAnalytics}
        />
      ) : listings.length === 0 ? (
        <StateCard
          icon={Building2}
          title="No listings to analyze yet"
          description="Publish your first rental property to start tracking views, renter saves, visit requests, and approved revenue."
          actionLabel="List your first property"
          actionTo="/add-property"
        />
      ) : (
        <>
          {/* Summary Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="surface p-4 rounded-2xl border flex items-start gap-3.5"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div
                    className="p-2.5 rounded-xl shrink-0"
                    style={{
                      background: `var(--${card.tone}-soft)`,
                      color: `var(--${card.tone})`
                    }}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider truncate" style={{ color: 'var(--ink-faint)' }}>
                      {card.label}
                    </p>
                    <p
                      className="text-xl font-bold tabular-nums truncate mt-0.5"
                      style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                    >
                      {card.value}
                    </p>
                    <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                      {card.sub}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lazy-Loaded Charts */}
          <Suspense
            fallback={
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-pulse">
                <div className="surface p-6 rounded-2xl border h-64" style={{ borderColor: 'var(--border)' }} />
                <div className="surface p-6 rounded-2xl border h-64" style={{ borderColor: 'var(--border)' }} />
              </div>
            }
          >
            <OwnerAnalyticsCharts listings={listings} trend={trend} />
          </Suspense>

          {/* Sortable Per-Listing Breakdown Table */}
          <section
            aria-labelledby="owner-table-heading"
            className="surface p-5 rounded-2xl border space-y-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="owner-table-heading"
                  className="text-lg font-semibold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                >
                  Your Listings Performance
                </h2>
                <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                  Click column headings to sort. Toggle availability in one click.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-soft)' }}>
              <table className="w-full min-w-[900px] text-left text-xs border-collapse">
                <thead
                  className="border-b uppercase tracking-wider text-[11px]"
                  style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-faint)' }}
                >
                  <tr>
                    {SORTABLE_COLUMNS.map((col) => {
                      const isSorted = sortBy === col.key;
                      return (
                        <th
                          key={col.key}
                          scope="col"
                          aria-sort={isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                          className={`px-3.5 py-3 font-bold ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={`inline-flex items-center gap-1 hover:underline cursor-pointer ${
                              col.align === 'right' ? 'justify-end' : ''
                            }`}
                            style={{ color: isSorted ? 'var(--brand)' : 'inherit' }}
                          >
                            <span>{col.label}</span>
                            <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </th>
                      );
                    })}
                    <th scope="col" className="px-3.5 py-3 text-right font-bold">
                      Quick Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                  {sortedListings.map((row) => {
                    const isRented = row.status === 'Rented';
                    const busy = togglingId === row._id;
                    return (
                      <tr key={row._id} className="hover:bg-[var(--surface-tint)]/40 transition">
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2.5 max-w-[230px]">
                            <div
                              className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border flex items-center justify-center"
                              style={{ background: 'var(--surface-tint)', borderColor: 'var(--border-soft)' }}
                            >
                              {row.image ? (
                                <img src={row.image} alt={row.title} className="w-full h-full object-cover" />
                              ) : (
                                <Building2 className="w-4 h-4" style={{ color: 'var(--ink-faint)' }} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                to={`/properties/${row._id}`}
                                className="font-semibold hover:underline block truncate"
                                style={{ color: 'var(--ink)' }}
                              >
                                {row.title}
                              </Link>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] truncate" style={{ color: 'var(--ink-faint)' }}>
                                  {row.location}
                                </span>
                                {row.verified && <VerifiedBadge compact />}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>
                          PKR {Number(row.price || 0).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.viewsCount}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.savesCount}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.pendingBookingsCount}
                        </td>
                        <td className="px-3.5 py-3 text-right font-semibold tabular-nums" style={{ color: 'var(--success)' }}>
                          PKR {Number(row.approvedRevenue || 0).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.visitsRequestedCount}
                        </td>
                        <td className="px-3.5 py-3 text-right tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.ratingAverage !== null
                            ? `${row.ratingAverage.toFixed(1)} (${row.ratingCount})`
                            : '—'}
                        </td>
                        <td className="px-3.5 py-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleClick(row)}
                            aria-label={`Set ${row.title} status to ${isRented ? 'Available' : 'Rented'}`}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-full border text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                            style={
                              isRented
                                ? { background: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }
                                : { background: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }
                            }
                            title="Click to toggle Available / Rented"
                          >
                            {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>{row.status || 'Available'}</span>
                          </button>
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Link
                              to={`/edit-property/${row._id}`}
                              className="btn btn-secondary btn-sm text-[11px]"
                              title="Edit property"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" /> Edit
                            </Link>
                            <Link
                              to="/bookings"
                              className="btn btn-ghost btn-sm text-[11px]"
                              title="View booking & visit requests"
                            >
                              Requests
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Confirmation Modal for Setting Available While an Approved Booking Is Active */}
      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-available-heading"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            className="surface max-w-md w-full p-6 rounded-2xl border shadow-2xl space-y-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl shrink-0" style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}>
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="confirm-available-heading"
                  className="text-lg font-semibold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                >
                  Active approved booking exists
                </h3>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--ink-soft)' }}>
                  <strong>{confirmModal.title}</strong> currently has {confirmModal.activeCount} active approved{' '}
                  {confirmModal.activeCount === 1 ? 'booking' : 'bookings'}. Are you sure you want to mark it{' '}
                  <strong>Available</strong>?
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="btn btn-secondary btn-sm"
              >
                Keep as Rented
              </button>
              <button
                type="button"
                disabled={togglingId === confirmModal.propertyId}
                onClick={() => applyStatusUpdate(confirmModal.propertyId, 'Available', true)}
                className="btn btn-primary btn-sm"
              >
                {togglingId === confirmModal.propertyId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Confirm Available'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

