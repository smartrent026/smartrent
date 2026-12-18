import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Download, Star, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { exportToCsv } from '../../utils/exportCsv';

export default function ReviewsTable({
  reviews = [],
  loading = false,
  error = '',
  deletingId = null,
  onDelete,
  onRetry
}) {
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('all');

  const filtered = reviews.filter((r) => {
    if (ratingFilter !== 'all' && Number(r.rating) !== Number(ratingFilter)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.property?.title?.toLowerCase().includes(q) ||
      r.reviewer?.name?.toLowerCase().includes(q) ||
      r.comment?.toLowerCase().includes(q)
    );
  });

  const handleExport = () => {
    exportToCsv(
      'reviews',
      [
        { label: 'Property', getValue: (r) => r.property?.title || 'Deleted property' },
        { label: 'Reviewer', getValue: (r) => r.reviewer?.name || '' },
        { label: 'Rating', getValue: (r) => r.rating },
        { label: 'Comment', getValue: (r) => r.comment || '' },
        { label: 'Date', getValue: (r) => (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : '') }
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
            placeholder="Search reviews by reviewer, property, or text..."
            className="input has-icon-left pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            aria-label="Filter reviews by rating"
            className="input w-auto text-xs"
          >
            <option value="all">All ratings</option>
            <option value="5">5 stars</option>
            <option value="4">4 stars</option>
            <option value="3">3 stars</option>
            <option value="2">2 stars</option>
            <option value="1">1 star</option>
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
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-14 rounded-lg" style={{ background: 'var(--surface-tint)' }} />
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
          <Star className="w-7 h-7 mx-auto opacity-60" aria-hidden="true" />
          <p className="text-sm font-medium">No reviews match these filters.</p>
        </div>
      ) : (
        <div className="surface rounded-2xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead style={{ background: 'var(--bg-elevated)', color: 'var(--ink-soft)' }}>
                <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                  <th className="p-3.5 font-semibold">Reviewer</th>
                  <th className="p-3.5 font-semibold">Property</th>
                  <th className="p-3.5 font-semibold">Rating</th>
                  <th className="p-3.5 font-semibold">Comment</th>
                  <th className="p-3.5 font-semibold">Date</th>
                  <th className="p-3.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
                {filtered.map((r) => (
                  <tr key={r._id} className="hover:bg-[var(--surface-tint)] transition">
                    <td className="p-3.5 whitespace-nowrap">
                      <p className="font-medium" style={{ color: 'var(--ink)' }}>{r.reviewer?.name || 'Unknown'}</p>
                      <p className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>{r.reviewer?.email || ''}</p>
                    </td>
                    <td className="p-3.5 max-w-[200px]">
                      {r.property?._id ? (
                        <Link
                          to={`/properties/${r.property._id}`}
                          className="font-semibold hover:underline block truncate"
                          style={{ color: 'var(--brand)' }}
                        >
                          {r.property.title}
                        </Link>
                      ) : (
                        <span style={{ color: 'var(--ink-faint)' }}>Deleted property</span>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className="badge badge-gold tabular-nums">
                        <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                        {r.rating}/5
                      </span>
                    </td>
                    <td className="p-3.5 max-w-[300px]">
                      <p className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--ink)' }}>
                        {r.comment}
                      </p>
                    </td>
                    <td className="p-3.5 whitespace-nowrap text-xs tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                      {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={deletingId === r._id}
                        onClick={() => onDelete && onDelete(r._id, r.reviewer?.name || 'this user')}
                        className="btn btn-danger btn-sm"
                        title="Delete review"
                      >
                        {deletingId === r._id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Delete</span>
                      </button>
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

