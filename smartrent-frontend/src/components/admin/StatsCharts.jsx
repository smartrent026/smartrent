import React from 'react';
import { AlertCircle } from 'lucide-react';

function DonutChart({ title, subtitle, segments }) {
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  const computedSegments = segments.reduce((acc, seg) => {
    const val = Number(seg.value) || 0;
    const prevOffset = acc.length > 0 ? acc[acc.length - 1].nextOffset : 0;
    const dash = total > 0 ? (val / total) * circumference : 0;
    acc.push({
      ...seg,
      val,
      dash,
      offset: prevOffset,
      nextOffset: prevOffset + dash
    });
    return acc;
  }, []);

  return (
    <div
      className="surface p-5 rounded-2xl border space-y-4 flex flex-col justify-between"
      style={{ borderColor: 'var(--border)' }}
    >
      <div>
        <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
            {subtitle}
          </p>
        )}
      </div>

      {total === 0 ? (
        <p className="text-xs py-8 text-center" style={{ color: 'var(--ink-faint)' }}>
          No data yet
        </p>
      ) : (
        <div className="flex items-center gap-5 flex-wrap sm:flex-nowrap">
          <svg
            viewBox="0 0 100 100"
            className="w-28 h-28 shrink-0"
            role="img"
            aria-label={`${title}: ${segments.map((s) => `${s.label} ${s.value}`).join(', ')}`}
          >
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="var(--surface-tint-strong)"
              strokeWidth="12"
            />
            {computedSegments.map((seg) => (
              <circle
                key={seg.label}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="12"
                strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
                strokeDashoffset={-seg.offset}
                transform="rotate(-90 50 50)"
              />
            ))}
            <text
              x="50"
              y="54"
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fill="var(--ink)"
            >
              {total}
            </text>
          </svg>

          <ul className="space-y-2 flex-1 min-w-[120px]">
            {computedSegments.map((seg) => {
              const pct = Math.round((seg.val / total) * 100);
              return (
                <li key={seg.label} className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 truncate" style={{ color: 'var(--ink-soft)' }}>
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ background: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{seg.label}</span>
                  </span>
                  <span className="font-bold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>
                    {seg.val} ({pct}%)
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function StatsCharts({ analytics, loading = false, error = '', onRetry }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-52 rounded-2xl border"
            style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="p-4 rounded-xl flex items-center justify-between gap-3 text-xs font-medium border"
        style={{ background: 'var(--danger-soft)', borderColor: 'var(--border)', color: 'var(--danger)' }}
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
    );
  }

  const byArea = analytics?.byArea || [];
  const maxAreaCount = Math.max(1, ...byArea.map((a) => a.count || 0));
  const hasAreaData = byArea.some((a) => a.count > 0);

  const usersByRole = analytics?.usersByRole || { renter: 0, owner: 0, admin: 0 };
  const verification = analytics?.propertiesVerification || { verified: 0, unverified: 0 };
  const bookingsByStatus = analytics?.bookingsByStatus || { pending: 0, approved: 0, rejected: 0 };
  const totalBookings =
    (bookingsByStatus.pending || 0) +
    (bookingsByStatus.approved || 0) +
    (bookingsByStatus.rejected || 0);

  const signups = analytics?.signupsLast30Days || [];
  const total30dSignups = signups.reduce((s, d) => s + (d.count || 0), 0);
  const maxDailySignup = Math.max(1, ...signups.map((d) => d.count || 0));

  const linePoints = signups
    .map((d, idx) => {
      const x = signups.length > 1 ? (idx / (signups.length - 1)) * 280 + 10 : 150;
      const y = 78 - ((d.count || 0) / maxDailySignup) * 64;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Listings & Avg Rent per Lahore Area */}
        <div
          className="surface p-5 rounded-2xl border space-y-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
              Listings &amp; average rent by Lahore area
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
              Bar length shows listing count; right label shows average monthly rent
            </p>
          </div>

          {!hasAreaData ? (
            <p className="text-xs py-8 text-center" style={{ color: 'var(--ink-faint)' }}>
              No data yet
            </p>
          ) : (
            <div className="space-y-3">
              {byArea.map((item) => {
                const pct = item.count > 0 ? Math.max(8, Math.round((item.count / maxAreaCount) * 100)) : 0;
                return (
                  <div key={item.area} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                        {item.area}{' '}
                        <span className="font-normal tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                          ({item.count})
                        </span>
                      </span>
                      <span className="font-bold tabular-nums" style={{ color: 'var(--brand-strong)' }}>
                        {item.avgRent > 0 ? `PKR ${item.avgRent.toLocaleString()}/mo` : '—'}
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full rounded-full overflow-hidden"
                      style={{ background: 'var(--surface-tint-strong)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, background: 'var(--brand)' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Booking Status Breakdown + 30-Day Signups Line */}
        <div className="space-y-4">
          <div
            className="surface p-5 rounded-2xl border space-y-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <div>
              <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                Booking status breakdown
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--ink-soft)' }}>
                Pending, approved, and rejected requests
              </p>
            </div>

            {totalBookings === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--ink-faint)' }}>
                No data yet
              </p>
            ) : (
              <div className="space-y-2.5">
                {[
                  { label: 'Approved', value: bookingsByStatus.approved || 0, color: 'var(--brand)' },
                  { label: 'Pending', value: bookingsByStatus.pending || 0, color: 'var(--gold)' },
                  { label: 'Rejected', value: bookingsByStatus.rejected || 0, color: 'var(--danger)' }
                ].map((row) => {
                  const pct = Math.round((row.value / totalBookings) * 100);
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span style={{ color: 'var(--ink-soft)' }}>{row.label}</span>
                        <span className="font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                          {row.value} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--surface-tint-strong)' }}>
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: row.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 30-Day Signups Line Chart */}
          <div
            className="surface p-5 rounded-2xl border space-y-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                  User signups (last 30 days)
                </h3>
                <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                  {total30dSignups} new {total30dSignups === 1 ? 'account' : 'accounts'}
                </p>
              </div>
            </div>

            {signups.length === 0 || total30dSignups === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--ink-faint)' }}>
                No data yet
              </p>
            ) : (
              <svg
                viewBox="0 0 300 90"
                className="w-full h-24"
                role="img"
                aria-label={`User signups over last 30 days: ${total30dSignups} total`}
              >
                <line x1="10" y1="78" x2="290" y2="78" stroke="var(--border)" strokeWidth="1" />
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={linePoints}
                />
              </svg>
            )}
          </div>
        </div>
      </div>

      {/* 3 & 4. Donut Charts: Renters vs Owners & Verified vs Unverified */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <DonutChart
          title="Renters vs owners"
          subtitle="Registered accounts by role"
          segments={[
            { label: 'Renters', value: usersByRole.renter || 0, color: 'var(--brand)' },
            { label: 'Owners', value: usersByRole.owner || 0, color: 'var(--accent)' },
            ...(usersByRole.admin ? [{ label: 'Admins', value: usersByRole.admin, color: 'var(--gold)' }] : [])
          ]}
        />

        <DonutChart
          title="Verified vs unverified listings"
          subtitle="Properties reviewed by admin team"
          segments={[
            { label: 'Verified', value: verification.verified || 0, color: 'var(--brand)' },
            { label: 'Pending / Unverified', value: verification.unverified || 0, color: 'var(--gold)' }
          ]}
        />
      </div>
    </div>
  );
}

