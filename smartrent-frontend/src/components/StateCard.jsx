import React from 'react';
import { Link } from 'react-router-dom';

export default function StateCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
  tone = 'default'
}) {
  const isError = tone === 'error';

  return (
    <div
      className="p-8 sm:p-10 text-center space-y-4 rounded-xl border"
      style={{ background: 'var(--surface)', borderColor: isError ? 'var(--danger)' : 'var(--border)' }}
      role={isError ? 'alert' : undefined}
    >
      {Icon && (
        <div
          className="w-11 h-11 rounded-lg mx-auto flex items-center justify-center"
          style={{
            background: isError ? 'var(--danger-soft)' : 'var(--surface-tint)',
            color: isError ? 'var(--danger)' : 'var(--ink-faint)'
          }}
        >
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      )}

      <div className="space-y-1.5">
        <h2
          className="text-lg font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
        >
          {title}
        </h2>
        {description && (
          <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--ink-soft)' }}>
            {description}
          </p>
        )}
      </div>

      {actionLabel && (actionTo || onAction) && (
        <div className="pt-1 flex justify-center">
          {actionTo ? (
            <Link to={actionTo} className="btn btn-primary btn-sm">
              {actionLabel}
            </Link>
          ) : (
            <button type="button" onClick={onAction} className="btn btn-primary btn-sm">
              {actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

