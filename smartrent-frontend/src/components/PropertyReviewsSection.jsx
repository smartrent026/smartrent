import React, { useState, useEffect, useCallback } from 'react';
import {
  Star,
  MessageSquarePlus,
  Pencil,
  Trash2,
  Loader2,
  Reply,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import StateCard from './StateCard';
import { StarRatingDisplay, StarRatingInput } from './StarRating';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { getStoredUser } from '../utils/authStorage';
import { showToast } from '../utils/toast';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function PropertyReviewsSection({ property, onSummaryChange }) {
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({
    ratingAverage: Number(property?.ratingAverage) || 0,
    ratingCount: Number(property?.ratingCount) || 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [eligibility, setEligibility] = useState(null);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [replyingId, setReplyingId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [savingReply, setSavingReply] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [mountNow] = useState(() => Date.now());

  const token = getStoredToken();
  const currentUser = getStoredUser();
  const propertyOwnerId = String(property?.owner?._id || property?.owner || '');

  const loadReviews = useCallback(
    async (pageNum = 1, append = false) => {
      if (!property?._id) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');

      try {
        const res = await fetch(
          `${API_BASE}/properties/${property._id}/reviews?page=${pageNum}&limit=10&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Could not load reviews.');
        }

        const list = data.data?.reviews || [];
        const nextSummary = data.data?.summary || {
          ratingAverage: 0,
          ratingCount: 0,
          distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
        };
        setReviews((prev) => (append ? [...prev, ...list] : list));
        setSummary(nextSummary);
        setPagination(
          data.data?.pagination || {
            page: pageNum,
            limit: 10,
            total: list.length,
            totalPages: 1,
            hasMore: false
          }
        );
        if (typeof onSummaryChange === 'function') {
          onSummaryChange(nextSummary);
        }
      } catch (err) {
        if (!append) setError(err?.message || 'Unable to load reviews right now.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [property?._id, onSummaryChange]
  );

  const loadEligibility = useCallback(async () => {
    if (!property?._id || !token) {
      setEligibility(null);
      return;
    }
    try {
      const res = await fetch(
        `${API_BASE}/reviews/eligibility?property=${encodeURIComponent(property._id)}&_t=${Date.now()}`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      const data = await res.json();
      if (data.success && data.data) {
        setEligibility(data.data);
      }
    } catch {
      setEligibility(null);
    }
  }, [property?._id, token]);

  useEffect(() => {
    loadReviews(1, false);
    loadEligibility();
  }, [loadReviews, loadEligibility]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) {
      showToast('Please write a short review comment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          propertyId: property._id,
          rating: newRating,
          comment: newComment.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Thank you! Your verified review is now live.', 'success');
        setNewComment('');
        setNewRating(5);
        await Promise.all([loadReviews(1, false), loadEligibility()]);
      } else {
        showToast(data.message || 'Could not submit review.', 'error');
      }
    } catch {
      showToast('Network error while posting review.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (rev) => {
    setEditingId(rev._id);
    setEditRating(rev.rating);
    setEditComment(rev.comment);
  };

  const handleSaveEdit = async (reviewId) => {
    if (!editComment.trim()) {
      showToast('Comment cannot be empty.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`${API_BASE}/reviews/${reviewId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          rating: editRating,
          comment: editComment.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Review updated.', 'success');
        setEditingId(null);
        await loadReviews(1, false);
      } else {
        showToast(data.message || 'Could not update review.', 'error');
      }
    } catch {
      showToast('Network error while updating review.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteReview = async (reviewId) => {
    setDeletingId(reviewId);
    try {
      const res = await fetch(`${API_BASE}/reviews/${reviewId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        showToast('Review removed.', 'success');
        setConfirmDeleteId(null);
        await Promise.all([loadReviews(1, false), loadEligibility()]);
      } else {
        showToast(data.message || 'Could not remove review.', 'error');
      }
    } catch {
      showToast('Network error while deleting review.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmitReply = async (reviewId) => {
    if (!replyText.trim()) {
      showToast('Please write a reply first.', 'error');
      return;
    }
    setSavingReply(true);
    try {
      const res = await fetch(`${API_BASE}/reviews/${reviewId}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ text: replyText.trim() })
      });
      const data = await res.json();
      if (data.success && data.data?.review) {
        showToast('Reply posted.', 'success');
        setReplyingId(null);
        setReplyText('');
        setReviews((prev) =>
          prev.map((r) => (r._id === reviewId ? data.data.review : r))
        );
      } else {
        showToast(data.message || 'Could not post reply.', 'error');
      }
    } catch {
      showToast('Network error while posting reply.', 'error');
    } finally {
      setSavingReply(false);
    }
  };

  if (!property) return null;

  return (
    <section
      aria-labelledby="verified-reviews-heading"
      className="surface p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}
          >
            <Star className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="verified-reviews-heading"
              className="text-xl font-semibold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Verified Tenant Reviews
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--ink-soft)' }}>
              Submitted exclusively by renters with approved bookings.
            </p>
          </div>
        </div>

        <StarRatingDisplay
          ratingAverage={summary.ratingAverage}
          ratingCount={summary.ratingCount}
          showEmpty
        />
      </div>

      {/* Rating Average & Distribution Bar */}
      {summary.ratingCount > 0 && (
        <div
          className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 rounded-2xl border items-center"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)' }}
        >
          <div className="md:col-span-4 text-center md:text-left space-y-1 md:border-r md:pr-5" style={{ borderColor: 'var(--border-soft)' }}>
            <p
              className="text-4xl font-bold tabular-nums"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              {Number(summary.ratingAverage || 0).toFixed(1)}
            </p>
            <StarRatingDisplay
              ratingAverage={summary.ratingAverage}
              ratingCount={summary.ratingCount}
            />
            <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
              Based on {summary.ratingCount} verified {summary.ratingCount === 1 ? 'review' : 'reviews'}
            </p>
          </div>

          <div className="md:col-span-8 space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = Number(summary.distribution?.[star] || 0);
              const pct = summary.ratingCount > 0 ? Math.round((count / summary.ratingCount) * 100) : 0;
              return (
                <div key={star} className="flex items-center gap-3 text-xs">
                  <span className="w-12 font-semibold tabular-nums shrink-0" style={{ color: 'var(--ink-soft)' }}>
                    {star} {star === 1 ? 'star' : 'stars'}
                  </span>
                  <div
                    className="flex-1 h-2.5 rounded-full overflow-hidden"
                    style={{ background: 'var(--surface-tint)' }}
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${star} stars: ${count} reviews`}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, background: 'var(--gold)' }}
                    />
                  </div>
                  <span className="w-10 text-right tabular-nums shrink-0" style={{ color: 'var(--ink-faint)' }}>
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Server-Gated Review Form (Eligible Renters Only) */}
      {eligibility?.eligible === true ? (
        <form
          onSubmit={handleSubmitReview}
          className="p-4 sm:p-5 rounded-2xl border space-y-4"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--brand)' }}
        >
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
              Write your verified review
            </h3>
          </div>

          <div className="space-y-1.5">
            <span className="field-label block">Your rating</span>
            <StarRatingInput value={newRating} onChange={setNewRating} disabled={submitting} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="review-comment" className="field-label mb-0">
                Your experience
              </label>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                {newComment.length}/1000
              </span>
            </div>
            <textarea
              id="review-comment"
              rows={3}
              required
              maxLength={1000}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Share honest feedback about the property condition, neighborhood, and landlord communication..."
              className="input resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={submitting} className="btn btn-primary btn-sm min-h-[44px]">
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Publishing…
                </>
              ) : (
                'Publish review'
              )}
            </button>
          </div>
        </form>
      ) : token && eligibility?.reason === 'no_approved_booking' ? (
        <p className="text-xs px-3.5 py-2.5 rounded-xl border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}>
          Renters with an approved booking for this listing can leave a verified review.
        </p>
      ) : null}

      {/* Review List */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2].map((n) => (
            <div key={n} className="p-4 rounded-xl border space-y-2.5" style={{ borderColor: 'var(--border-soft)' }}>
              <div className="h-4 w-36 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
              <div className="h-3 w-full rounded" style={{ background: 'var(--surface-tint)' }} />
              <div className="h-3 w-2/3 rounded" style={{ background: 'var(--surface-tint)' }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <StateCard
          icon={AlertCircle}
          tone="error"
          title="Couldn't load reviews"
          description={error}
          actionLabel="Try again"
          onAction={() => loadReviews(1, false)}
        />
      ) : reviews.length === 0 ? (
        <StateCard
          icon={Star}
          title="No verified reviews yet"
          description="Be the first renter with an approved booking to share feedback on this property."
        />
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => {
            const reviewerId = String(rev.reviewer?._id || '');
            const isReviewer = Boolean(currentUser?._id && reviewerId === String(currentUser._id));
            const isAdmin = currentUser?.role === 'admin';
            const isOwner = Boolean(currentUser?._id && propertyOwnerId && String(currentUser._id) === propertyOwnerId);
            const createdMs = rev.createdAt ? Date.parse(rev.createdAt) : NaN;
            const withinEditWindow = Number.isFinite(createdMs) && mountNow - createdMs <= SEVEN_DAYS_MS;
            const canEdit = isReviewer && withinEditWindow;
            const canDelete = isReviewer || isAdmin;
            const canReply = isOwner && !rev.ownerReply?.text;

            return (
              <article
                key={rev._id}
                className="p-4 sm:p-5 rounded-2xl border space-y-3"
                style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-soft)' }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm" style={{ color: 'var(--ink)' }}>
                        {rev.reviewer?.firstName || 'Tenant'}
                      </span>
                      <span className="badge badge-accent">
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" /> Verified stay
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-0.5" aria-label={`${rev.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5"
                            style={{
                              color: n <= rev.rating ? 'var(--gold)' : 'var(--ink-faint)',
                              fill: n <= rev.rating ? 'var(--gold)' : 'transparent'
                            }}
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                      {rev.createdAt && (
                        <span className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                          {new Date(rev.createdAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {(canEdit || canDelete || canReply) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canReply && replyingId !== rev._id && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(rev._id);
                            setReplyText('');
                          }}
                          className="btn btn-secondary btn-sm text-xs"
                        >
                          <Reply className="w-3.5 h-3.5" /> Reply
                        </button>
                      )}
                      {canEdit && editingId !== rev._id && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(rev)}
                          aria-label="Edit review"
                          className="btn btn-ghost btn-sm text-xs"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                      )}
                      {canDelete && (
                        confirmDeleteId === rev._id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === rev._id}
                              onClick={() => handleDeleteReview(rev._id)}
                              className="btn btn-danger btn-sm text-xs"
                            >
                              {deletingId === rev._id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Confirm remove'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn btn-ghost btn-sm text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rev._id)}
                            aria-label="Remove review"
                            className="btn btn-ghost btn-sm text-xs"
                            style={{ color: 'var(--danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>

                {editingId === rev._id ? (
                  <div className="space-y-3 pt-1">
                    <StarRatingInput value={editRating} onChange={setEditRating} disabled={savingEdit} />
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                      className="input resize-none"
                    />
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="btn btn-secondary btn-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(rev._id)}
                        className="btn btn-primary btn-sm"
                      >
                        {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: 'var(--ink-soft)' }}>
                    {rev.comment}
                  </p>
                )}

                {rev.ownerReply?.text && (
                  <div
                    className="p-3.5 rounded-xl border-l-4 space-y-1"
                    style={{
                      background: 'var(--surface-2)',
                      borderColor: 'var(--brand)'
                    }}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--brand)' }}>
                      Owner reply
                    </p>
                    <p className="text-xs sm:text-sm" style={{ color: 'var(--ink)' }}>
                      {rev.ownerReply.text}
                    </p>
                  </div>
                )}

                {replyingId === rev._id && (
                  <div className="p-3.5 rounded-xl border space-y-2.5" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                    <label htmlFor={`reply-${rev._id}`} className="field-label mb-0">
                      Post an official response (one-time)
                    </label>
                    <textarea
                      id={`reply-${rev._id}`}
                      rows={2}
                      maxLength={1000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write your reply to the tenant..."
                      className="input resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReplyingId(null)}
                        className="btn btn-secondary btn-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingReply}
                        onClick={() => handleSubmitReply(rev._id)}
                        className="btn btn-primary btn-sm"
                      >
                        {savingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Send reply'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}

          {pagination.hasMore && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadReviews((pagination.page || 1) + 1, true)}
                className="btn btn-secondary btn-sm min-h-[44px]"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading more…
                  </>
                ) : (
                  'Load more reviews'
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
