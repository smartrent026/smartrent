import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, ArrowRight, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import PropertyCard from '../components/PropertyCard';
import StateCard from '../components/StateCard';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';

const Recommendations = () => {
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchRecommendations = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/recommendations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => null);
      if (res.status === 429) {
        const msg =
          data?.message ||
          'Too many recommendation requests. Please wait a minute and try again.';
        setError(msg);
        showToast(msg, 'error');
        return;
      }
      if (res.ok && data?.success) {
        setRecommendations(data.data?.recommendations || []);
      } else {
        setError(data?.message || 'Could not compute personalized recommendations.');
      }
    } catch (err) {
      console.error('Failed to load recommendations:', err);
      const msg = 'Network error: unable to reach the server right now.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  const handleBook = async (propertyId, price) => {
    const token = getStoredToken();
    if (!token) {
      showToast('Please log in as a renter to book properties', 'error');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId,
          startDate: new Date(),
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          totalPrice: price
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Booking request submitted successfully!', 'success');
      } else {
        showToast(data.message || 'Failed to submit booking', 'error');
      }
    } catch (err) {
      showToast('Error booking property', 'error');
    }
  };

  return (
    <div className="w-full py-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <span className="badge badge-brand mb-2">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> SmartRent AI Engine
          </span>
          <h1 className="text-3xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            Personalized recommendations
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--ink-soft)' }}>
            Matches based on your location, budget, and property type preferences.
          </p>
        </div>

        <Link to="/properties" className="btn btn-secondary btn-sm flex items-center gap-1.5">
          <span>All listings</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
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
          title="Couldn't load AI recommendations"
          description={error}
          actionLabel="Try again"
          onAction={fetchRecommendations}
        />
      ) : recommendations.length === 0 ? (
        <StateCard
          icon={Sparkles}
          title="No matches yet"
          description="Add your preferred Lahore neighborhood and budget in your profile to rank listings by fit."
          actionLabel="Set preferences"
          actionTo="/profile"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {recommendations.map((prop) => (
            <PropertyCard
              key={prop._id}
              property={prop}
              showDescription
              reason={prop.reason}
              matchReasons={prop.matchReasons}
              singleBookButton
              bookLabel="Book recommended property"
              onBook={handleBook}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default Recommendations;
