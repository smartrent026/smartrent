import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  Bed,
  Bath,
  Sparkles,
  Flame,
  Building2,
  Trash2,
  Loader2,
  CheckCircle,
  GitCompare,
  Check
} from 'lucide-react';
import BookmarkButton from './BookmarkButton';
import PropertyAnalyticsBadge from './PropertyAnalyticsBadge';
import VerifiedBadge from './VerifiedBadge';
import { StarRatingDisplay } from './StarRating';
import { AMENITY_MAP } from '../utils/amenities';
import { useCompare } from '../context/CompareContext';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function PropertyCard({
  property,
  isSaved = false,
  onSaveToggle,
  onRemove,
  removing = false,
  onBook,
  onMouseEnter,
  onMouseLeave,
  showAnalytics = false,
  showDescription = false,
  showActions = false,
  singleBookButton = false,
  bookLabel = 'Book now',
  reason = '',
  matchReasons = []
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [mountNow] = useState(() => Date.now());
  const { isCompared, toggleCompare } = useCompare();

  if (!property) return null;

  const compared = isCompared(property._id);
  const amenitiesList = Array.isArray(property.amenities) ? property.amenities : [];
  const primaryReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim()
      : typeof property.reason === 'string'
        ? property.reason.trim()
        : '';
  const reasonChips =
    Array.isArray(matchReasons) && matchReasons.length > 0
      ? matchReasons
      : Array.isArray(property.matchReasons)
        ? property.matchReasons
        : [];

  const isRented = property.status === 'Rented';
  const views = Number(property.viewsCount) || 0;
  const isPopular =
    !isRented &&
    (views >= 10 ||
      property.demand?.level === 'Popular' ||
      property.demand?.level === 'High Demand');

  const createdMs = property.createdAt ? Date.parse(property.createdAt) : NaN;
  const isNew =
    !isRented && Number.isFinite(createdMs) && mountNow - createdMs <= SEVEN_DAYS_MS;

  const imageUrl = Array.isArray(property.images) ? property.images[0] : '';
  const showImage = Boolean(imageUrl) && !imgFailed;
  const altText = `${property.title || 'Rental property'} — ${property.propertyType || 'Property'} in ${property.location || 'Lahore'}`;

  return (
    <article
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="listing-card group flex flex-col justify-between h-full"
    >

      <div>
        {/* Consistent 16:10 Media Container */}
        <Link
          to={`/properties/${property._id}`}
          className="block relative w-full aspect-[16/10] overflow-hidden focus:outline-none"
          style={{ background: 'var(--surface-tint)' }}
          tabIndex={-1}
          aria-hidden="true"
        >
          {showImage ? (
            <img
              src={imageUrl}
              alt={altText}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center"
              style={{ color: 'var(--ink-soft)' }}
            >
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center border"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--brand)'
                }}
              >
                <Building2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-faint)' }}>
                {property.propertyType || 'Rental'}
              </span>
            </div>
          )}

          {/* Bottom-left Distance Pill */}
          {typeof property.distanceKm === 'number' && (
            <span
              className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm border"
              style={{
                background: 'var(--scrim-soft)',
                borderColor: 'var(--border)',
                color: 'var(--photo-ink)'
              }}
            >
              {property.distanceKm} km away
            </span>
          )}
        </Link>

        {/* Top-left Status & Signal Badges */}
        <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-4.5rem)]">
          {property.verified && <VerifiedBadge compact />}
          {isRented && (
            <span className="badge badge-danger shadow-sm pointer-events-none">
              Rented
            </span>
          )}
          {property.matchPercentage !== undefined && (
            <span className="badge badge-brand shadow-sm pointer-events-none">
              <Sparkles className="w-3 h-3" aria-hidden="true" /> {property.matchPercentage}% match
            </span>
          )}
          {isPopular && (
            <span className="badge badge-gold shadow-sm pointer-events-none" title={`${views} real views`}>
              <Flame className="w-3 h-3" aria-hidden="true" /> Popular
            </span>
          )}
          {isNew && (
            <span className="badge badge-accent shadow-sm pointer-events-none">
              New
            </span>
          )}
        </div>

        {/* Top-right Save / Remove Action */}
        {typeof onRemove === 'function' ? (
          <button
            type="button"
            disabled={removing}
            onClick={() => onRemove(property._id)}
            className="absolute top-2.5 right-2.5 z-10 w-11 h-11 rounded-full flex items-center justify-center transition backdrop-blur-md border cursor-pointer disabled:opacity-50"
            style={{
              background: 'var(--scrim-soft)',
              borderColor: 'var(--border)',
              color: 'var(--photo-ink)'
            }}
            title="Remove from saved"
            aria-label={`Remove ${property.title || 'property'} from saved`}
          >
            {removing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
          </button>
        ) : (
          onSaveToggle && (
            <BookmarkButton
              propertyId={property._id}
              isSaved={isSaved}
              onToggle={onSaveToggle}
              className="absolute top-2.5 right-2.5 z-10"
            />
          )
        )}

        {/* Card Body */}
        <div className="p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-xs font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              {property.propertyType || 'Property'}
            </span>
            {views > 0 && !showAnalytics && (
              <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                {views} {views === 1 ? 'view' : 'views'}
              </span>
            )}
          </div>

          <Link
            to={`/properties/${property._id}`}
            className="font-semibold text-base sm:text-[17px] leading-snug line-clamp-1 hover:underline"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}
          >
            {property.title}
          </Link>

          {/* Price Hierarchy */}
          <div className="flex items-baseline gap-1">
            <span
              className="text-lg font-extrabold tabular-nums"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--brand)' }}
            >
              PKR {Number(property.price || 0).toLocaleString()}
            </span>
            <span className="text-xs font-medium" style={{ color: 'var(--ink-faint)' }}>
              /mo
            </span>
          </div>

          {Number(property.ratingCount) > 0 && (
            <StarRatingDisplay
              ratingAverage={property.ratingAverage}
              ratingCount={property.ratingCount}
              compact
            />
          )}

          {showAnalytics && (
            <PropertyAnalyticsBadge
              demand={property.demand}
              locationAnalytics={property.locationAnalytics}
              viewsCount={property.viewsCount}
            />
          )}

          <p className="flex items-center text-xs gap-1" style={{ color: 'var(--ink-soft)' }}>
            <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-faint)' }} aria-hidden="true" />
            <span className="truncate">{property.location || 'Location unavailable'}</span>
          </p>

          {showDescription && property.description && (
            <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
              {property.description}
            </p>
          )}

          {(primaryReason || reasonChips.length > 0) && (
            <div className="space-y-1.5 pt-1">
              {primaryReason && (
                <p
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 leading-snug"
                  style={{
                    background: 'var(--surface-tint)',
                    borderColor: 'var(--border-soft)',
                    color: 'var(--brand-strong)'
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                  <span>{primaryReason}</span>
                </p>
              )}
              {reasonChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {reasonChips.map((chip, idx) => (
                    <span key={idx} className="badge badge-accent">
                      <CheckCircle className="w-2.5 h-2.5" aria-hidden="true" />
                      {chip}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {amenitiesList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {amenitiesList.slice(0, 3).map((amenity) => {
                const Icon = AMENITY_MAP[amenity]?.icon;
                return (
                  <span
                    key={amenity}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-soft)',
                      color: 'var(--ink-soft)'
                    }}
                  >
                    {Icon && <Icon className="w-2.5 h-2.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />}
                    <span>{amenity}</span>
                  </span>
                );
              })}
              {amenitiesList.length > 3 && (
                <span className="text-[10px] font-semibold" style={{ color: 'var(--ink-faint)' }}>
                  +{amenitiesList.length - 3} more
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-4 pb-4 space-y-3">
        <div
          className="flex items-center justify-between gap-2 text-xs pt-2.5 border-t"
          style={{ borderColor: 'var(--border-soft)', color: 'var(--ink-soft)' }}
        >
          <div className="flex items-center gap-3.5">
            <span className="inline-flex items-center gap-1">
              <Bed className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <span>{property.bedrooms || 1} {(property.bedrooms || 1) === 1 ? 'Bed' : 'Beds'}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Bath className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <span>{property.bathrooms || 1} {(property.bathrooms || 1) === 1 ? 'Bath' : 'Baths'}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleCompare(property);
            }}
            aria-pressed={compared}
            aria-label={compared ? `Remove ${property.title} from comparison` : `Add ${property.title} to comparison`}
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer"
            style={
              compared
                ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' }
                : { background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--ink)' }
            }
          >
            {compared ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <GitCompare className="w-3 h-3" aria-hidden="true" />
            )}
            <span>{compared ? 'Comparing' : 'Compare'}</span>
          </button>
        </div>

        {(showActions || singleBookButton) && (
          <div className="flex flex-wrap gap-2">
            {showActions && (
              <Link
                to={`/properties/${property._id}`}
                className="btn btn-secondary btn-sm flex-1 justify-center"
              >
                View details
              </Link>
            )}
            {typeof onBook === 'function' && (
              <button
                type="button"
                onClick={() => onBook(property._id, property.price)}
                disabled={isRented}
                className={`btn btn-primary btn-sm ${singleBookButton ? 'btn-block' : 'flex-1'}`}
              >
                {isRented ? 'Currently rented' : bookLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

