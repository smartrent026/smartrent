import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Mail,
  Pause,
  Play,
  Pencil,
  Trash2,
  ExternalLink,
  Loader2,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import StateCard from '../components/StateCard';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';

function buildSearchUrl(filters = {}) {
  const params = new URLSearchParams();
  if (filters.location) params.set('location', filters.location);
  if (filters.type) params.set('type', filters.type);
  if (filters.minPrice) params.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice) params.set('maxPrice', String(filters.maxPrice));
  if (filters.bedrooms) params.set('bedrooms', String(filters.bedrooms));
  if (Array.isArray(filters.amenities) && filters.amenities.length > 0) {
    params.set('amenities', filters.amenities.join(','));
  }
  if (filters.verified) params.set('verified', 'true');
  return `/properties?${params.toString()}`;
}

export default function SavedSearches() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searches, setSearches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [unsubMessage, setUnsubMessage] = useState('');

  const fetchSavedSearches = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/saved-searches?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Could not load saved searches.');
      }
      setSearches(data.data?.savedSearches || []);
    } catch (err) {
      setError(err?.message || 'Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubToken = searchParams.get('unsubscribe');
    if (unsubToken) {
      fetch(`${API_BASE}/saved-searches/unsubscribe/${encodeURIComponent(unsubToken)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setUnsubMessage(data.message || 'Email alerts turned off.');
            showToast(data.message || 'Email alerts turned off.', 'success');
            fetchSavedSearches();
          }
          const next = new URLSearchParams(searchParams);
          next.delete('unsubscribe');
          setSearchParams(next, { replace: true });
        })
        .catch(() => {});
    }
  }, [searchParams, setSearchParams, fetchSavedSearches]);

  useEffect(() => {
    fetchSavedSearches();
  }, [fetchSavedSearches]);

  const handleUpdate = async (id, patchBody, toastText) => {
    const token = getStoredToken();
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/saved-searches/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(patchBody)
      });
      const data = await res.json();
      if (data.success && data.data?.savedSearch) {
        setSearches((prev) =>
          prev.map((s) => (s._id === id ? data.data.savedSearch : s))
        );
        setEditingId(null);
        if (toastText) showToast(toastText, 'success');
      } else {
        showToast(data.message || 'Failed to update saved search.', 'error');
      }
    } catch {
      showToast('Network error updating saved search.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    const token = getStoredToken();
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/saved-searches/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setSearches((prev) => prev.filter((s) => s._id !== id));
        showToast('Saved search deleted.', 'success');
      } else {
        showToast(data.message || 'Failed to delete saved search.', 'error');
      }
    } catch {
      showToast('Network error deleting saved search.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>
            <Bell className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Saved Searches &amp; Alerts
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
              Get notified in-app and via batched email when matching listings arrive ({searches.length}/10 used).
            </p>
          </div>
        </div>

        <Link to="/properties" className="btn btn-primary btn-sm">
          Browse &amp; create search
        </Link>
      </div>

      {unsubMessage && (
        <div
          className="p-3.5 rounded-xl border flex items-center gap-2 text-xs sm:text-sm font-semibold"
          style={{ background: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{unsubMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface p-5 rounded-2xl border h-28" style={{ borderColor: 'var(--border)' }} />
          ))}
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load saved searches"
          description={error}
          actionLabel="Try again"
          onAction={fetchSavedSearches}
        />
      ) : searches.length === 0 ? (
        <StateCard
          icon={Bell}
          title="No saved searches yet"
          description="Filter properties by area, budget, bedrooms, or amenities and tap Save this search to get alerted automatically."
          actionLabel="Browse properties"
          actionTo="/properties"
        />
      ) : (
        <div className="space-y-4">
          {searches.map((s) => {
            const f = s.filters || {};
            const isBusy = busyId === s._id;
            const filterChips = [
              f.location ? `Area: ${f.location}` : null,
              f.type ? `Type: ${f.type}` : null,
              f.minPrice ? `Min PKR ${Number(f.minPrice).toLocaleString()}` : null,
              f.maxPrice ? `Max PKR ${Number(f.maxPrice).toLocaleString()}` : null,
              f.bedrooms ? `${f.bedrooms}+ Beds` : null,
              f.verified ? 'Verified only' : null,
              ...(Array.isArray(f.amenities) ? f.amenities : [])
            ].filter(Boolean);

            return (
              <article
                key={s._id}
                className="surface p-4 sm:p-5 rounded-2xl border space-y-3"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className="font-semibold text-base truncate"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                      >
                        {s.name}
                      </h2>
                      <span className={`badge ${s.active ? 'badge-success' : 'badge-gold'}`}>
                        {s.active ? 'Active' : 'Paused'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {filterChips.map((chip) => (
                        <span
                          key={chip}
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
                          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link to={buildSearchUrl(f)} className="btn btn-secondary btn-sm text-xs">
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Matches
                    </Link>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleUpdate(
                          s._id,
                          { active: !s.active },
                          s.active ? 'Saved search paused.' : 'Saved search resumed.'
                        )
                      }
                      className="btn btn-secondary btn-sm text-xs"
                    >
                      {s.active ? (
                        <>
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" /> Resume
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingId(editingId === s._id ? null : s._id);
                        setEditName(s.name);
                      }}
                      aria-label={`Edit ${s.name}`}
                      className="btn btn-ghost btn-sm text-xs"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(s._id)}
                      aria-label={`Delete ${s.name}`}
                      className="btn btn-ghost btn-sm text-xs"
                      style={{ color: 'var(--danger)' }}
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--border-soft)' }}>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleUpdate(
                        s._id,
                        { notifyInApp: !s.notifyInApp },
                        `In-app alerts ${s.notifyInApp ? 'off' : 'on'}.`
                      )
                    }
                    aria-pressed={Boolean(s.notifyInApp)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer"
                    style={{
                      background: s.notifyInApp ? 'var(--brand-soft)' : 'var(--surface-2)',
                      borderColor: s.notifyInApp ? 'var(--brand)' : 'var(--border)',
                      color: s.notifyInApp ? 'var(--brand-strong)' : 'var(--ink-faint)'
                    }}
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>In-app: {s.notifyInApp ? 'On' : 'Off'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleUpdate(
                        s._id,
                        { notifyEmail: !s.notifyEmail },
                        `Email alerts ${s.notifyEmail ? 'off' : 'on'}.`
                      )
                    }
                    aria-pressed={Boolean(s.notifyEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer"
                    style={{
                      background: s.notifyEmail ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: s.notifyEmail ? 'var(--accent)' : 'var(--border)',
                      color: s.notifyEmail ? 'var(--accent)' : 'var(--ink-faint)'
                    }}
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Email: {s.notifyEmail ? 'On' : 'Off'}</span>
                  </button>
                </div>

                {editingId === s._id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!editName.trim()) {
                        showToast('Name cannot be empty.', 'error');
                        return;
                      }
                      handleUpdate(s._id, { name: editName.trim() }, 'Saved search renamed.');
                    }}
                    className="flex flex-wrap gap-2 pt-2"
                  >
                    <input
                      type="text"
                      maxLength={80}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="input text-xs flex-1 min-w-[200px]"
                      aria-label="Search name"
                    />
                    <button type="submit" disabled={isBusy} className="btn btn-primary btn-sm">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="btn btn-secondary btn-sm"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

