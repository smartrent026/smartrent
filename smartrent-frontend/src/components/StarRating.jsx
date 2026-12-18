import React from 'react';
import { Star } from 'lucide-react';

export function StarRatingDisplay({
  ratingAverage = 0,
  ratingCount = 0,
  compact = false,
  showEmpty = false
}) {
  const avg = Number(ratingAverage) || 0;
  const count = Number(ratingCount) || 0;

  if (count === 0 && !showEmpty) {
    return null;
  }

  const rounded = Math.round(avg);

  return (
    <span
      className="inline-flex items-center gap-1.5"
      aria-label={count > 0 ? `Rated ${avg.toFixed(1)} out of 5 from ${count} verified reviews` : 'No reviews yet'}
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => {
          const filled = count > 0 && n <= rounded;
          return (
            <Star
              key={n}
              className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'}
              style={{
                color: filled ? 'var(--gold)' : 'var(--ink-faint)',
                fill: filled ? 'var(--gold)' : 'transparent'
              }}
            />
          );
        })}
      </span>
      {count > 0 ? (
        <span
          className={`tabular-nums font-semibold ${compact ? 'text-xs' : 'text-sm'}`}
          style={{ color: 'var(--ink)' }}
        >
          {avg.toFixed(1)}
          <span className="font-normal ml-1" style={{ color: 'var(--ink-faint)' }}>
            ({count})
          </span>
        </span>
      ) : (
        <span className={compact ? 'text-xs' : 'text-sm'} style={{ color: 'var(--ink-faint)' }}>
          No reviews yet
        </span>
      )}
    </span>
  );
}

export function StarRatingInput({ value = 5, onChange, disabled = false }) {
  const handleKeyDown = (e, idx) => {
    if (disabled) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(Math.min(5, idx + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(Math.max(1, idx - 1));
    }
  };

  return (
    <div role="radiogroup" aria-label="Star rating" className="inline-flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => {
        const selected = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
            disabled={disabled}
            onClick={() => onChange(star)}
            onKeyDown={(e) => handleKeyDown(e, star)}
            className="w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{
              background: selected ? 'var(--gold-soft)' : 'var(--surface-2)',
              borderColor: selected ? 'var(--gold)' : 'var(--border)'
            }}
          >
            <Star
              className="w-5 h-5"
              style={{
                color: selected ? 'var(--gold)' : 'var(--ink-faint)',
                fill: selected ? 'var(--gold)' : 'transparent'
              }}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}
