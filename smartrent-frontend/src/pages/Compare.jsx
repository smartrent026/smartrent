import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  GitCompare,
  ArrowLeft,
  Check,
  X as CrossIcon,
  Share2,
  Building2,
  AlertCircle,
  ExternalLink,
  Trash2
} from 'lucide-react';
import StateCard from '../components/StateCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { useCompare } from '../context/CompareContext';
import { AMENITY_OPTIONS } from '../utils/amenities';
import { API_BASE } from '../utils/apiConfig';
import { showToast } from '../utils/toast';
import {
  normalizeRentPrediction,
  getConfidenceMeta,
  getVerdictMeta,
  formatComparablesText
} from '../utils/rentEstimate';

export default function Compare() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { compareIds, removeCompare } = useCompare();

  const idsParam = searchParams.get('ids') || '';
  const activeIds = idsParam
    ? idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3)
    : compareIds;

  const idsKey = activeIds.join(',');

  const [properties, setProperties] = useState([]);
  const [predictions, setPredictions] = useState({});
  const [loading, setLoading] = useState(Boolean(idsKey));
  const [error, setError] = useState('');

  const fetchCompareData = useCallback(async () => {
    if (!idsKey) {
      setProperties([]);
      setPredictions({});
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `${API_BASE}/properties/compare?ids=${encodeURIComponent(idsKey)}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Could not load properties to compare.');
      }
      const list = data.data?.properties || [];
      setProperties(list);

      // Fetch AI fair-rent estimate per listing in parallel (graceful fallback on 429 / sparse data / network error)
      const predEntries = await Promise.all(
        list.map(async (prop) => {
          try {
            const predRes = await fetch(`${API_BASE}/rent-prediction`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                location: prop.location,
                bedrooms: prop.bedrooms || 1,
                bathrooms: prop.bathrooms || 1,
                propertyType: prop.propertyType,
                amenities: Array.isArray(prop.amenities) ? prop.amenities : [],
                askingPrice: prop.price
              })
            });
            const predData = await predRes.json().catch(() => null);
            if (predRes.status === 429) {
              return [
                prop._id,
                {
                  status: 'rate_limited',
                  message: predData?.message || 'Rate limit reached — retry shortly.'
                }
              ];
            }
            if (!predRes.ok || !predData?.success || !predData?.data) {
              return [
                prop._id,
                {
                  status: 'error',
                  message: predData?.message || 'Estimate unavailable'
                }
              ];
            }
            return [
              prop._id,
              {
                status: 'ok',
                ...normalizeRentPrediction(predData.data)
              }
            ];
          } catch {
            return [
              prop._id,
              {
                status: 'error',
                message: 'Network error'
              }
            ];
          }
        })
      );
      setPredictions(Object.fromEntries(predEntries));
    } catch (err) {
      setError(err?.message || 'Unable to load comparison right now.');
    } finally {
      setLoading(false);
    }
  }, [idsKey]);

  useEffect(() => {
    fetchCompareData();
  }, [fetchCompareData]);

  const handleRemoveColumn = (id) => {
    removeCompare(id);
    const remaining = activeIds.filter((item) => item !== id);
    if (idsParam) {
      const next = new URLSearchParams(searchParams);
      if (remaining.length > 0) next.set('ids', remaining.join(','));
      else next.delete('ids');
      setSearchParams(next);
    }
    setProperties((prev) => prev.filter((p) => p._id !== id));
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/compare?ids=${encodeURIComponent(idsKey)}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      showToast('Comparison link copied to clipboard', 'success');
    } catch {
      showToast('Could not copy link automatically', 'error');
    }
  };

  // Determine best values per row dynamically from loaded properties
  const lowestPrice =
    properties.length > 0
      ? Math.min(...properties.map((p) => Number(p.price) || Infinity))
      : null;
  const highestBeds =
    properties.length > 0 ? Math.max(...properties.map((p) => Number(p.bedrooms) || 0)) : null;
  const highestBaths =
    properties.length > 0 ? Math.max(...properties.map((p) => Number(p.bathrooms) || 0)) : null;
  const highestViews =
    properties.length > 0 ? Math.max(...properties.map((p) => Number(p.viewsCount) || 0)) : null;
  const maxAmenityCount =
    properties.length > 0
      ? Math.max(...properties.map((p) => (Array.isArray(p.amenities) ? p.amenities.length : 0)))
      : null;

  // Best AI Fair-Rent Verdict = lowest (price - estimatedRent)
  const verdictDeltas = properties.map((p) => {
    const pred = predictions[p._id];
    if (!pred || pred.status !== 'ok' || pred.fallback || pred.estimate === null || !p.price) {
      return null;
    }
    return Number(p.price) - Number(pred.estimate);
  });
  const validDeltas = verdictDeltas.filter((d) => d !== null);
  const bestVerdictDelta = validDeltas.length > 0 ? Math.min(...validDeltas) : null;

  const bestCellStyle = {
    background: 'var(--success-soft)',
    color: 'var(--success)',
    fontWeight: 700
  };

  return (
    <div className="w-full space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/properties"
            className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium"
            style={{ color: 'var(--brand)' }}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to listings
          </Link>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)' }}>
              <GitCompare className="w-6 h-6" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            </div>
            <div>
              <h1
                className="text-2xl sm:text-3xl font-semibold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
              >
                Compare properties side by side
              </h1>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
                Best value in each category is highlighted automatically ({properties.length} of 3 selected)
              </p>
            </div>
          </div>
        </div>

        {properties.length > 0 && (
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="btn btn-secondary btn-sm"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
            <span>Share comparison</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="surface p-6 rounded-2xl border space-y-4 animate-pulse" style={{ borderColor: 'var(--border)' }}>
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="space-y-2.5">
                <div className="aspect-[16/10] rounded-xl" style={{ background: 'var(--surface-tint)' }} />
                <div className="h-4 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
              </div>
            ))}
          </div>
          {[1, 2, 3, 4, 5].map((r) => (
            <div key={r} className="h-10 rounded-lg" style={{ background: 'var(--surface-tint)' }} />
          ))}
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load comparison"
          description={error}
          actionLabel="Try again"
          onAction={fetchCompareData}
        />
      ) : properties.length === 0 ? (
        <StateCard
          icon={GitCompare}
          title="No properties selected to compare"
          description="Tap Compare on up to 3 property cards to inspect rent, AI fair value, amenities, and verification side by side."
          actionLabel="Browse rentals"
          actionTo="/properties"
        />
      ) : (
        <div
          className="surface rounded-2xl border overflow-x-auto"
          style={{ borderColor: 'var(--border)' }}
        >
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                <th
                  scope="col"
                  className="sticky left-0 z-20 p-4 text-left text-xs font-bold uppercase tracking-wider w-44 sm:w-52 border-r align-bottom"
                  style={{
                    background: 'var(--bg-elevated)',
                    borderColor: 'var(--border)',
                    color: 'var(--ink-faint)'
                  }}
                >
                  Feature
                </th>
                {properties.map((p) => (
                  <th
                    key={p._id}
                    scope="col"
                    className="p-4 text-left align-top min-w-[200px]"
                    style={{ background: 'var(--surface)' }}
                  >
                    <div className="space-y-2.5">
                      <div
                        className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border"
                        style={{ background: 'var(--surface-tint)', borderColor: 'var(--border-soft)' }}
                      >
                        {p.images?.[0] ? (
                          <img src={p.images[0]} alt={p.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--ink-faint)' }}>
                            <Building2 className="w-7 h-7" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/properties/${p._id}`}
                          className="font-semibold text-sm leading-snug line-clamp-2 hover:underline"
                          style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                        >
                          {p.title}
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleRemoveColumn(p._id)}
                          aria-label={`Remove ${p.title} from comparison`}
                          className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--danger-soft)] transition"
                          style={{ color: 'var(--danger)' }}
                          title="Remove from comparison"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <Link
                        to={`/properties/${p._id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        style={{ color: 'var(--brand)' }}
                      >
                        View details <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </Link>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
              {/* Monthly Rent */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Monthly Rent
                </th>
                {properties.map((p) => {
                  const isBest = properties.length > 1 && Number(p.price) === lowestPrice;
                  return (
                    <td
                      key={p._id}
                      className="p-3.5 font-bold tabular-nums"
                      style={isBest ? bestCellStyle : { color: 'var(--brand)' }}
                    >
                      PKR {Number(p.price || 0).toLocaleString()}/mo
                    </td>
                  );
                })}
              </tr>

              {/* AI Fair-Rent Verdict */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  AI Fair-Rent Verdict
                </th>
                {properties.map((p, idx) => {
                  const pred = predictions[p._id];
                  const delta = verdictDeltas[idx];
                  const isBest = properties.length > 1 && delta !== null && delta === bestVerdictDelta;
                  if (!pred || pred.status === 'error') {
                    return (
                      <td key={p._id} className="p-3.5 text-xs" style={{ color: 'var(--ink-faint)' }}>
                        n/a
                      </td>
                    );
                  }
                  if (pred.status === 'rate_limited') {
                    return (
                      <td key={p._id} className="p-3.5 text-xs" style={{ color: 'var(--gold)' }}>
                        {pred.message}
                      </td>
                    );
                  }
                  if (pred.fallback || pred.estimate === null) {
                    return (
                      <td key={p._id} className="p-3.5 text-xs space-y-1" style={{ color: 'var(--ink-soft)' }}>
                        <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                          Estimate unavailable
                        </span>
                        <span className="block text-[11px]">{pred.message}</span>
                        <span className="block text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                          {formatComparablesText(pred.comparables)}
                        </span>
                      </td>
                    );
                  }

                  const verdictMeta = getVerdictMeta(pred.verdict, {
                    hasAskingPrice: Number(p.price) > 0
                  });
                  const confMeta = getConfidenceMeta(pred.confidence);

                  return (
                    <td
                      key={p._id}
                      className="p-3.5 text-xs space-y-1.5"
                      style={isBest ? bestCellStyle : { color: 'var(--ink)' }}
                    >
                      <div>
                        <span className={`badge ${verdictMeta.badgeClass}`}>
                          {verdictMeta.label}
                        </span>
                      </div>
                      <span className="block font-semibold tabular-nums">
                        Est. PKR {pred.estimate.toLocaleString()}/mo
                      </span>
                      {pred.low !== null && pred.high !== null && (
                        <span className="block text-[11px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                          Range: PKR {pred.low.toLocaleString()} – PKR {pred.high.toLocaleString()}
                        </span>
                      )}
                      <span className="block text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                        {verdictMeta.explanation}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                          {formatComparablesText(pred.comparables)}
                        </span>
                        <span className={`badge ${confMeta.badgeClass}`}>
                          {confMeta.label}
                          {confMeta.percent !== null ? ` (${confMeta.percent}%)` : ''}
                        </span>
                      </div>
                      <span className="block text-[10px]" style={{ color: 'var(--ink-faint)' }}>
                        Estimate only — not a guarantee.
                      </span>
                    </td>
                  );
                })}
              </tr>

              {/* Area / Location */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Area / Location
                </th>
                {properties.map((p) => (
                  <td key={p._id} className="p-3.5 text-xs" style={{ color: 'var(--ink)' }}>
                    {p.location || 'n/a'}
                  </td>
                ))}
              </tr>

              {/* Property Type */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Property Type
                </th>
                {properties.map((p) => (
                  <td key={p._id} className="p-3.5 text-xs font-medium" style={{ color: 'var(--ink)' }}>
                    {p.propertyType || 'Apartment'}
                  </td>
                ))}
              </tr>

              {/* Bedrooms */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Bedrooms
                </th>
                {properties.map((p) => {
                  const isBest = properties.length > 1 && Number(p.bedrooms) === highestBeds;
                  return (
                    <td
                      key={p._id}
                      className="p-3.5 text-xs tabular-nums"
                      style={isBest ? bestCellStyle : { color: 'var(--ink)' }}
                    >
                      {p.bedrooms || 1}
                    </td>
                  );
                })}
              </tr>

              {/* Bathrooms */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Bathrooms
                </th>
                {properties.map((p) => {
                  const isBest = properties.length > 1 && Number(p.bathrooms) === highestBaths;
                  return (
                    <td
                      key={p._id}
                      className="p-3.5 text-xs tabular-nums"
                      style={isBest ? bestCellStyle : { color: 'var(--ink)' }}
                    >
                      {p.bathrooms || 1}
                    </td>
                  );
                })}
              </tr>

              {/* Size */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Area Size
                </th>
                {properties.map((p) => (
                  <td key={p._id} className="p-3.5 text-xs" style={{ color: 'var(--ink-soft)' }}>
                    {p.sqft ? `${Number(p.sqft).toLocaleString()} sq ft` : 'Not specified'}
                  </td>
                ))}
              </tr>

              {/* Verified */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Verified
                </th>
                {properties.map((p) => (
                  <td
                    key={p._id}
                    className="p-3.5 text-xs"
                    style={p.verified ? bestCellStyle : { color: 'var(--ink-faint)' }}
                  >
                    {p.verified ? <VerifiedBadge compact /> : 'Not verified'}
                  </td>
                ))}
              </tr>

              {/* Status */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Status
                </th>
                {properties.map((p) => {
                  const available = p.status !== 'Rented';
                  return (
                    <td key={p._id} className="p-3.5 text-xs">
                      <span className={`badge ${available ? 'badge-success' : 'badge-danger'}`}>
                        {p.status || 'Available'}
                      </span>
                    </td>
                  );
                })}
              </tr>

              {/* Views */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Views
                </th>
                {properties.map((p) => {
                  const views = Number(p.viewsCount) || 0;
                  const isBest = properties.length > 1 && views > 0 && views === highestViews;
                  return (
                    <td
                      key={p._id}
                      className="p-3.5 text-xs tabular-nums"
                      style={isBest ? bestCellStyle : { color: 'var(--ink)' }}
                    >
                      {views.toLocaleString()}
                    </td>
                  );
                })}
              </tr>

              {/* Total Amenities */}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 p-3.5 text-left text-xs font-semibold border-r"
                  style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                >
                  Amenities Included
                </th>
                {properties.map((p) => {
                  const count = Array.isArray(p.amenities) ? p.amenities.length : 0;
                  const isBest = properties.length > 1 && count > 0 && count === maxAmenityCount;
                  return (
                    <td
                      key={p._id}
                      className="p-3.5 text-xs tabular-nums"
                      style={isBest ? bestCellStyle : { color: 'var(--ink)' }}
                    >
                      {count} of {AMENITY_OPTIONS.length}
                    </td>
                  );
                })}
              </tr>

              {/* Individual Amenity Rows */}
              {AMENITY_OPTIONS.map((amenity) => {
                const Icon = amenity.icon;
                return (
                  <tr key={amenity.value}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 px-3.5 py-2.5 text-left text-xs font-medium border-r"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                        <span>{amenity.label}</span>
                      </span>
                    </th>
                    {properties.map((p) => {
                      const has = Array.isArray(p.amenities) && p.amenities.includes(amenity.value);
                      return (
                        <td key={p._id} className="px-3.5 py-2.5 text-xs">
                          {has ? (
                            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--success)' }}>
                              <Check className="w-4 h-4" aria-hidden="true" /> Yes
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1" style={{ color: 'var(--ink-faint)' }}>
                              <CrossIcon className="w-3.5 h-3.5" aria-hidden="true" /> No
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
