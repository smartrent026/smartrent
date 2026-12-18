import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, AlertCircle } from 'lucide-react';
import { API_BASE } from '../../utils/apiConfig';
import { showToast } from '../../utils/toast';
import {
  normalizeRentPrediction,
  getConfidenceMeta,
  getVerdictMeta,
  formatComparablesText
} from '../../utils/rentEstimate';

const AREA_OPTIONS = ['DHA', 'Gulberg', 'Bahria Town', 'Johar Town', 'Askari 10', 'Askari 11'];
const TYPE_OPTIONS = ['House', 'Apartment', 'Upper Portion', 'Lower Portion', 'Villa', 'Studio'];

export default function HomeRentCalculator() {
  const [calcArea, setCalcArea] = useState('Gulberg');
  const [calcType, setCalcType] = useState('House');
  const [calcBeds, setCalcBeds] = useState('3');
  const [calcAskingPrice, setCalcAskingPrice] = useState('');
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState('');
  const [calcResult, setCalcResult] = useState(null);

  const handleEstimateRent = async (e) => {
    e.preventDefault();
    setCalcLoading(true);
    setCalcError('');
    setCalcResult(null);

    const cleanAsking = String(calcAskingPrice || '').replace(/[^0-9.]/g, '');
    const askingNum = cleanAsking ? Number(cleanAsking) : null;
    const hasAskingPrice = Number.isFinite(askingNum) && askingNum > 0;

    try {
      const payload = {
        location: `${calcArea}, Lahore`,
        propertyType: calcType,
        bedrooms: Number(calcBeds)
      };
      if (hasAskingPrice) {
        payload.askingPrice = askingNum;
      }

      const res = await fetch(`${API_BASE}/rent-prediction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.status === 429) {
        const msg =
          data?.message ||
          'Too many rent estimate requests. Wait a minute and try again.';
        setCalcError(msg);
        showToast(msg, 'error');
        return;
      }

      if (!res.ok || !data?.success || !data?.data) {
        const msg = data?.message || 'Could not compute rent estimate right now.';
        setCalcError(msg);
        return;
      }

      const normalized = normalizeRentPrediction(data.data);
      setCalcResult({
        ...normalized,
        area: calcArea,
        propertyType: calcType,
        bedrooms: Number(calcBeds),
        askingPrice: hasAskingPrice ? askingNum : null,
        hasAskingPrice
      });
    } catch {
      const msg = 'Could not reach the server. Check your connection and try again.';
      setCalcError(msg);
      showToast(msg, 'error');
    } finally {
      setCalcLoading(false);
    }
  };

  const renderRangeMeter = () => {
    if (!calcResult || calcResult.fallback || calcResult.estimate === null) return null;

    const est = calcResult.estimate;
    const low = calcResult.low ?? Math.round(est * 0.85);
    const high = calcResult.high ?? Math.round(est * 1.15);
    const asking = calcResult.askingPrice;

    const scaleValues = [low, est, high];
    if (asking) scaleValues.push(asking);
    const rawMin = Math.min(...scaleValues);
    const rawMax = Math.max(...scaleValues);
    const padding = Math.max(5000, Math.round((rawMax - rawMin) * 0.18));
    const minScale = Math.max(0, rawMin - padding);
    const maxScale = rawMax + padding;
    const span = Math.max(1, maxScale - minScale);

    const toPct = (val) => Math.max(2, Math.min(98, Math.round(((val - minScale) / span) * 100)));
    const lowPct = toPct(low);
    const highPct = toPct(high);
    const estPct = toPct(est);
    const askingPct = asking ? toPct(asking) : null;

    return (
      <div className="space-y-3 pt-1" aria-label={`Fair rent range from PKR ${low.toLocaleString()} to PKR ${high.toLocaleString()}, estimated median PKR ${est.toLocaleString()}`}>
        <div className="relative pt-7 pb-6">
          {/* Asking price callout pin */}
          {askingPct !== null && (
            <div
              className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
              style={{ left: `${askingPct}%` }}
            >
              <span
                className="px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap tabular-nums border"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent-strong)'
                }}
              >
                Asking PKR {asking.toLocaleString()}
              </span>
              <span
                className="w-0.5 h-2.5"
                style={{ background: 'var(--accent)' }}
                aria-hidden="true"
              />
            </div>
          )}

          {/* Track */}
          <div
            className="relative h-2.5 w-full rounded-full"
            style={{ background: 'var(--border)' }}
          >
            {/* Low-to-High Fair Market Band */}
            <div
              className="absolute top-0 bottom-0 rounded-full"
              style={{
                left: `${lowPct}%`,
                width: `${Math.max(4, highPct - lowPct)}%`,
                background: 'var(--brand)'
              }}
            />

            {/* Estimate Marker */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full border-2"
              style={{
                left: `${estPct}%`,
                background: 'var(--surface)',
                borderColor: 'var(--brand-strong)'
              }}
              aria-hidden="true"
            />

            {/* Asking Rent Marker */}
            {askingPct !== null && (
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rotate-45 border-2"
                style={{
                  left: `${askingPct}%`,
                  background: 'var(--accent)',
                  borderColor: 'var(--surface)'
                }}
                aria-hidden="true"
              />
            )}
          </div>

          {/* Low / Estimate / High Labels */}
          <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums mt-2.5" style={{ color: 'var(--ink-soft)' }}>
            <span>Low: PKR {low.toLocaleString()}</span>
            <span style={{ color: 'var(--brand-strong)' }}>Estimate: PKR {est.toLocaleString()}</span>
            <span>High: PKR {high.toLocaleString()}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      id="rent-calculator"
      aria-labelledby="home-calculator-heading"
      className="border-y"
      style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
    >
      <div className="w-full px-5 sm:px-6 lg:px-10 py-12 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Form */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <h2
              id="home-calculator-heading"
              className="text-2xl sm:text-3xl font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Check whether an asking rent is fair
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              Choose a Lahore area, home type, and bedroom count. Optionally enter an asking rent to see where it lands against comparable active listings.
            </p>
          </div>

          <form onSubmit={handleEstimateRent} className="space-y-3">
            <div>
              <label htmlFor="calc-area" className="field-label">
                Lahore area
              </label>
              <select
                id="calc-area"
                value={calcArea}
                onChange={(e) => setCalcArea(e.target.value)}
                className="input"
              >
                {AREA_OPTIONS.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="calc-type" className="field-label">
                  Property type
                </label>
                <select
                  id="calc-type"
                  value={calcType}
                  onChange={(e) => setCalcType(e.target.value)}
                  className="input"
                >
                  {TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="calc-beds" className="field-label">
                  Bedrooms
                </label>
                <select
                  id="calc-beds"
                  value={calcBeds}
                  onChange={(e) => setCalcBeds(e.target.value)}
                  className="input"
                >
                  {[1, 2, 3, 4, 5, 6].map((b) => (
                    <option key={b} value={String(b)}>
                      {b} {b === 1 ? 'Bedroom' : 'Bedrooms'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="calc-asking-price" className="field-label">
                Asking rent to check (PKR, optional)
              </label>
              <input
                id="calc-asking-price"
                type="text"
                inputMode="numeric"
                value={calcAskingPrice}
                onChange={(e) => setCalcAskingPrice(e.target.value)}
                placeholder="e.g. 65,000"
                className="input"
              />
            </div>

            <button
              type="submit"
              disabled={calcLoading}
              className="btn btn-primary btn-block"
            >
              <Calculator className="w-4 h-4" aria-hidden="true" />
              <span>{calcLoading ? 'Calculating estimate…' : 'Estimate monthly rent'}</span>
            </button>
          </form>
        </div>

        {/* Right: Visual Range Meter Result */}
        <div
          className="lg:col-span-7 p-6 sm:p-7 rounded-xl border space-y-4"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          {calcLoading ? (
            <div aria-busy="true" aria-label="Loading rent estimate" className="space-y-4 animate-pulse">
              <div className="flex items-center justify-between gap-2">
                <div className="h-4 w-40 rounded" style={{ background: 'var(--surface-tint)' }} />
                <div className="h-5 w-24 rounded-full" style={{ background: 'var(--surface-tint)' }} />
              </div>
              <div className="h-10 w-56 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
              <div className="h-3 w-full rounded-full" style={{ background: 'var(--surface-tint)' }} />
              <div className="h-4 w-2/3 rounded" style={{ background: 'var(--surface-tint)' }} />
            </div>
          ) : calcError ? (
            <div
              role="alert"
              className="p-4 rounded-lg text-sm flex items-start gap-2.5"
              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{calcError}</span>
            </div>
          ) : calcResult && (calcResult.fallback || calcResult.estimate === null) ? (
            <div className="space-y-3" aria-live="polite">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  Rent estimate unavailable for this combination
                </span>
                <span className="badge badge-neutral">Estimate unavailable</span>
              </div>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                {calcResult.message}
              </p>
              <p className="text-xs font-medium tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                {formatComparablesText(calcResult.comparables)}
              </p>
              <Link
                to={`/properties?location=${encodeURIComponent(calcResult.area)}`}
                className="btn btn-secondary btn-sm"
              >
                Browse all {calcResult.area} listings
              </Link>
            </div>
          ) : calcResult && !calcResult.fallback && calcResult.estimate !== null ? (() => {
            const verdictMeta = getVerdictMeta(calcResult.verdict, {
              hasAskingPrice: calcResult.hasAskingPrice
            });
            const confMeta = getConfidenceMeta(calcResult.confidence);
            const filterMin =
              calcResult.low ?? Math.max(1000, Math.round((calcResult.estimate * 0.85) / 500) * 500);
            const filterMax =
              calcResult.high ?? Math.round((calcResult.estimate * 1.15) / 500) * 500;

            return (
              <div className="space-y-4" aria-live="polite">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                      Estimated monthly rent ({calcResult.area}, {calcResult.bedrooms}-bed {calcResult.propertyType.toLowerCase()})
                    </p>
                    <p
                      className="text-3xl sm:text-4xl font-bold tabular-nums mt-1"
                      style={{ color: 'var(--brand-strong)' }}
                    >
                      PKR {calcResult.estimate.toLocaleString()}
                      <span className="text-sm font-medium ml-1" style={{ color: 'var(--ink-soft)' }}>
                        /month
                      </span>
                    </p>
                  </div>
                  <span className={`badge ${verdictMeta.badgeClass}`}>
                    {verdictMeta.label}
                  </span>
                </div>

                {renderRangeMeter()}

                <p className="text-sm" style={{ color: 'var(--ink)' }}>
                  {verdictMeta.explanation}
                </p>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t"
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                      {formatComparablesText(calcResult.comparables)}
                    </span>
                    <span className={`badge ${confMeta.badgeClass}`}>
                      {confMeta.label}
                      {confMeta.percent !== null ? ` (${confMeta.percent}%)` : ''}
                    </span>
                  </div>

                  <Link
                    to={`/properties?location=${encodeURIComponent(calcResult.area)}&type=${encodeURIComponent(
                      calcResult.propertyType
                    )}&bedrooms=${calcResult.bedrooms}&minPrice=${filterMin}&maxPrice=${filterMax}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Browse listings in this range
                  </Link>
                </div>

                <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
                  This is an advisory estimate computed from comparable active listings, not a guaranteed lease price.
                </p>
              </div>
            );
          })() : (
            <div className="space-y-4">
              <h3 className="text-base font-semibold" style={{ color: 'var(--ink)' }}>
                Rent range meter
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                Select a neighborhood and home configuration on the left to see the comparable median, typical low–high range, and how many listings support the estimate.
              </p>
              <div
                className="h-2.5 w-full rounded-full"
                style={{ background: 'var(--surface-tint-strong)' }}
                aria-hidden="true"
              />
              <div className="flex justify-between text-xs" style={{ color: 'var(--ink-faint)' }}>
                <span>Low quartile</span>
                <span>Comparable median</span>
                <span>High quartile</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
