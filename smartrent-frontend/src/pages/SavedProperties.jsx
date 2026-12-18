import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, ArrowRight, AlertCircle } from 'lucide-react';
import PropertyCard from '../components/PropertyCard';
import StateCard from '../components/StateCard';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';

const SavedProperties = () => {
  const [saved, setSaved] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState(null);

  const fetchSaved = async () => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/saved-properties`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success && data.data?.saved) {
        setSaved(data.data.saved.filter((item) => item.property != null));
      } else {
        setError(data.message || 'Could not load your saved homes.');
      }
    } catch (err) {
      console.error('Error fetching saved properties:', err);
      setError('Unable to reach the server right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSaved();
  }, []);

  const handleRemove = async (propertyId) => {
    if (!propertyId) return;
    setRemovingId(propertyId);
    const token = getStoredToken();
    try {
      const res = await fetch(`${API_BASE}/saved-properties/${propertyId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setSaved((prev) => prev.filter((item) => item.property?._id !== propertyId));
        showToast('Removed from saved properties', 'info');
      } else {
        showToast(data.message || 'Could not remove saved property', 'error');
      }
    } catch (err) {
      console.error('Error removing saved property:', err);
      showToast('Error removing saved property', 'error');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)' }}>
            <Bookmark className="w-6 h-6" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Saved properties
              </h1>
              {!loading && !error && saved.length > 0 && (
                <span className="badge badge-brand">
                  {saved.length} saved
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
              Shortlisted homes and apartments saved to your personal collection
            </p>
          </div>
        </div>

        <Link to="/properties" className="btn btn-secondary btn-sm flex items-center gap-1.5">
          Browse listings <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="tag-card animate-pulse flex flex-col">
              <div className="aspect-[16/10]" style={{ background: 'var(--surface-tint)' }} />
              <div className="p-4 space-y-2.5">
                <div className="h-3 w-20 rounded" style={{ background: 'var(--surface-tint)' }} />
                <div className="h-5 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                <div className="h-4 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load saved homes"
          description={error}
          actionLabel="Try again"
          onAction={fetchSaved}
        />
      ) : saved.length === 0 ? (
        <StateCard
          icon={Bookmark}
          title="No saved homes yet"
          description="Tap the bookmark button on any listing to keep your favorites here."
          actionLabel="Browse rentals"
          actionTo="/properties"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {saved.map((item) => {
            const p = item.property;
            if (!p) return null;
            return (
              <PropertyCard
                key={item._id || p._id}
                property={p}
                showDescription
                showActions
                onRemove={handleRemove}
                removing={removingId === p._id}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default SavedProperties;
