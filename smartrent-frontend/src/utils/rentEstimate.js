export function formatPKR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  return `PKR ${Math.round(num).toLocaleString()}`;
}

export function getConfidenceMeta(confidence) {
  const num = Number(confidence);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      label: 'Insufficient data',
      percent: null,
      badgeClass: 'badge-neutral'
    };
  }
  const percent = Math.round(num * 100);
  if (num >= 0.85) {
    return {
      label: 'High confidence',
      percent,
      badgeClass: 'badge-success'
    };
  }
  if (num >= 0.7) {
    return {
      label: 'Medium confidence',
      percent,
      badgeClass: 'badge-brand'
    };
  }
  return {
    label: 'Low confidence',
    percent,
    badgeClass: 'badge-gold'
  };
}

export function getVerdictMeta(verdict, { hasAskingPrice = true } = {}) {
  if (verdict === 'below') {
    return {
      label: 'Below market',
      badgeClass: 'badge-success',
      explanation: 'Asking rent is more than 10% below the estimated market median.'
    };
  }
  if (verdict === 'above') {
    return {
      label: 'Above market',
      badgeClass: 'badge-gold',
      explanation: 'Asking rent is more than 10% above the estimated market median.'
    };
  }
  return {
    label: 'Fair',
    badgeClass: 'badge-accent',
    explanation: hasAskingPrice
      ? 'Asking rent is within ±10% of the estimated market median.'
      : 'Estimated fair market rent benchmark from comparable listings.'
  };
}

export function normalizeRentPrediction(rawData) {
  const rawEstimate =
    rawData?.fallback === true || rawData?.estimate === null
      ? null
      : Number(rawData?.estimate ?? rawData?.predictedRent);
  const estimate = Number.isFinite(rawEstimate) && rawEstimate > 0 ? rawEstimate : null;
  const fallback = Boolean(rawData?.fallback) || estimate === null;

  const rawLow = Number(rawData?.low);
  const rawHigh = Number(rawData?.high);
  const low = !fallback && Number.isFinite(rawLow) && rawLow > 0 ? rawLow : null;
  const high = !fallback && Number.isFinite(rawHigh) && rawHigh > 0 ? rawHigh : null;

  const rawConfidence = Number(rawData?.confidence ?? rawData?.confidenceScore);
  const confidence = Number.isFinite(rawConfidence) ? rawConfidence : 0;

  const rawComparables = Number(rawData?.comparables);
  const comparables = Number.isFinite(rawComparables) ? rawComparables : 0;

  const verdict = ['below', 'fair', 'above'].includes(rawData?.verdict)
    ? rawData.verdict
    : 'fair';

  const message =
    rawData?.message ||
    (fallback
      ? 'Not enough comparable listings in the database to produce a reliable estimate.'
      : '');

  return {
    estimate,
    low,
    high,
    confidence,
    comparables,
    verdict,
    fallback,
    message
  };
}

export function formatComparablesText(count) {
  const n = Number(count) || 0;
  return n === 1 ? 'Based on 1 comparable listing' : `Based on ${n} comparable listings`;
}

