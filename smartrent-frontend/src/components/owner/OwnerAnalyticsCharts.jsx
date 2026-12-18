import React from 'react';
import { BarChart3, TrendingUp, Info } from 'lucide-react';

export default function OwnerAnalyticsCharts({ listings = [], trend = {} }) {
  const topListings = [...listings]
    .sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0))
    .slice(0, 6);

  const maxEngagement = Math.max(
    1,
    ...topListings.flatMap((l) => [Number(l.viewsCount || 0), Number(l.savesCount || 0)])
  );

  const bookingSeries = Array.isArray(trend.bookings) ? trend.bookings : [];
  const maxDailyBookings = Math.max(
    1,
    ...bookingSeries.map((d) => Math.max(Number(d.requests || 0), Number(d.approved || 0)))
  );
  const total30dRequests = bookingSeries.reduce((sum, d) => sum + Number(d.requests || 0), 0);
  const total30dApproved = bookingSeries.reduce((sum, d) => sum + Number(d.approved || 0), 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Chart 1: Listing Engagement (Views vs Saves from DB totals) */}
      <section
        aria-labelledby="chart-engagement-title"
        className="surface p-5 rounded-2xl border space-y-4"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="chart-engagement-title"
                className="text-base font-semibold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
              >
                Listing Views &amp; Saves
              </h2>
              <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                Cumulative totals across your top listings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--brand)' }} aria-hidden="true" />
              Views
            </span>
            <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--accent)' }} aria-hidden="true" />
              Saves
            </span>
          </div>
        </div>

        {topListings.length === 0 ? (
          <p className="text-xs py-6 text-center" style={{ color: 'var(--ink-faint)' }}>
            No listings data available yet.
          </p>
        ) : (
          <div className="space-y-3">
            {topListings.map((item) => {
              const viewsPct = Math.round(((item.viewsCount || 0) / maxEngagement) * 100);
              const savesPct = Math.round(((item.savesCount || 0) / maxEngagement) * 100);
              return (
                <div key={item._id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate" style={{ color: 'var(--ink)' }}>
                      {item.title}
                    </span>
                    <span className="tabular-nums shrink-0 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                      {item.viewsCount} views · {item.savesCount} saves
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 7"
                    className="w-full h-3.5 rounded overflow-hidden"
                    role="img"
                    aria-label={`${item.title}: ${item.viewsCount} views, ${item.savesCount} saves`}
                  >
                    <rect x="0" y="0" width="100" height="3" rx="1.5" fill="var(--surface-tint)" />
                    <rect x="0" y="0" width={Math.max(viewsPct, item.viewsCount > 0 ? 2 : 0)} height="3" rx="1.5" fill="var(--brand)" />
                    <rect x="0" y="4" width="100" height="3" rx="1.5" fill="var(--surface-tint)" />
                    <rect x="0" y="4" width={Math.max(savesPct, item.savesCount > 0 ? 2 : 0)} height="3" rx="1.5" fill="var(--accent)" />
                  </svg>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Chart 2: 30-Day Booking Trend (DB-backed) + Honest Views History Notice */}
      <section
        aria-labelledby="chart-trend-title"
        className="surface p-5 rounded-2xl border flex flex-col justify-between gap-4"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <TrendingUp className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="chart-trend-title"
                  className="text-base font-semibold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                >
                  30-Day Booking Activity
                </h2>
                <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                  {total30dRequests} requests · {total30dApproved} approved in last 30 days
                </p>
              </div>
            </div>
          </div>

          {bookingSeries.length > 0 ? (
            <div className="pt-1">
              <svg
                viewBox="0 0 300 96"
                className="w-full h-36"
                role="img"
                aria-label={`30-day booking requests chart showing ${total30dRequests} total requests`}
              >
                {/* Baseline */}
                <line x1="0" y1="84" x2="300" y2="84" stroke="var(--border)" strokeWidth="1" />
                {bookingSeries.map((day, idx) => {
                  const reqHeight = Math.round(((day.requests || 0) / maxDailyBookings) * 74);
                  const appHeight = Math.round(((day.approved || 0) / maxDailyBookings) * 74);
                  const x = idx * 10 + 1;
                  return (
                    <g key={day.date}>
                      <title>{`${day.date}: ${day.requests} requests, ${day.approved} approved`}</title>
                      <rect
                        x={x}
                        y={84 - Math.max(reqHeight, day.requests > 0 ? 4 : 1)}
                        width="7"
                        height={Math.max(reqHeight, day.requests > 0 ? 4 : 1)}
                        rx="1.5"
                        fill={day.requests > 0 ? 'var(--brand)' : 'var(--surface-tint)'}
                      />
                      {day.approved > 0 && (
                        <rect
                          x={x}
                          y={84 - Math.max(appHeight, 4)}
                          width="7"
                          height={Math.max(appHeight, 4)}
                          rx="1.5"
                          fill="var(--accent)"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
              <div className="flex justify-between text-[10px] mt-1 tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                <span>{bookingSeries[0]?.date}</span>
                <span>{bookingSeries[Math.floor(bookingSeries.length / 2)]?.date}</span>
                <span>{bookingSeries[bookingSeries.length - 1]?.date}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--ink-faint)' }}>
              No booking activity recorded in the last 30 days.
            </p>
          )}
        </div>

        <div
          className="p-3 rounded-xl border flex items-start gap-2 text-xs"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <span>
            {trend.viewsNote || 'Daily view history is not stored; cumulative view totals are shown.'}
          </span>
        </div>
      </section>
    </div>
  );
}

