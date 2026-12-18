import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  Sparkles, CheckCircle, AlertCircle, MapPin, Bed, Bath, ArrowLeft, 
  MessageCircle, Pencil, Trash2, Calendar, Clock, X, Loader2,
  Share2, Copy, MessageSquare, GitCompare, Check, Flag, Wallet
} from 'lucide-react';
import PropertyAnalyticsBadge from '../components/PropertyAnalyticsBadge';
import BookmarkButton from '../components/BookmarkButton';
import PropertyMiniMap from '../components/PropertyMiniMap';
import PropertyGallery from '../components/PropertyGallery';
import StateCard from '../components/StateCard';
import VerifiedBadge from '../components/VerifiedBadge';
import { StarRatingDisplay } from '../components/StarRating';
import ScheduleVisitPanel from '../components/ScheduleVisitPanel';
import PropertyReviewsSection from '../components/PropertyReviewsSection';
import { AMENITY_MAP } from '../utils/amenities';
import { useCompare } from '../context/CompareContext';
import { getStoredUser } from '../utils/authStorage';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { showToast } from '../utils/toast';
import {
  normalizeRentPrediction,
  getConfidenceMeta,
  getVerdictMeta,
  formatComparablesText
} from '../utils/rentEstimate';

const PropertyFairRentBadge = ({ property }) => {
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const propertyId = property?._id;
  const location = property?.location;
  const bedrooms = property?.bedrooms;
  const bathrooms = property?.bathrooms;
  const propertyType = property?.propertyType;
  const price = property?.price;
  const amenitiesKey = Array.isArray(property?.amenities) ? property.amenities.join('|') : '';

  useEffect(() => {
    if (!location) return undefined;

    const controller = new AbortController();
    let active = true;

    const loadPrediction = async () => {
      setLoading(true);
      setError('');
      setIsRateLimited(false);

      try {
        const res = await fetch(`${API_BASE}/rent-prediction`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            location,
            bedrooms,
            bathrooms,
            propertyType,
            amenities: amenitiesKey ? amenitiesKey.split('|') : [],
            askingPrice: price
          })
        });
        const data = await res.json();
        if (!active) return;

        if (res.status === 429) {
          setIsRateLimited(true);
          setPrediction(null);
          setError(
            data?.message ||
              'Rate limit reached for rent estimates. Please wait a moment and try again.'
          );
          return;
        }

        if (!res.ok || !data?.success || !data?.data) {
          setPrediction(null);
          setError(data?.message || 'Unable to compute rent estimate right now.');
          return;
        }

        setPrediction(normalizeRentPrediction(data.data));
      } catch (err) {
        if (!active || err?.name === 'AbortError') return;
        setPrediction(null);
        setError('Network error while loading the rent estimate.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPrediction();

    return () => {
      active = false;
      controller.abort();
    };
  }, [propertyId, location, bedrooms, bathrooms, propertyType, price, amenitiesKey, retryTick]);

  if (!location) return null;

  if (loading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading AI fair rent estimate"
        className="surface p-4 my-4 space-y-2.5 animate-pulse"
        style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-4 w-40 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
          <div className="h-5 w-24 rounded-full" style={{ background: 'var(--surface-tint-strong)' }} />
        </div>
        <div className="h-5 w-56 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
        <div className="h-3.5 w-3/4 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="surface p-4 my-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          background: isRateLimited ? 'var(--gold-soft)' : 'var(--danger-soft)',
          borderColor: 'var(--border)',
          color: isRateLimited ? 'var(--gold)' : 'var(--danger)'
        }}
      >
        <div className="flex items-start gap-2.5 text-xs font-medium">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold">AI fair rent estimate unavailable</p>
            <p className="mt-0.5 opacity-90">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRetryTick((t) => t + 1)}
          className="btn btn-secondary btn-sm shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!prediction) return null;

  if (prediction.fallback || prediction.estimate === null) {
    return (
      <div
        className="surface p-4 my-4 space-y-2"
        style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <p className="text-xs font-bold" style={{ color: 'var(--brand-strong)' }}>
              AI fair rent estimate
            </p>
          </div>
          <span className="badge badge-neutral">Estimate unavailable</span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {prediction.message}
        </p>
        <p className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--ink-faint)' }}>
          {formatComparablesText(prediction.comparables)}
        </p>
      </div>
    );
  }

  const verdictMeta = getVerdictMeta(prediction.verdict, {
    hasAskingPrice: Number(price) > 0
  });
  const confMeta = getConfidenceMeta(prediction.confidence);

  return (
    <div
      className="surface p-4 my-4 space-y-3"
      style={{ background: 'var(--brand-soft)', borderColor: 'var(--border)' }}
    >
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-start gap-3">
          <div
            className="p-2.5 rounded-lg shrink-0"
            style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
          >
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold" style={{ color: 'var(--brand-strong)' }}>
              AI fair rent estimate
            </p>
            <p className="text-sm mt-0.5 tabular-nums" style={{ color: 'var(--ink)' }}>
              Estimated rent:{' '}
              <span className="font-extrabold">
                PKR {prediction.estimate.toLocaleString()}/mo
              </span>
            </p>
            {prediction.low !== null && prediction.high !== null && (
              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                Typical range: PKR {prediction.low.toLocaleString()} – PKR{' '}
                {prediction.high.toLocaleString()}/mo
              </p>
            )}
          </div>
        </div>

        <span className={`badge ${verdictMeta.badgeClass}`}>
          {prediction.verdict === 'below' || prediction.verdict === 'fair' ? (
            <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{verdictMeta.label}</span>
        </span>
      </div>

      <p className="text-xs" style={{ color: 'var(--ink)' }}>
        {verdictMeta.explanation}
      </p>

      <div className="flex flex-wrap items-center gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-soft)' }}>
        <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--ink-soft)' }}>
          {formatComparablesText(prediction.comparables)}
        </span>
        <span className={`badge ${confMeta.badgeClass}`}>
          {confMeta.label}
          {confMeta.percent !== null ? ` (${confMeta.percent}%)` : ''}
        </span>
        <span className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>
          Advisory estimate only, not a guarantee.
        </span>
      </div>
    </div>
  );
};

const PropertyDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [property, setProperty] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [messaging, setMessaging] = useState(false);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [bookingStart, setBookingStart] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [bookingEnd, setBookingEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Inaccurate Information');
  const [reportNote, setReportNote] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const shareRef = useRef(null);
  const { isCompared, toggleCompare } = useCompare();

  useEffect(() => {
    if (!shareOpen) return undefined;
    const handleOutside = (e) => {
      if (shareRef.current && !shareRef.current.contains(e.target)) {
        setShareOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setShareOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [shareOpen]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || !id) return;
    fetch(`${API_BASE}/saved-properties/ids`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.ids) {
          setIsSaved(data.data.ids.includes(id));
        }
      })
      .catch(err => console.error(err));
  }, [id]);

  useEffect(() => {
    const fetchProperty = async () => {
      try {
        const res = await fetch(`${API_BASE}/properties/${id}?_t=${Date.now()}`, {
          cache: 'no-store'
        });
        const data = await res.json();
        if (data.success && data.data?.property) {
          setProperty(data.data.property);
        } else {
          setError(data.message || 'Property not found');
        }
      } catch (err) {
        setError('Failed to fetch property details');
      } finally {
        setLoading(false);
      }
    };

    fetchProperty();
  }, [id]);

  const setDurationMonths = (months) => {
    const s = bookingStart ? new Date(bookingStart) : new Date();
    const e = new Date(s);
    e.setMonth(e.getMonth() + months);
    setBookingEnd(e.toISOString().split('T')[0]);
  };

  const calculateDays = () => {
    if (!bookingStart || !bookingEnd) return 0;
    const s = new Date(bookingStart);
    const e = new Date(bookingEnd);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
    return Math.max(0, Math.round((e - s) / (1000 * 60 * 60 * 24)));
  };

  const calculateTotal = () => {
    if (!property?.price) return 0;
    const days = calculateDays();
    if (days <= 0) return property.price;
    return Math.round((property.price / 30) * days);
  };

  const handleBook = () => {
    if (property?.status === 'Rented') {
      return;
    }
    const token = getStoredToken();
    if (!token) {
      showToast('Please log in as a renter to book properties', 'error');
      navigate('/login');
      return;
    }
    setBookingSuccess(false);
    setShowBookingModal(true);
  };

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) {
      showToast('Please log in as a renter to book properties', 'error');
      navigate('/login');
      return;
    }

    const s = new Date(bookingStart);
    const eDate = new Date(bookingEnd);
    if (eDate <= s) {
      showToast('Move-out date must be after move-in date', 'error');
      return;
    }

    setBookingSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId: property._id,
          startDate: s.toISOString(),
          endDate: eDate.toISOString(),
          totalPrice: calculateTotal()
        })
      });
      const data = await res.json();
      if (data.success) {
        setBookingSuccess(true);
      } else {
        showToast(data.message || 'Failed to submit booking', 'error');
      }
    } catch (err) {
      showToast('Error booking property', 'error');
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleMessageOwner = async () => {
    const token = getStoredToken();
    if (!token) {
      showToast('Please log in to message the owner', 'error');
      return;
    }
    if (!property?.owner?._id) {
      showToast('Owner information is not available for this listing', 'error');
      return;
    }

    setMessaging(true);
    try {
      const res = await fetch(`${API_BASE}/messaging/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          landlordId: property.owner._id,
          propertyId: property._id
        })
      });
      const data = await res.json();
      if (data.success) {
        const conversation = data.data?.conversation || data.conversation || data.data;
        navigate('/messages', { state: { openConversationId: conversation?._id } });
      } else {
        showToast(data.message || 'Failed to start conversation', 'error');
      }
    } catch (err) {
      showToast('Error starting conversation with owner', 'error');
    } finally {
      setMessaging(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Are you sure you want to permanently delete "${property.title}"?`)) {
      return;
    }
    const token = getStoredToken();
    try {
      const res = await fetch(`${API_BASE}/properties/${property._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToast('Listing deleted successfully', 'success');
        navigate('/properties');
      } else {
        showToast(data.message || 'Failed to delete property', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('Error deleting property', 'error');
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      showToast('Listing link copied to clipboard', 'success');
    } catch {
      showToast('Could not copy link automatically', 'error');
    } finally {
      setShareOpen(false);
    }
  };

  const handleShareWhatsApp = () => {
    const shareUrl = window.location.href;
    const text = `Check out "${property?.title}" (${property?.location}) on SmartRent.AI — PKR ${property?.price?.toLocaleString()}/mo: ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setShareOpen(false);
  };

  const currentUser = getStoredUser();
  const ownerId = property?.owner?._id || property?.owner;
  const canManage = Boolean(currentUser?._id && (currentUser._id === ownerId || currentUser.role === 'admin'));

  const handleReviewSummaryChange = useCallback((nextSummary) => {
    setProperty((prev) =>
      prev
        ? {
            ...prev,
            ratingAverage: nextSummary.ratingAverage,
            ratingCount: nextSummary.ratingCount
          }
        : prev
    );
  }, []);

  const handleOpenReportModal = () => {
    if (!getStoredToken()) {
      showToast('Please sign in to report a listing.', 'error');
      return;
    }
    setReportReason('Inaccurate Information');
    setReportNote('');
    setShowReportModal(true);
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !property?._id) return;
    setSubmittingReport(true);
    try {
      const res = await fetch(`${API_BASE}/reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId: property._id,
          reason: reportReason,
          note: reportNote.trim()
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowReportModal(false);
        showToast(data.message || 'Listing reported for admin review.', 'success');
      } else {
        showToast(data.message || 'Could not submit report.', 'error');
      }
    } catch {
      showToast('Network error submitting report.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full space-y-6 animate-pulse">
        <div className="h-5 w-32 rounded" style={{ background: 'var(--surface-tint)' }} />
        <div className="surface overflow-hidden">
          <div className="aspect-[16/10] sm:h-[420px] w-full" style={{ background: 'var(--surface-tint)' }} />
          <div className="p-6 sm:p-8 space-y-4">
            <div className="h-7 w-2/3 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
            <div className="h-4 w-1/3 rounded" style={{ background: 'var(--surface-tint)' }} />
            <div className="h-24 w-full rounded-xl" style={{ background: 'var(--surface-tint)' }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Listing unavailable"
          description={error || 'This property may have been removed or the link is incorrect.'}
          actionLabel="Browse all listings"
          actionTo="/properties"
        />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <Link to="/properties" className="inline-flex items-center min-h-[44px] text-sm font-medium transition" style={{ color: 'var(--brand)' }}>
        <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to listings
      </Link>

      <div className="surface overflow-hidden">
        <PropertyGallery
          images={property.images}
          title={property.title}
          propertyType={property.propertyType}
          price={property.price}
          propertyId={property._id}
          isSaved={isSaved}
          onSaveToggle={(_, s) => setIsSaved(s)}
        />

        <div className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span
                  className="inline-block text-[10px] font-bold px-2 py-0.5 rounded"
                  style={
                    property.status === 'Rented'
                      ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                      : { background: 'var(--success-soft)', color: 'var(--success)' }
                  }
                >
                  {property.status || 'Available'}
                </span>
                {property.verified && <VerifiedBadge />}
                {Number(property.ratingCount) > 0 && (
                  <StarRatingDisplay
                    ratingAverage={property.ratingAverage}
                    ratingCount={property.ratingCount}
                    compact
                  />
                )}
                {canManage && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border)', color: 'var(--brand)' }}>
                    Your Listing
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold mb-2" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>{property.title}</h1>
              <p className="flex items-center" style={{ color: 'var(--ink-soft)' }}>
                <MapPin className="w-4 h-4 mr-1" style={{ color: 'var(--ink-faint)' }} />
                {property.location}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              {canManage ? (
                <>
                  <Link
                    to={`/edit-property/${property._id}`}
                    className="btn btn-primary btn-lg flex-1 sm:flex-none flex items-center justify-center gap-1.5"
                  >
                    <Pencil className="w-4 h-4" /> Edit listing
                  </Link>
                  <button
                    onClick={handleDelete}
                    className="btn btn-danger btn-lg flex-1 sm:flex-none flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" /> Delete
                  </button>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <BookmarkButton
                    propertyId={property._id}
                    isSaved={isSaved}
                    onToggle={(_, s) => setIsSaved(s)}
                    buttonVariant="button"
                  />

                  <div ref={shareRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShareOpen((v) => !v)}
                      aria-expanded={shareOpen}
                      aria-haspopup="menu"
                      className="btn btn-secondary btn-sm flex items-center gap-1.5"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Share</span>
                    </button>

                    {shareOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-2 w-52 rounded-xl border shadow-xl p-1.5 z-30"
                        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleCopyLink}
                          className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold flex items-center gap-2 hover:bg-[var(--surface-tint)] transition"
                          style={{ color: 'var(--ink)' }}
                        >
                          <Copy className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} />
                          <span>Copy listing link</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleShareWhatsApp}
                          className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold flex items-center gap-2 hover:bg-[var(--surface-tint)] transition"
                          style={{ color: 'var(--ink)' }}
                        >
                          <MessageSquare className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span>Share on WhatsApp</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={handleBook}
                    disabled={property.status === 'Rented'}
                    className="btn btn-primary btn-lg flex-1 sm:flex-none"
                  >
                    {property.status === 'Rented' ? 'Currently rented' : 'Book now'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 mb-4">
            {!canManage && property.owner && property.owner._id && (
              <button
                onClick={handleMessageOwner}
                disabled={messaging}
                className="btn btn-secondary btn-sm"
              >
                <MessageCircle className="w-4 h-4" /> {messaging ? 'Opening chat…' : 'Message owner'}
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleCompare(property)}
              aria-pressed={isCompared(property._id)}
              className="btn btn-secondary btn-sm"
              style={
                isCompared(property._id)
                  ? { background: 'var(--brand-soft)', borderColor: 'var(--brand)', color: 'var(--brand-strong)' }
                  : undefined
              }
            >
              {isCompared(property._id) ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <GitCompare className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isCompared(property._id) ? 'In comparison' : 'Compare'}</span>
            </button>
            {!canManage && (
              <button
                type="button"
                onClick={handleOpenReportModal}
                className="btn btn-ghost btn-sm flex items-center gap-1.5"
                style={{ color: 'var(--danger)' }}
                title="Report inaccurate or suspicious listing"
              >
                <Flag className="w-4 h-4" aria-hidden="true" />
                <span>Report</span>
              </button>
            )}
            {canManage && (
              <div ref={shareRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShareOpen((v) => !v)}
                  aria-expanded={shareOpen}
                  aria-haspopup="menu"
                  className="btn btn-secondary btn-sm flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share listing</span>
                </button>
                {shareOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 mt-2 w-52 rounded-xl border shadow-xl p-1.5 z-30"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleCopyLink}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold flex items-center gap-2 hover:bg-[var(--surface-tint)] transition"
                      style={{ color: 'var(--ink)' }}
                    >
                      <Copy className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} />
                      <span>Copy listing link</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleShareWhatsApp}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-semibold flex items-center gap-2 hover:bg-[var(--surface-tint)] transition"
                      style={{ color: 'var(--ink)' }}
                    >
                      <MessageSquare className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                      <span>Share on WhatsApp</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <PropertyAnalyticsBadge
            demand={property.demand}
            locationAnalytics={property.locationAnalytics}
            viewsCount={property.viewsCount}
          />

          <PropertyFairRentBadge property={property} />

          <div className="flex items-center gap-6 my-6 p-4 rounded-xl" style={{ background: 'var(--surface-tint)' }}>
            <div className="flex flex-col items-center">
              <span className="text-xs font-bold uppercase mb-1" style={{ color: 'var(--ink-faint)' }}>Type</span>
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>{property.propertyType}</span>
            </div>
            <div className="w-px h-8" style={{ background: 'var(--border)' }}></div>
            <div className="flex flex-col items-center">
              <span className="text-xs font-bold uppercase mb-1" style={{ color: 'var(--ink-faint)' }}>Bedrooms</span>
              <span className="font-semibold flex items-center" style={{ color: 'var(--ink)' }}><Bed className="w-4 h-4 mr-1" /> {property.bedrooms}</span>
            </div>
            <div className="w-px h-8" style={{ background: 'var(--border)' }}></div>
            <div className="flex flex-col items-center">
              <span className="text-xs font-bold uppercase mb-1" style={{ color: 'var(--ink-faint)' }}>Bathrooms</span>
              <span className="font-semibold flex items-center" style={{ color: 'var(--ink)' }}><Bath className="w-4 h-4 mr-1" /> {property.bathrooms}</span>
            </div>
          </div>

          {/* Move-in Cost Estimate Breakdown (never invents deposit when absent) */}
          <div
            className="mb-6 p-4 rounded-xl border space-y-2"
            style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
          >
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--ink)' }}>
                Estimated Move-in Cost
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
              <div className="p-2.5 rounded-lg border" style={{ background: 'var(--surface)', borderColor: 'var(--border-soft)' }}>
                <span className="block" style={{ color: 'var(--ink-faint)' }}>First month rent</span>
                <span className="font-bold text-sm tabular-nums" style={{ color: 'var(--ink)' }}>
                  PKR {Number(property.price || 0).toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-lg border" style={{ background: 'var(--surface)', borderColor: 'var(--border-soft)' }}>
                <span className="block" style={{ color: 'var(--ink-faint)' }}>Security deposit</span>
                <span className="font-bold text-sm tabular-nums" style={{ color: Number(property.securityDeposit) > 0 ? 'var(--ink)' : 'var(--ink-soft)' }}>
                  {Number(property.securityDeposit) > 0
                    ? `PKR ${Number(property.securityDeposit).toLocaleString()}`
                    : 'Ask the owner'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg border" style={{ background: 'var(--brand-soft)', borderColor: 'var(--brand)' }}>
                <span className="block" style={{ color: 'var(--brand-strong)' }}>Estimated move-in total</span>
                <span className="font-extrabold text-sm tabular-nums" style={{ color: 'var(--brand-strong)' }}>
                  {Number(property.securityDeposit) > 0
                    ? `PKR ${(Number(property.price || 0) + Number(property.securityDeposit)).toLocaleString()}`
                    : `PKR ${Number(property.price || 0).toLocaleString()} + deposit`}
                </span>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold mb-2" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>Description</h2>
            <p className="leading-relaxed whitespace-pre-line" style={{ color: 'var(--ink-soft)' }}>
              {property.description}
            </p>
          </div>

          {Array.isArray(property.amenities) && property.amenities.length > 0 && (
            <div className="mt-6">
              <h2 className="text-lg font-semibold mb-3" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Amenities &amp; Features
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {property.amenities.map((amenity) => {
                  const Icon = AMENITY_MAP[amenity]?.icon || CheckCircle;
                  return (
                    <div
                      key={amenity}
                      className="flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-soft)',
                        color: 'var(--ink)'
                      }}
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{ background: 'var(--brand-soft)', color: 'var(--brand-strong)' }}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span>{amenity}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6">
            <PropertyMiniMap
              lat={Array.isArray(property.geo?.coordinates) ? property.geo.coordinates[1] : null}
              lng={Array.isArray(property.geo?.coordinates) ? property.geo.coordinates[0] : null}
              title={property.title}
              location={property.location}
            />
          </div>

          {property.owner && property.owner.name && (
            <div className="mt-8 pt-6 border-t" style={{ borderColor: 'var(--border-soft)' }}>
              <h2 className="text-sm font-bold uppercase tracking-wide mb-3" style={{ color: 'var(--ink-faint)' }}>Listed by</h2>
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center font-bold"
                  style={{ background: 'var(--brand-soft)', color: 'var(--brand-strong)' }}
                >
                  {property?.owner?.name?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div>
                  <p className="font-bold" style={{ color: 'var(--ink)' }}>{property.owner.name}</p>
                  <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>Property owner</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Schedule a Visit Panel */}
      <ScheduleVisitPanel property={property} />

      {/* Verified Reviews & Ratings */}
      <PropertyReviewsSection property={property} onSummaryChange={handleReviewSummaryChange} />

      {/* Report Listing Modal */}
      {showReportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-listing-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitReport}
            className="surface max-w-md w-full p-6 rounded-2xl border shadow-2xl space-y-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="w-5 h-5" style={{ color: 'var(--danger)' }} aria-hidden="true" />
                <h2
                  id="report-listing-title"
                  className="text-lg font-semibold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
                >
                  Report listing
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg hover:bg-[var(--surface-tint)]"
                style={{ color: 'var(--ink-soft)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-reason" className="field-label">Reason</label>
              <select
                id="report-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="input"
              >
                <option value="Inaccurate Information">Inaccurate Information</option>
                <option value="Suspected Fraud / Scam">Suspected Fraud / Scam</option>
                <option value="Already Rented">Already Rented</option>
                <option value="Inappropriate Content">Inappropriate Content</option>
                <option value="Duplicate Listing">Duplicate Listing</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="report-note" className="field-label mb-0">Details (optional)</label>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                  {reportNote.length}/500
                </span>
              </div>
              <textarea
                id="report-note"
                rows={3}
                maxLength={500}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Tell admins what needs review..."
                className="input resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="btn btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button type="submit" disabled={submittingReport} className="btn btn-danger btn-sm">
                {submittingReport ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Submit report'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Booking Date & Rental Period Selection Modal */}
      {showBookingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="surface max-w-lg w-full rounded-2xl p-6 border shadow-2xl relative space-y-5"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              onClick={() => {
                setShowBookingModal(false);
                setBookingSuccess(false);
              }}
              className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-[var(--surface-tint)] transition"
              style={{ color: 'var(--ink-soft)' }}
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            {bookingSuccess ? (
              <div className="text-center py-6 space-y-4">
                <div
                  className="w-16 h-16 rounded-full mx-auto flex items-center justify-center"
                  style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}
                >
                  <CheckCircle className="w-9 h-9" />
                </div>
                <h3 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                  Booking Request Sent!
                </h3>
                <p className="text-sm max-w-sm mx-auto" style={{ color: 'var(--ink-soft)' }}>
                  Your booking request for <strong className="text-[var(--ink)]">{property.title}</strong> has been submitted. The owner has been notified.
                </p>
                <div
                  className="p-4 rounded-xl text-left text-xs space-y-1.5"
                  style={{ background: 'var(--surface-tint)', borderColor: 'var(--border-soft)' }}
                >
                  <p className="flex justify-between">
                    <span style={{ color: 'var(--ink-faint)' }}>Rental Period:</span>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                      {new Date(bookingStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} –{' '}
                      {new Date(bookingEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  </p>
                  <p className="flex justify-between">
                    <span style={{ color: 'var(--ink-faint)' }}>Duration:</span>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                      {calculateDays()} days (~{Math.max(1, Math.round(calculateDays() / 30))} mo)
                    </span>
                  </p>
                  <p className="flex justify-between font-bold pt-1 border-t" style={{ borderColor: 'var(--border)' }}>
                    <span style={{ color: 'var(--ink)' }}>Total Rent:</span>
                    <span style={{ color: 'var(--brand)' }}>{calculateTotal().toLocaleString()} PKR</span>
                  </p>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => {
                      setShowBookingModal(false);
                      setBookingSuccess(false);
                    }}
                    className="btn btn-secondary flex-1"
                  >
                    Done
                  </button>
                  <button
                    onClick={() => navigate('/bookings')}
                    className="btn btn-primary flex-1"
                  >
                    Go to My Bookings
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="space-y-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Calendar className="w-5 h-5" style={{ color: 'var(--brand)' }} />
                    <h3 className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                      Select Rental Dates
                    </h3>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--ink-soft)' }}>
                    Choose your move-in and lease end date for <strong className="text-[var(--ink)]">{property.title}</strong>.
                  </p>
                </div>

                {/* Duration Presets */}
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: 'var(--ink-faint)' }}>
                    Quick Durations
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: '1 Month', months: 1 },
                      { label: '3 Months', months: 3 },
                      { label: '6 Months', months: 6 },
                      { label: '1 Year', months: 12 }
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setDurationMonths(p.months)}
                        className="py-1.5 text-xs rounded-lg border font-semibold hover:border-[var(--brand)] transition text-center"
                        style={{
                          background: 'var(--surface-tint)',
                          borderColor: 'var(--border)',
                          color: 'var(--ink)'
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--ink)' }}>
                      Move-in Date
                    </label>
                    <input
                      type="date"
                      required
                      value={bookingStart}
                      min={new Date().toISOString().split('T')[0]}
                      onChange={(e) => setBookingStart(e.target.value)}
                      className="input w-full"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--ink)' }}>
                      Move-out Date
                    </label>
                    <input
                      type="date"
                      required
                      value={bookingEnd}
                      min={bookingStart || new Date().toISOString().split('T')[0]}
                      onChange={(e) => setBookingEnd(e.target.value)}
                      className="input w-full"
                    />
                  </div>
                </div>

                {/* Price Breakdown */}
                <div
                  className="p-3.5 rounded-xl text-xs space-y-1.5 border"
                  style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
                >
                  <div className="flex justify-between" style={{ color: 'var(--ink-soft)' }}>
                    <span>Monthly Rate:</span>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>PKR {property.price?.toLocaleString()}/mo</span>
                  </div>
                  <div className="flex justify-between" style={{ color: 'var(--ink-soft)' }}>
                    <span>Calculated Duration:</span>
                    <span className="font-semibold" style={{ color: 'var(--ink)' }}>{calculateDays()} days</span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t font-bold text-sm" style={{ borderColor: 'var(--border)' }}>
                    <span style={{ color: 'var(--ink)' }}>Estimated Total Rent:</span>
                    <span className="text-base" style={{ color: 'var(--brand)' }}>
                      PKR {calculateTotal().toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowBookingModal(false)}
                    className="btn btn-secondary flex-1"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={bookingSubmitting || calculateDays() <= 0}
                    className="btn btn-primary flex-1 flex items-center justify-center gap-1.5"
                  >
                    {bookingSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Submitting…
                      </>
                    ) : (
                      'Confirm Request'
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PropertyDetail;
