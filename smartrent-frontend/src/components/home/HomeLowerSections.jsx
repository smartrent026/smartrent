import React from 'react';
import { Link } from 'react-router-dom';
import {
  Mic,
  PlusSquare,
  UserPlus,
  Calendar,
  GitCompare,
  BadgeCheck,
  Bell
} from 'lucide-react';
import { StarRatingDisplay } from '../StarRating';
import { getStoredUser } from '../../utils/authStorage';
import { getStoredToken } from '../../utils/apiConfig';

const CAPABILITIES = [
  {
    icon: Calendar,
    title: 'Schedule an in-person or video visit',
    description: 'Pick an available date and time slot directly on any listing; the owner confirms or proposes another time.'
  },
  {
    icon: GitCompare,
    title: 'Compare up to three homes side by side',
    description: 'Line up monthly rent, amenities, verified status, and fair-rent estimates in one table.'
  },
  {
    icon: BadgeCheck,
    title: 'Filter for verified listings',
    description: 'Narrow results to rentals inspected and marked verified by the SmartRent team.'
  },
  {
    icon: Bell,
    title: 'Saved-search and price-drop alerts',
    description: 'Save your area, budget, and amenity filters to receive notifications when new matches arrive or rents drop.'
  }
];

const ASSISTANT_PROMPTS = [
  { label: '2 bed apartment in Gulberg under 60k', isUrdu: false },
  { label: 'House in DHA with parking and UPS', isUrdu: false },
  { label: 'جوہر ٹاؤن میں 50 ہزار سے کم فلیٹ', isUrdu: true }
];

export default function HomeLowerSections({ topReviews = [] }) {
  const token = getStoredToken();
  const user = getStoredUser();
  const canList = Boolean(token && (user?.role === 'owner' || user?.role === 'admin'));
  const isGuest = !token;

  const openChatbotWithPrompt = (prompt = '') => {
    window.dispatchEvent(
      new CustomEvent('smartrent:open-chatbot', {
        detail: prompt ? { prompt } : undefined
      })
    );
  };

  const hasReviews = Array.isArray(topReviews) && topReviews.length > 0;

  return (
    <div className="space-y-0">
      {/* Real Verified Renter Reviews (hidden completely when there are none) */}
      {hasReviews && (
        <section
          aria-labelledby="home-reviews-heading"
          className="border-t"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
        >
          <div className="w-full px-5 sm:px-6 lg:px-10 py-12 space-y-6">
            <div className="space-y-1">
              <h2
                id="home-reviews-heading"
                className="text-2xl sm:text-3xl font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
              >
                Recent reviews from approved renters
              </h2>
              <p className="text-sm" style={{ color: 'var(--ink-soft)' }}>
                Written only by renters who completed an approved booking on SmartRent.AI.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x" style={{ borderColor: 'var(--border)' }}>
              {topReviews.slice(0, 3).map((review, index) => (
                <article
                  key={review._id}
                  className={`space-y-3 ${index > 0 ? 'pt-5 md:pt-0 md:pl-6' : ''}`}
                  style={{ borderColor: 'var(--border-soft)' }}
                >
                  <StarRatingDisplay ratingAverage={review.rating} ratingCount={1} compact />
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--ink)' }}>
                    &ldquo;{review.comment}&rdquo;
                  </p>
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold" style={{ color: 'var(--ink-soft)' }}>
                      {review.reviewerFirstName || 'Verified renter'}
                    </p>
                    {review.property?._id && (
                      <Link
                        to={`/properties/${review.property._id}`}
                        className="block font-medium hover:underline truncate"
                        style={{ color: 'var(--brand)' }}
                      >
                        {review.property.title} — {review.property.location}
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* What You Can Do + Urdu/English Assistant */}
      <section
        aria-labelledby="home-capabilities-heading"
        className="border-t"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div className="w-full px-5 sm:px-6 lg:px-10 py-12 grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-7 space-y-6">
            <h2
              id="home-capabilities-heading"
              className="text-2xl sm:text-3xl font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
            >
              Tools built for renting in Lahore
            </h2>

            <div className="grid sm:grid-cols-2 gap-x-8 gap-y-6">
              {CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="space-y-1.5 border-t pt-4" style={{ borderColor: 'var(--border-soft)' }}>
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                      <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                        {item.title}
                      </h3>
                    </div>
                    <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="lg:col-span-5 p-6 rounded-xl border space-y-4"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)' }}
          >
            <h3 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
              Search by typing or speaking in Urdu or English
            </h3>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              Click any question below to open the assistant and query real active listings immediately.
            </p>

            <div className="flex flex-col gap-2">
              {ASSISTANT_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => openChatbotWithPrompt(item.label)}
                  dir={item.isUrdu ? 'rtl' : 'ltr'}
                  lang={item.isUrdu ? 'ur' : undefined}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-medium transition hover:border-[var(--brand)] cursor-pointer ${
                    item.isUrdu ? 'text-right font-urdu' : 'text-left'
                  }`}
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--ink)'
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => openChatbotWithPrompt('')}
              className="btn btn-primary btn-block"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>Open voice &amp; text assistant</span>
            </button>
          </div>
        </div>
      </section>

      {/* Solid Shalimar Pine Landlord Band */}
      <section
        aria-labelledby="home-landlord-heading"
        style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
      >
        <div className="w-full px-5 sm:px-6 lg:px-10 py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <h2
              id="home-landlord-heading"
              className="text-2xl sm:text-3xl font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-ink)' }}
            >
              List a house or flat in Lahore
            </h2>
            <p className="text-sm sm:text-base leading-relaxed opacity-90">
              Publish photos, set a monthly rent using local comparable estimates, confirm visit requests, and approve non-overlapping bookings from your owner dashboard.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            {canList ? (
              <Link
                to="/add-property"
                className="btn btn-lg"
                style={{ background: 'var(--brand-ink)', color: 'var(--brand)' }}
              >
                <PlusSquare className="w-4 h-4" aria-hidden="true" />
                <span>List a property</span>
              </Link>
            ) : isGuest ? (
              <>
                <Link
                  to="/register"
                  className="btn btn-lg"
                  style={{ background: 'var(--brand-ink)', color: 'var(--brand)' }}
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Create an owner account</span>
                </Link>
                <Link
                  to="/login"
                  className="btn btn-lg border"
                  style={{ borderColor: 'var(--brand-ink)', color: 'var(--brand-ink)' }}
                >
                  <span>Sign in</span>
                </Link>
              </>
            ) : (
              <Link
                to="/profile"
                className="btn btn-lg"
                style={{ background: 'var(--brand-ink)', color: 'var(--brand)' }}
              >
                <PlusSquare className="w-4 h-4" aria-hidden="true" />
                <span>Switch to owner in profile</span>
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
