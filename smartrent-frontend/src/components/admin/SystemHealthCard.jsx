import React from 'react';
import { Server, CheckCircle2, AlertCircle, Cpu } from 'lucide-react';

const AI_LABELS = {
  rentPrediction: 'Rent Prediction',
  recommendation: 'Recommendations',
  chatbot: 'AI Chatbot',
  aiDescription: 'Description Writer'
};

export default function SystemHealthCard({ health, loading = false, error = '' }) {
  if (loading) {
    return (
      <div
        className="surface p-5 rounded-2xl border animate-pulse h-36"
        style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
      />
    );
  }

  if (error || !health) {
    return (
      <div
        className="surface p-5 rounded-2xl border text-xs flex items-center gap-2"
        style={{ borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
      >
        <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--danger)' }} aria-hidden="true" />
        <span>{error || 'System health metrics unavailable.'}</span>
      </div>
    );
  }

  const aiEntries = Object.entries(health.aiMetrics || {});
  const uptimeMin = Math.floor((health.uptimeSeconds || 0) / 60);

  return (
    <section
      aria-labelledby="admin-health-heading"
      className="surface p-5 rounded-2xl border space-y-4"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Server className="w-4 h-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <h2 id="admin-health-heading" className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
            System &amp; AI health
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`badge ${health.dbOk ? 'badge-success' : 'badge-danger'}`}>
            {health.dbOk ? (
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-3 h-3" aria-hidden="true" />
            )}
            <span>DB: {health.dbState}</span>
          </span>
          <span className="badge badge-neutral tabular-nums">
            Uptime: {uptimeMin}m
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {aiEntries.map(([key, metrics]) => (
          <div
            key={key}
            className="p-3 rounded-xl border space-y-1"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-soft)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--ink)' }}>
              <Cpu className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span className="truncate">{AI_LABELS[key] || key}</span>
            </div>
            <p className="text-xs tabular-nums" style={{ color: 'var(--ink-soft)' }}>
              {metrics.calls} calls • {metrics.errors} errors
            </p>
            <p className="text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
              Avg {metrics.avgLatencyMs} ms
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

