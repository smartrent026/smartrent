import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

export default function VerifiedBadge({ compact = false, verifiedAt = null }) {
  const [open, setOpen] = useState(false);
  const formattedDate =
    verifiedAt && !Number.isNaN(Date.parse(verifiedAt))
      ? new Date(verifiedAt).toLocaleDateString()
      : '';

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        tabIndex={0}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        aria-label="Verified listing: inspected and approved by SmartRent.AI admins"
        className="badge badge-accent shadow-sm cursor-help select-none"
      >
        <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Verified' : 'Verified listing'}</span>
      </span>

      {open && (
        <span
          role="tooltip"
          className="absolute left-0 top-full mt-2 w-56 p-2.5 rounded-xl border text-[11px] font-medium leading-snug shadow-lg z-40 pointer-events-none"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border)',
            color: 'var(--ink)'
          }}
        >
          Verified by SmartRent.AI admins for listing authenticity and details accuracy.
          {formattedDate ? ` (Verified ${formattedDate})` : ''}
        </span>
      )}
    </span>
  );
}
