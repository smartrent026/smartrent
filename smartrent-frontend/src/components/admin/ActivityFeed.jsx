import React from 'react';
import { Link } from 'react-router-dom';
import {
  UserPlus,
  Home,
  Calendar,
  Clock,
  Shield,
  AlertCircle,
  Activity
} from 'lucide-react';

function formatRelativeTime(isoDate) {
  if (!isoDate) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(isoDate).toLocaleDateString();
}

const KIND_META = {
  user: { icon: UserPlus, bg: 'var(--brand-soft)', color: 'var(--brand-strong)' },
  property: { icon: Home, bg: 'var(--accent-soft)', color: 'var(--accent-strong)' },
  booking: { icon: Calendar, bg: 'var(--success-soft)', color: 'var(--success)' },
  visit: { icon: Clock, bg: 'var(--gold-soft)', color: 'var(--gold)' },
  audit: { icon: Shield, bg: 'var(--surface-tint)', color: 'var(--ink)' }
};

export default function ActivityFeed({
  events = [],
  loading = false,
  error = '',
  onRetry,
  onNavigateTab
}) {
  return (
    <section
      aria-labelledby="admin-activity-heading"
      className="surface p-5 sm:p-6 rounded-2xl border space-y-4"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="admin-activity-heading"
            className="text-base sm:text-lg font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
          >
            Recent platform activity
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
            Latest signups, posted listings, bookings, visits, and admin actions
          </p>
        </div>
        <span className="badge badge-neutral tabular-nums">{events.length} events</span>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg shrink-0" style={{ background: 'var(--surface-tint)' }} />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                <div className="h-2.5 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-4 rounded-xl flex items-center justify-between gap-3 text-xs font-medium"
          style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-secondary btn-sm shrink-0">
              Retry
            </button>
          )}
        </div>
      ) : events.length === 0 ? (
        <div className="py-10 text-center space-y-2" style={{ color: 'var(--ink-faint)' }}>
          <Activity className="w-7 h-7 mx-auto opacity-60" aria-hidden="true" />
          <p className="text-sm font-medium">No activity recorded yet.</p>
        </div>
      ) : (
        <ul className="divide-y max-h-[460px] overflow-y-auto pr-1" style={{ borderColor: 'var(--border-soft)' }}>
          {events.map((ev) => {
            const meta = KIND_META[ev.kind] || KIND_META.audit;
            const Icon = meta.icon;
            return (
              <li
                key={ev.id}
                className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                style={{ borderColor: 'var(--border-soft)' }}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    style={{ background: meta.bg, color: meta.color }}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium leading-snug" style={{ color: 'var(--ink)' }}>
                      {ev.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                      <span className="tabular-nums">{formatRelativeTime(ev.createdAt)}</span>
                      {ev.detail && <span>• {ev.detail}</span>}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {ev.link ? (
                    <Link
                      to={ev.link}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--brand)' }}
                    >
                      View
                    </Link>
                  ) : ev.tab && onNavigateTab ? (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(ev.tab)}
                      className="text-xs font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--brand)' }}
                    >
                      Open
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

