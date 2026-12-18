const metrics = {
  rentPrediction: { calls: 0, errors: 0, totalLatencyMs: 0 },
  recommendation: { calls: 0, errors: 0, totalLatencyMs: 0 },
  chatbot: { calls: 0, errors: 0, totalLatencyMs: 0 },
  aiDescription: { calls: 0, errors: 0, totalLatencyMs: 0 }
};

/**
 * Records latency and error counts for an AI feature without any personal data.
 * Never pass user emails, phones, IDs, IP addresses, or raw message text here.
 */
function recordAiMetric({ feature, ok = true, durationMs = 0, errorType = null }) {
  const bucket = metrics[feature] || (metrics[feature] = { calls: 0, errors: 0, totalLatencyMs: 0 });
  const safeDuration = Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs) : 0;

  bucket.calls += 1;
  bucket.totalLatencyMs += safeDuration;
  if (!ok) bucket.errors += 1;

  if (process.env.NODE_ENV !== 'test') {
    const entry = {
      event: 'ai_metric',
      feature,
      ok: Boolean(ok),
      durationMs: safeDuration,
      ...(errorType ? { errorType: String(errorType).slice(0, 64) } : {})
    };
    console.info(JSON.stringify(entry));
  }
}

function getAiMetrics() {
  const snapshot = {};
  for (const [feature, data] of Object.entries(metrics)) {
    snapshot[feature] = {
      calls: data.calls,
      errors: data.errors,
      avgLatencyMs: data.calls > 0 ? Math.round(data.totalLatencyMs / data.calls) : 0
    };
  }
  return snapshot;
}

function resetAiMetrics() {
  for (const data of Object.values(metrics)) {
    data.calls = 0;
    data.errors = 0;
    data.totalLatencyMs = 0;
  }
}

module.exports = {
  recordAiMetric,
  getAiMetrics,
  resetAiMetrics
};
