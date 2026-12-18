import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Download, Calendar, Video, MapPin, AlertCircle } from 'lucide-react';
import { exportToCsv } from '../../utils/exportCsv';

const STATUS_BADGE = {
  pending: 'badge-gold',
  confirmed: 'badge-success',
  rescheduled: 'badge-accent',
  completed: 'badge-brand',
  declined: 'badge-danger',
  cancelled: 'badge-neutral'
};

export default function VisitsTable({ visits = [], loading = false, error = '', onRetry }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = visits.filter((v) => {
    if (statusFilter !== 'all' && v.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      v.property?.title?.toLowerCase().includes(q) ||
      v.property?.location?.toLowerCase().includes(q) ||
      v.renter?.name?.toLowerCase().includes(q) ||
      v.owner?.name?.toLowerCase().includes(q) ||
      v.type?.toLowerCase().includes(q)
    );
  });

  const handleExport = () => {
    exportToCsv(
      'visits',
      [
        { label: 'Property', getValue: (v) => v.property?.title || 'Deleted property' },
        { label: 'Location', getValue: (v) => v.property?.location || '' },
        { label: 'Renter', getValue: (v) => v.renter?.name || '' },
        { label: 'Owner', getValue: (v) => v.owner?.name || '' },
        { label: 'Date', getValue: (v) => (v.date ? new Date(v.date).toISOString().slice(0, 10) : '') },
        { label: 'Time Slot', getValue: (v) => v.timeSlot || '' },
        { label: 'Type', getValue: (v) => v.type || 'in-person' },
        { label: 'Status', getValue: (v) => v.status || '' }
      ],
      filtered
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search visits by property, renter, or owner..."
            className="input has-icon-left pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter visits by status"
            className="input w-auto text-xs"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="rescheduled">Rescheduled</option>
            <option value="completed">Completed</option>
            <option value="declined">Declined</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="btn btn-secondary btn-sm"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="surface p-6 rounded-2xl border space-y-3 animate-pulse" style={{ borderColor: 'var(--border)' }}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-12 rounded-lg" style={{ background: 'var(--surface-tint)' }} />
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
            <button type="button" onClick={onRetry} className="btn btn-secondary btn-sm">
              Retry
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface p-10 rounded-2xl border text-center space-y-2" style={{ borderColor: 'var(--border)', color: 'var(--ink-faint)' }}>
          <Calendar className="w-7 h-7 mx-auto opacity-60" aria-hidden="true" />
          <p className="text-sm font-medium">No visit requests match these filters.</p>
        </div>
      ) : (
        <div className="surface rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead style={{ background: 'var(--bg-elevated)', color: 'var(--ink-soft)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                  <th className="p-3.5 font-semibold">Property</th>
                  <th className="p-3.5 font-semibold">Renter</th>
                  <th className="p-3.5 font-semibold">Owner</th>
                  <th className="p-3.5 font-semibold">Schedule</th>
                  <th className="p-3.5 font-semibold">Type</th>
                  <th className="p-3.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                {filtered.map((v) => (
                  <tr key={v._id} className="hover:bg-[var(--surface-tint)] transition">
                    <td className="p-3.5 max-w-[220px]">
                      {v.property?._id ? (
                        <Link
                          to={`/properties/${v.property._id}`}
                          className="font-semibold hover:underline block truncate"
                          style={{ color: 'var(--ink)' }}
                        >
                          {v.property.title}
                        </Link>
                      ) : (
                        <span style={{ color: 'var(--ink-faint)' }}>Deleted property</span>
                      )}
                      {v.property?.location && (
                        <span className="text-[11px] block truncate" style={{ color: 'var(--ink-faint)' }}>
                          {v.property.location}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <p className="font-medium" style={{ color: 'var(--ink)' }}>{v.renter?.name || 'Unknown'}</p>
                      <p className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>{v.renter?.email || ''}</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-medium" style={{ color: 'var(--ink)' }}>{v.owner?.name || 'Unknown'}</p>
                    </td>
                    <td className="p-3.5 whitespace-nowrap tabular-nums">
                      <p className="font-medium" style={{ color: 'var(--ink)' }}>
                        {v.date ? new Date(v.date).toLocaleDateString() : '—'}
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--ink-soft)' }}>{v.timeSlot || ''}</p>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                        {v.type === 'video' ? (
                          <Video className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                        ) : (
                          <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                        )}
                        {v.type === 'video' ? 'Video' : 'In-person'}
                      </span>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className={`badge capitalize ${STATUS_BADGE[v.status] || 'badge-neutral'}`}>
                        {v.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

