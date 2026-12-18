import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, Video, UserCheck, Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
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

const DAY_MS = 24 * 60 * 60 * 1000;

export default function ScheduleVisitPanel({ property }) {
  const [dateBounds] = useState(() => {
    const now = Date.now();
    return {
      minDate: new Date(now + DAY_MS).toISOString().slice(0, 10),
      maxDate: new Date(now + 30 * DAY_MS).toISOString().slice(0, 10)
    };
  });

  const [selectedDate, setSelectedDate] = useState(dateBounds.minDate);
  const [allowedSlots, setAllowedSlots] = useState(DEFAULT_SLOTS);
  const [takenSlots, setTakenSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [visitType, setVisitType] = useState('in-person');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedVisit, setSubmittedVisit] = useState(null);

  const token = getStoredToken();
  const currentUser = getStoredUser();
  const ownerId = property?.owner?._id || property?.owner;
  const isPropertyOwner = Boolean(currentUser?._id && ownerId && currentUser._id === ownerId);
  const isRenter = Boolean(token && currentUser?.role === 'renter' && !isPropertyOwner);

  useEffect(() => {
    if (!property?._id || !selectedDate) return undefined;
    let cancelled = false;
    const loadSlots = async () => {
      setLoadingSlots(true);
      try {
        const res = await fetch(
          `${API_BASE}/visits/slots?property=${encodeURIComponent(property._id)}&date=${encodeURIComponent(selectedDate)}&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!cancelled && data.success && data.data) {
          const slots = Array.isArray(data.data.allowedSlots) && data.data.allowedSlots.length > 0
            ? data.data.allowedSlots
            : DEFAULT_SLOTS;
          const taken = Array.isArray(data.data.takenSlots) ? data.data.takenSlots : [];
          setAllowedSlots(slots);
          setTakenSlots(taken);
          setSelectedSlot((prev) => (taken.includes(prev) ? '' : prev));
        }
      } catch {
        if (!cancelled) {
          setTakenSlots([]);
        }
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    };
    loadSlots();
    return () => {
      cancelled = true;
    };
  }, [property?._id, selectedDate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token) {
      showToast('Please sign in as a renter to schedule a visit.', 'error');
      return;
    }
    if (!selectedDate || !selectedSlot) {
      showToast('Please pick a date and an available time slot.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/visits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId: property._id,
          date: selectedDate,
          timeSlot: selectedSlot,
          type: visitType,
          note: note.trim()
        })
      });
      const data = await res.json();
      if (data.success && data.data?.visit) {
        setSubmittedVisit(data.data.visit);
        setNote('');
        setSelectedSlot('');
        showToast('Visit request sent to the property owner!', 'success');
      } else {
        showToast(data.message || 'Could not schedule visit.', 'error');
      }
    } catch {
      showToast('Network error while scheduling visit.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!property) return null;

  return (
    <section
      aria-labelledby="schedule-visit-heading"
      className="surface p-6 sm:p-8 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}
          >
            <Calendar className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="schedule-visit-heading"
              className="text-xl font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Schedule a visit
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
              Book an in-person walkthrough or live video tour within the next 30 days.
            </p>
          </div>
        </div>

        {token && (
          <Link to="/visits" className="btn btn-secondary btn-sm">
            <span>View all visits</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {isPropertyOwner ? (
        <div
          className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            This is your listing. Confirm, reschedule, or manage incoming renter tour requests in Visits.
          </p>
          <Link to="/visits" className="btn btn-primary btn-sm">
            Manage visit requests
          </Link>
        </div>
      ) : !token ? (
        <div
          className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            Sign in with a renter account to reserve a viewing slot with the owner.
          </p>
          <Link to="/login" className="btn btn-primary btn-sm">
            Sign in to schedule
          </Link>
        </div>
      ) : !isRenter ? (
        <div
          className="p-4 rounded-xl border"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            Visit requests can only be submitted from a renter account.
          </p>
        </div>
      ) : submittedVisit ? (
        <div
          className="p-5 rounded-xl border space-y-3"
          style={{ background: 'var(--success-soft)', borderColor: 'var(--success)' }}
        >
          <div className="flex items-center gap-2 font-semibold text-sm" style={{ color: 'var(--success)' }}>
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Visit request sent — awaiting owner confirmation</span>
          </div>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--ink)' }}>
            Requested for <strong>{String(submittedVisit.date).slice(0, 10)}</strong> at{' '}
            <strong>{submittedVisit.timeSlot}</strong> ({submittedVisit.type === 'video' ? 'Video tour' : 'In-person visit'}).
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to="/visits" className="btn btn-primary btn-sm">
              Track visit status
            </Link>
            <button
              type="button"
              onClick={() => setSubmittedVisit(null)}
              className="btn btn-secondary btn-sm"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="visit-date" className="field-label">
                Preferred date
              </label>
              <input
                id="visit-date"
                type="date"
                required
                min={dateBounds.minDate}
                max={dateBounds.maxDate}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="input"
              />
            </div>

            <div className="space-y-1.5">
              <span className="field-label block">Tour format</span>
              <div role="radiogroup" aria-label="Visit format" className="grid grid-cols-2 gap-2">
                {[
                  { value: 'in-person', label: 'In-person', icon: UserCheck },
                  { value: 'video', label: 'Video call', icon: Video }
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = visitType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setVisitType(opt.value)}
                      className="min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      style={{
                        background: active ? 'var(--brand-soft)' : 'var(--surface-2)',
                        borderColor: active ? 'var(--brand)' : 'var(--border)',
                        color: active ? 'var(--brand-strong)' : 'var(--ink-soft)'
                      }}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="field-label mb-0 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" /> Available time slots
              </span>
              {loadingSlots && (
                <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                  <Loader2 className="w-3 h-3 animate-spin" /> Checking availability…
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {allowedSlots.map((slot) => {
                const isTaken = takenSlots.includes(slot);
                const isSelected = selectedSlot === slot && !isTaken;
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={isTaken}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedSlot(slot)}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    style={
                      isTaken
                        ? {
                            background: 'var(--surface-tint)',
                            borderColor: 'var(--border-soft)',
                            color: 'var(--ink-faint)'
                          }
                        : isSelected
                        ? {
                            background: 'var(--brand)',
                            borderColor: 'var(--brand)',
                            color: 'var(--brand-ink)'
                          }
                        : {
                            background: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--ink)'
                          }
                    }
                  >
                    <span className="tabular-nums">{slot}</span>
                    {isTaken && <span className="text-[10px] font-medium">Booked</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="visit-note" className="field-label mb-0">
                Note for owner (optional)
              </label>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                {note.length}/500
              </span>
            </div>
            <textarea
              id="visit-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Share any questions or arrival details..."
              className="input resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !selectedSlot}
              className="btn btn-primary btn-sm min-h-[44px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Sending request…
                </>
              ) : (
                <>
                  <Calendar className="w-4 h-4" /> Request visit
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
