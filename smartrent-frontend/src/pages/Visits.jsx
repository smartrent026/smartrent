import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  Video,
  UserCheck,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Loader2,
  Building2,
  AlertCircle
} from 'lucide-react';
import StateCard from '../components/StateCard';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { getStoredUser } from '../utils/authStorage';
import { showToast } from '../utils/toast';

const DEFAULT_SLOTS = [
  '09:00-10:00',
  '10:00-11:00',
  '11:00-12:00',
  '12:00-13:00',
  '14:00-15:00',
  '15:00-16:00',
  '16:00-17:00',
  '17:00-18:00'
];

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'rescheduled', label: 'Rescheduled' },
  { id: 'declined', label: 'Declined' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'completed', label: 'Completed' }
];

const DAY_MS = 24 * 60 * 60 * 1000;

function getStatusStyle(status) {
  switch (status) {
    case 'confirmed':
    case 'completed':
      return { background: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--success)' };
    case 'rescheduled':
      return { background: 'var(--brand-soft)', color: 'var(--brand-strong)', borderColor: 'var(--brand)' };
    case 'declined':
    case 'cancelled':
      return { background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: 'var(--danger)' };
    default:
      return { background: 'var(--gold-soft)', color: 'var(--gold)', borderColor: 'var(--gold)' };
  }
}

export default function Visits() {
  const [visits, setVisits] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(null);

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [dateBounds] = useState(() => {
    const now = Date.now();
    return {
      minDate: new Date(now + DAY_MS).toISOString().slice(0, 10),
      maxDate: new Date(now + 30 * DAY_MS).toISOString().slice(0, 10)
    };
  });
  const [rescheduleDate, setRescheduleDate] = useState(dateBounds.minDate);
  const [rescheduleSlot, setRescheduleSlot] = useState('10:00-11:00');
  const [rescheduleNote, setRescheduleNote] = useState('');
  const [takenProposalSlots, setTakenProposalSlots] = useState([]);

  const currentUser = getStoredUser();

  const fetchVisits = useCallback(
    async (pageNum = 1, append = false, status = statusFilter) => {
      const token = getStoredToken();
      if (!token) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({
          page: String(pageNum),
          limit: '12',
          _t: String(Date.now())
        });
        if (status && status !== 'all') {
          params.set('status', status);
        }

        const res = await fetch(`${API_BASE}/visits?${params.toString()}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Could not load visits.');
        }

        const list = data.data?.visits || [];
        setVisits((prev) => (append ? [...prev, ...list] : list));
        setPagination(
          data.data?.pagination || {
            page: pageNum,
            limit: 12,
            total: list.length,
            totalPages: 1,
            hasMore: false
          }
        );
      } catch (err) {
        if (!append) setError(err?.message || 'Unable to load visits.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    fetchVisits(1, false, statusFilter);
  }, [fetchVisits, statusFilter]);

  useEffect(() => {
    if (!rescheduleTarget?.property?._id || !rescheduleDate) return undefined;
    let cancelled = false;
    fetch(
      `${API_BASE}/visits/slots?property=${encodeURIComponent(rescheduleTarget.property._id)}&date=${encodeURIComponent(rescheduleDate)}&_t=${Date.now()}`,
      { cache: 'no-store' }
    )
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.success && Array.isArray(data.data?.takenSlots)) {
          setTakenProposalSlots(data.data.takenSlots);
        }
      })
      .catch(() => {
        if (!cancelled) setTakenProposalSlots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [rescheduleTarget, rescheduleDate]);

  const handleAction = async (visitId, payload, successMsg) => {
    const token = getStoredToken();
    setActionLoading(`${visitId}-${payload.action}`);
    try {
      const res = await fetch(`${API_BASE}/visits/${visitId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success && data.data?.visit) {
        const updated = data.data.visit;
        setVisits((prev) => prev.map((v) => (v._id === visitId ? updated : v)));
        if (payload.action === 'reschedule') {
          setRescheduleTarget(null);
          setRescheduleNote('');
        }
        showToast(successMsg || 'Visit updated.', 'success');
      } else {
        showToast(data.message || 'Could not update visit.', 'error');
      }
    } catch {
      showToast('Network error while updating visit.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="w-full space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>
            <Calendar className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Scheduled Visits
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
              Coordinate in-person walkthroughs and video property tours.
            </p>
          </div>
        </div>

        <Link to="/properties" className="btn btn-secondary btn-sm">
          Browse properties
        </Link>
      </div>

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter visits by status"
        className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(tab.id)}
              className="px-3.5 min-h-[40px] rounded-xl text-xs font-semibold transition cursor-pointer"
              style={{
                background: active ? 'var(--brand)' : 'transparent',
                color: active ? 'var(--brand-ink)' : 'var(--ink-soft)'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface p-5 rounded-2xl border flex gap-4" style={{ borderColor: 'var(--border)' }}>
              <div className="w-24 h-20 rounded-xl shrink-0" style={{ background: 'var(--surface-tint)' }} />
              <div className="flex-1 space-y-2.5">
                <div className="h-5 w-1/2 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                <div className="h-4 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load visits"
          description={error}
          actionLabel="Try again"
          onAction={() => fetchVisits(1, false, statusFilter)}
        />
      ) : visits.length === 0 ? (
        <StateCard
          icon={Calendar}
          title={statusFilter === 'all' ? 'No scheduled visits yet' : `No ${statusFilter} visits`}
          description="Schedule an in-person or video tour directly from any property listing page."
          actionLabel="Explore listings"
          actionTo="/properties"
        />
      ) : (
        <div className="space-y-4">
          {visits.map((visit) => {
            const ownerId = String(visit.owner?._id || visit.owner || '');
            const isOwnerSide = Boolean(currentUser?._id && ownerId === String(currentUser._id));
            const prop = visit.property || {};
            const dateLabel = visit.date ? String(visit.date).slice(0, 10) : '';
            const statusStyle = getStatusStyle(visit.status);
            const busyPrefix = `${visit._id}-`;
            const isBusy = Boolean(actionLoading && actionLoading.startsWith(busyPrefix));

            return (
              <article
                key={visit._id}
                className="surface p-4 sm:p-5 rounded-2xl border space-y-4"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Link
                      to={prop._id ? `/properties/${prop._id}` : '/properties'}
                      className="w-20 h-20 rounded-xl overflow-hidden shrink-0 border flex items-center justify-center"
                      style={{ background: 'var(--surface-tint)', borderColor: 'var(--border-soft)' }}
                    >
                      {prop.images?.[0] ? (
                        <img src={prop.images[0]} alt={prop.title || 'Property'} className="w-full h-full object-cover" />
                      ) : (
                        <Building2 className="w-6 h-6" style={{ color: 'var(--ink-faint)' }} />
                      )}
                    </Link>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border"
                          style={statusStyle}
                        >
                          {visit.status}
                        </span>
                        <span className="badge">
                          {visit.type === 'video' ? (
                            <>
                              <Video className="w-3 h-3" aria-hidden="true" /> Video call
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" aria-hidden="true" /> In-person
                            </>
                          )}
                        </span>
                      </div>

                      <Link
                        to={prop._id ? `/properties/${prop._id}` : '/properties'}
                        className="block font-semibold text-base hover:underline truncate"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                      >
                        {prop.title || 'Rental property'}
                      </Link>

                      {prop.location && (
                        <p className="text-xs flex items-center gap-1 truncate" style={{ color: 'var(--ink-soft)' }}>
                          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-faint)' }} />
                          <span>{prop.location}</span>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs pt-1" style={{ color: 'var(--ink)' }}>
                        <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                          <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                          {dateLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                          <Clock className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                          {visit.timeSlot}
                        </span>
                        <span style={{ color: 'var(--ink-soft)' }}>
                          {isOwnerSide
                            ? `Visitor: ${visit.renter?.name || 'Renter'}`
                            : `Host: ${visit.owner?.name || 'Owner'}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Role-Based Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isOwnerSide ? (
                      <>
                        {visit.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(visit._id, { action: 'confirm' }, 'Visit confirmed.')}
                            className="btn btn-primary btn-sm"
                          >
                            {actionLoading === `${visit._id}-confirm` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm</span>
                          </button>
                        )}
                        {['pending', 'confirmed'].includes(visit.status) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRescheduleTarget(visit);
                              setRescheduleDate(dateLabel || dateBounds.minDate);
                              setRescheduleSlot(visit.timeSlot || '10:00-11:00');
                              setRescheduleNote('');
                            }}
                            className="btn btn-secondary btn-sm"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Propose time
                          </button>
                        )}
                        {visit.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(visit._id, { action: 'complete' }, 'Visit marked completed.')}
                            className="btn btn-secondary btn-sm"
                          >
                            Complete
                          </button>
                        )}
                        {['pending', 'rescheduled'].includes(visit.status) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(visit._id, { action: 'decline' }, 'Visit declined.')}
                            className="btn btn-danger btn-sm"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Decline
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {visit.status === 'rescheduled' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(visit._id, { action: 'accept_reschedule' }, 'New visit time confirmed!')}
                            className="btn btn-primary btn-sm"
                          >
                            {actionLoading === `${visit._id}-accept_reschedule` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>Accept new time</span>
                          </button>
                        )}
                        {['pending', 'confirmed', 'rescheduled'].includes(visit.status) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(visit._id, { action: 'cancel' }, 'Visit cancelled.')}
                            className="btn btn-danger btn-sm"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Cancel visit
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {visit.note && (
                  <p
                    className="text-xs px-3.5 py-2.5 rounded-xl border"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}
                  >
                    <strong>Renter note:</strong> {visit.note}
                  </p>
                )}

                {visit.status === 'rescheduled' && visit.rescheduleProposal?.timeSlot && (
                  <div
                    className="p-3.5 rounded-xl border text-xs space-y-1"
                    style={{ background: 'var(--brand-soft)', borderColor: 'var(--brand)', color: 'var(--ink)' }}
                  >
                    <p className="font-bold" style={{ color: 'var(--brand-strong)' }}>
                      Proposed new schedule: {String(visit.rescheduleProposal.date || '').slice(0, 10)} ({visit.rescheduleProposal.timeSlot})
                    </p>
                    {visit.rescheduleProposal.note && <p>{visit.rescheduleProposal.note}</p>}
                  </div>
                )}

                {/* Inline Reschedule Proposal Form */}
                {rescheduleTarget?._id === visit._id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAction(
                        visit._id,
                        {
                          action: 'reschedule',
                          date: rescheduleDate,
                          timeSlot: rescheduleSlot,
                          note: rescheduleNote.trim()
                        },
                        'Reschedule proposal sent to renter.'
                      );
                    }}
                    className="p-4 rounded-xl border space-y-3"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--brand)' }}
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--brand)' }}>
                      Propose new date &amp; slot
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="date"
                        required
                        min={dateBounds.minDate}
                        max={dateBounds.maxDate}
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="input text-xs"
                      />
                      <select
                        value={rescheduleSlot}
                        onChange={(e) => setRescheduleSlot(e.target.value)}
                        className="input text-xs"
                      >
                        {DEFAULT_SLOTS.map((slot) => (
                          <option key={slot} value={slot} disabled={takenProposalSlots.includes(slot)}>
                            {slot}{takenProposalSlots.includes(slot) ? ' (Booked)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      maxLength={500}
                      value={rescheduleNote}
                      onChange={(e) => setRescheduleNote(e.target.value)}
                      placeholder="Optional note explaining why..."
                      className="input text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRescheduleTarget(null)}
                        className="btn btn-secondary btn-sm"
                      >
                        Cancel
                      </button>
                      <button type="submit" disabled={isBusy} className="btn btn-primary btn-sm">
                        Send proposal
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}

          {pagination.hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => fetchVisits((pagination.page || 1) + 1, true, statusFilter)}
                className="btn btn-secondary btn-sm min-h-[44px]"
              >
                {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Load more visits'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
