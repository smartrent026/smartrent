import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GitCompare, X, Building2, ArrowRight } from 'lucide-react';
import { useCompare, MAX_COMPARE_ITEMS } from '../context/CompareContext';

export default function CompareBar() {
  const location = useLocation();
  const { compareIds, compareItems, removeCompare, clearCompare } = useCompare();

  if (compareIds.length === 0 || location.pathname === '/compare') {
    return null;
  }

  return (
    <aside
      aria-label="Property comparison bar"
      className="fixed bottom-4 left-4 right-20 sm:right-auto sm:max-w-2xl z-40 surface border shadow-2xl p-3 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--brand)' }}
    >
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
        {compareItems.map((item) => (
          <div
            key={item._id}
            className="flex items-center gap-2 pl-1.5 pr-1 py-1 rounded-xl border shrink-0 max-w-[175px]"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="w-9 h-9 rounded-lg overflow-hidden shrink-0 flex items-center justify-center"
              style={{ background: 'var(--surface-tint)', color: 'var(--ink-faint)' }}
            >
              {item.image ? (
                <img src={item.image} alt={item.title} className="w-full h-full object-cover" />
              ) : (
                <Building2 className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
                {item.title}
              </p>
              {typeof item.price === 'number' && (
                <p className="text-[10px] font-bold tabular-nums" style={{ color: 'var(--brand)' }}>
                  PKR {item.price.toLocaleString()}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeCompare(item._id)}
              aria-label={`Remove ${item.title} from compare`}
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--danger-soft)] transition shrink-0"
              style={{ color: 'var(--ink-soft)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={clearCompare}
          className="btn btn-ghost btn-sm text-xs"
        >
          Clear
        </button>
        <Link
          to={`/compare?ids=${encodeURIComponent(compareIds.join(','))}`}
          className="btn btn-primary btn-sm"
        >
          <GitCompare className="w-4 h-4" aria-hidden="true" />
          <span>Compare now ({compareIds.length}/{MAX_COMPARE_ITEMS})</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}
