import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Building2, BadgeCheck } from 'lucide-react';
import PropertiesRadiusMap from '../PropertiesRadiusMap';
import StateCard from '../StateCard';

export default function HomeMapPreview({ listings = [], loading = false }) {
  const [hoveredId, setHoveredId] = useState(null);

  const mappedListings = Array.isArray(listings)
    ? listings.filter(
        (p) =>
          Array.isArray(p?.geo?.coordinates) &&
          p.geo.coordinates.length === 2 &&
          Number.isFinite(Number(p.geo.coordinates[0])) &&
          Number.isFinite(Number(p.geo.coordinates[1]))
      )
    : [];

  return (
    <section
      aria-labelledby="home-map-heading"
      className="w-full px-5 sm:px-6 lg:px-10 py-12"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div className="space-y-1">
          <h2
            id="home-map-heading"
            className="text-2xl sm:text-3xl font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
          >
            Explore active rentals on the Lahore map
          </h2>
          <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
            Inspect exact street locations and monthly asking rents before requesting a visit.
          </p>
        </div>

        <Link
          to="/properties"
          className="btn btn-secondary btn-sm shrink-0"
        >
          Open full map search
        </Link>
      </div>

      {loading ? (
        <div className="grid lg:grid-cols-12 gap-6 animate-pulse">
          <div
            className="lg:col-span-7 h-[340px] rounded-xl border"
            style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
          />
          <div className="lg:col-span-5 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl border"
                style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        </div>
      ) : mappedListings.length === 0 ? (
        <StateCard
          icon={MapPin}
          title="No mapped listings available yet"
          description="Browse all listings to filter by Lahore neighborhood, budget, or nearby university and office landmarks."
          actionLabel="Browse all listings"
          actionTo="/properties"
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <PropertiesRadiusMap
              properties={mappedListings}
              highlightedId={hoveredId}
              className="h-[340px] lg:h-[410px]"
              hintText="Click a price pin to view the listing"
            />
          </div>

          <div className="lg:col-span-5 divide-y border rounded-xl overflow-hidden" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            {mappedListings.slice(0, 4).map((prop) => {
              const thumb = Array.isArray(prop.images) ? prop.images[0] : '';
              const isHighlighted = hoveredId === prop._id;
              return (
                <Link
                  key={prop._id}
                  to={`/properties/${prop._id}`}
                  onMouseEnter={() => setHoveredId(prop._id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(prop._id)}
                  onBlur={() => setHoveredId(null)}
                  className="flex items-center gap-3.5 p-3.5 transition"
                  style={{
                    borderColor: 'var(--border-soft)',
                    background: isHighlighted ? 'var(--surface-tint)' : 'transparent'
                  }}
                >
                  <div
                    className="w-20 h-16 rounded-md overflow-hidden shrink-0 border"
                    style={{ background: 'var(--surface-tint)', borderColor: 'var(--border-soft)' }}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={prop.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--ink-faint)' }}>
                        <Building2 className="w-5 h-5" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold tabular-nums" style={{ color: 'var(--brand-strong)' }}>
                        PKR {Number(prop.price || 0).toLocaleString()}/mo
                      </p>
                      {prop.verified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                          <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                      {prop.title}
                    </p>
                    <p className="text-xs truncate" style={{ color: 'var(--ink-soft)' }}>
                      {prop.location} — {prop.bedrooms || 1} bed, {prop.bathrooms || 1} bath
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
