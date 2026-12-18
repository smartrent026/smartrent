/**
 * Pure-Node explainable rent prediction engine.
 * Method: Median rent per tiered comparable group (area + type + bedrooms)
 * with IQR outlier removal and an optional OLS linear regression adjustment for size.
 */

function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computePercentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Removes obvious outliers using the Tukey IQR fence (Q1 - 1.5*IQR, Q3 + 1.5*IQR).
 * Only filters when at least 4 samples exist.
 */
function removeOutliersIQR(items, getValue = (x) => x) {
  if (!Array.isArray(items) || items.length < 4) return items || [];
  const vals = items
    .map(getValue)
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (vals.length < 4) return items;

  const q1 = computePercentile(vals, 0.25);
  const q3 = computePercentile(vals, 0.75);
  const iqr = q3 - q1;
  if (iqr <= 0) return items;

  const lower = q1 - 1.5 * iqr;
  const upper = q3 + 1.5 * iqr;
  const filtered = items.filter((item) => {
    const v = getValue(item);
    return Number.isFinite(v) && v >= lower && v <= upper;
  });
  return filtered.length >= 2 ? filtered : items;
}

/**
 * Fits simple OLS regression: price = intercept + slope * sqft.
 * Returns null if fewer than 3 valid (sqft, price) pairs or zero variance in sqft.
 */
function fitSizeRegression(samples) {
  const valid = samples
    .map((s) => ({
      x: Number(s.sqft ?? s.sizeSqft ?? 0),
      y: Number(s.price)
    }))
    .filter((p) => Number.isFinite(p.x) && p.x > 0 && Number.isFinite(p.y) && p.y > 0);

  if (valid.length < 3) return null;

  const meanX = valid.reduce((acc, p) => acc + p.x, 0) / valid.length;
  const meanY = valid.reduce((acc, p) => acc + p.y, 0) / valid.length;

  let num = 0;
  let den = 0;
  for (const p of valid) {
    const dx = p.x - meanX;
    num += dx * (p.y - meanY);
    den += dx * dx;
  }
  if (den <= 0) return null;

  const slope = num / den;
  const intercept = meanY - slope * meanX;
  return { slope, intercept, meanX, meanY, count: valid.length };
}

function roundToNearest500(value) {
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.max(500, Math.round(value / 500) * 500);
}

function isFurnished(listing) {
  if (!listing) return false;
  if (listing.furnished === true) return true;
  if (Array.isArray(listing.amenities)) {
    return listing.amenities.some((a) => String(a).toLowerCase() === 'furnished');
  }
  return false;
}

function normalizeToken(value) {
  return String(value || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

/**
 * Computes verdict ('below' | 'fair' | 'above') for an asking price vs estimate.
 */
function computeVerdict(askingPrice, estimate) {
  const ask = Number(askingPrice);
  const est = Number(estimate);
  if (!Number.isFinite(ask) || ask <= 0 || !Number.isFinite(est) || est <= 0) {
    return 'fair';
  }
  const ratio = ask / est;
  if (ratio < 0.9) return 'below';
  if (ratio > 1.1) return 'above';
  return 'fair';
}

/**
 * Selects tiered comparable listings from an in-memory array of listings.
 */
function selectComparables(input, listings) {
  const areaToken = normalizeToken(input.location);
  const beds = Number(input.bedrooms);
  const type = input.propertyType ? String(input.propertyType).toLowerCase() : null;

  const valid = (Array.isArray(listings) ? listings : []).filter((l) => {
    const price = Number(l?.price);
    return Number.isFinite(price) && price > 0 && l?.status !== 'Rented' && l?.isHidden !== true;
  });

  const tiers = [
    {
      name: 'area_type_beds',
      baseConfidence: 0.9,
      fn: (l) =>
        areaToken &&
        String(l.location || '').toLowerCase().includes(areaToken) &&
        type &&
        String(l.propertyType || '').toLowerCase() === type &&
        Number(l.bedrooms) === beds
    },
    {
      name: 'area_beds',
      baseConfidence: 0.82,
      fn: (l) =>
        areaToken &&
        String(l.location || '').toLowerCase().includes(areaToken) &&
        Number(l.bedrooms) === beds
    },
    {
      name: 'type_beds',
      baseConfidence: 0.72,
      fn: (l) =>
        type &&
        String(l.propertyType || '').toLowerCase() === type &&
        Number(l.bedrooms) === beds
    },
    {
      name: 'beds',
      baseConfidence: 0.62,
      fn: (l) => Number(l.bedrooms) === beds
    }
  ];

  for (const tier of tiers) {
    const matches = valid.filter(tier.fn);
    if (matches.length >= 3) {
      return { comparables: matches, tier: tier.name, baseConfidence: tier.baseConfidence };
    }
  }

  return { comparables: [], tier: 'insufficient_data', baseConfidence: 0 };
}

/**
 * Predicts rent from a list of real listings.
 * Returns { estimate, low, high, confidence, comparables, verdict, fallback, message, tier }.
 */
function predictFromListings(input, listings) {
  const { comparables: rawComparables, tier, baseConfidence } = selectComparables(input, listings);

  if (rawComparables.length < 3) {
    return {
      estimate: null,
      low: null,
      high: null,
      confidence: 0,
      comparables: rawComparables.length,
      verdict: 'fair',
      fallback: true,
      tier,
      message: 'Not enough comparable listings in the database to produce a reliable estimate.'
    };
  }

  const cleaned = removeOutliersIQR(rawComparables, (l) => Number(l.price));
  const prices = cleaned.map((l) => Number(l.price)).sort((a, b) => a - b);
  const median = computeMedian(prices);

  let adjusted = median;

  // Optional OLS regression adjustment for size when both input and peers provide sqft
  const inputSqft = Number(input.sqft);
  if (Number.isFinite(inputSqft) && inputSqft > 0) {
    const reg = fitSizeRegression(cleaned);
    if (reg) {
      const delta = (inputSqft - reg.meanX) * reg.slope;
      // Bound size adjustment to ±35% of median to prevent extrapolation blow-up
      const maxDelta = median * 0.35;
      const boundedDelta = Math.max(-maxDelta, Math.min(maxDelta, delta));
      adjusted += boundedDelta;
    }
  }

  // Modest adjustment for furnished status compared to peer share
  const inputFurnished =
    input.furnished === true ||
    (Array.isArray(input.amenities) &&
      input.amenities.some((a) => String(a).toLowerCase() === 'furnished'));
  const peerFurnishedShare =
    cleaned.filter((l) => isFurnished(l)).length / cleaned.length;
  if (inputFurnished && peerFurnishedShare < 0.5) {
    adjusted *= 1.08;
  } else if (!inputFurnished && peerFurnishedShare > 0.7) {
    adjusted *= 0.94;
  }

  const estimate = roundToNearest500(adjusted);
  const q1 = computePercentile(prices, 0.25);
  const q3 = computePercentile(prices, 0.75);
  const low = roundToNearest500(prices.length >= 4 && q1 < estimate ? q1 : estimate * 0.85);
  const high = roundToNearest500(prices.length >= 4 && q3 > estimate ? q3 : estimate * 1.15);

  const countBonus = Math.min(0.05, Math.max(0, cleaned.length - 3) * 0.01);
  const confidence = Number(Math.min(0.95, baseConfidence + countBonus).toFixed(2));
  const verdict = computeVerdict(input.askingPrice, estimate);

  return {
    estimate,
    low,
    high,
    confidence,
    comparables: cleaned.length,
    verdict,
    fallback: false,
    tier,
    message: `Estimate based on ${cleaned.length} comparable listings (${tier.replace(/_/g, ' ')}).`
  };
}

/**
 * Evaluates regression metrics: MAE, RMSE, R2.
 */
function computeRegressionMetrics(actuals, predictions) {
  const n = Math.min(actuals.length, predictions.length);
  if (n === 0) return { mae: null, rmse: null, r2: null, count: 0 };

  let absSum = 0;
  let sqSum = 0;
  const meanActual = actuals.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;

  for (let i = 0; i < n; i += 1) {
    const err = predictions[i] - actuals[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    const diff = actuals[i] - meanActual;
    ssTot += diff * diff;
  }

  const mae = Math.round(absSum / n);
  const rmse = Math.round(Math.sqrt(sqSum / n));
  const r2 = ssTot > 0 ? Number((1 - sqSum / ssTot).toFixed(4)) : 0;

  return { mae, rmse, r2, count: n };
}

module.exports = {
  computeMedian,
  removeOutliersIQR,
  fitSizeRegression,
  computeVerdict,
  selectComparables,
  predictFromListings,
  computeRegressionMetrics
};
