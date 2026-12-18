import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Expand, X, Building2 } from 'lucide-react';
import BookmarkButton from './BookmarkButton';

export default function PropertyGallery({
  images = [],
  title = 'Property',
  propertyType = 'Rental',
  price,
  propertyId,
  isSaved,
  onSaveToggle
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [failedUrls, setFailedUrls] = useState(() => new Set());
  const touchStartXRef = useRef(null);
  const touchDeltaXRef = useRef(0);

  const galleryImages = useMemo(
    () => (Array.isArray(images) ? images.filter(Boolean) : []),
    [images]
  );

  const safeIndex = galleryImages.length > 0 ? Math.min(activeIndex, galleryImages.length - 1) : 0;
  const currentUrl = galleryImages[safeIndex] || '';
  const currentBroken = !currentUrl || failedUrls.has(currentUrl);
  const hasMultiple = galleryImages.length > 1;

  const markFailed = (url) => {
    if (!url) return;
    setFailedUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const goPrev = () => {
    if (!galleryImages.length) return;
    setActiveIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
  };

  const goNext = () => {
    if (!galleryImages.length) return;
    setActiveIndex((prev) => (prev + 1) % galleryImages.length);
  };

  // Keyboard navigation & body scroll lock when lightbox is open
  useEffect(() => {
    if (!lightboxOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight' && galleryImages.length > 1) {
        setActiveIndex((prev) => (prev + 1) % galleryImages.length);
      } else if (e.key === 'ArrowLeft' && galleryImages.length > 1) {
        setActiveIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lightboxOpen, galleryImages.length]);

  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length === 1) {
      touchStartXRef.current = e.touches[0].clientX;
      touchDeltaXRef.current = 0;
    }
  };

  const handleTouchMove = (e) => {
    if (touchStartXRef.current !== null && e.touches && e.touches.length === 1) {
      touchDeltaXRef.current = e.touches[0].clientX - touchStartXRef.current;
    }
  };

  const handleTouchEnd = () => {
    const delta = touchDeltaXRef.current;
    touchStartXRef.current = null;
    touchDeltaXRef.current = 0;
    if (!hasMultiple || Math.abs(delta) < 40) return;
    if (delta < 0) goNext();
    else goPrev();
  };

  return (
    <div>
      {/* Main Hero Photo Stage */}
      <div
        className="relative w-full aspect-[16/10] sm:h-[420px] sm:aspect-auto overflow-hidden select-none"
        style={{ background: 'var(--surface-tint)' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {!currentBroken ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="w-full h-full block cursor-zoom-in focus:outline-none"
            aria-label={`Open fullscreen gallery at photo ${safeIndex + 1} of ${galleryImages.length}`}
          >
            <img
              src={currentUrl}
              alt={`${title} — ${propertyType} photo ${safeIndex + 1} of ${galleryImages.length}`}
              onError={() => markFailed(currentUrl)}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.01]"
            />
          </button>
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-2 px-6 text-center"
            style={{ color: 'var(--ink-soft)' }}
          >
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center border"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--brand)' }}
            >
              <Building2 className="w-7 h-7" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              {propertyType} photo unavailable
            </p>
            <p className="text-xs" style={{ color: 'var(--ink-faint)' }}>
              {galleryImages.length > 0 ? 'This photo failed to load. Use arrows or thumbnails to view others.' : 'No photos uploaded for this listing yet.'}
            </p>
          </div>
        )}

        {/* Top-left Bookmark */}
        <BookmarkButton
          propertyId={propertyId}
          isSaved={isSaved}
          onToggle={onSaveToggle}
          className="absolute top-3.5 left-3.5 z-10"
        />

        {/* Top-right Price Tag */}
        <div
          className="absolute top-3.5 right-3.5 z-10 backdrop-blur px-3.5 py-2 rounded-xl border shadow-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--brand)' }}
        >
          <span className="font-bold text-base sm:text-lg" style={{ fontFamily: 'var(--font-display)' }}>
            PKR {price?.toLocaleString()}
          </span>
          <span className="text-xs font-medium ml-0.5" style={{ color: 'var(--ink-soft)' }}>
            /mo
          </span>
        </div>

        {/* Prev / Next Arrows */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full flex items-center justify-center border transition hover:scale-105"
              style={{ background: 'var(--scrim-soft)', borderColor: 'var(--border)', color: 'var(--brand-ink)' }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full flex items-center justify-center border transition hover:scale-105"
              style={{ background: 'var(--scrim-soft)', borderColor: 'var(--border)', color: 'var(--brand-ink)' }}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Bottom-right Counter & Lightbox Trigger */}
        {galleryImages.length > 0 && (
          <div className="absolute bottom-3.5 right-3.5 z-10 flex items-center gap-2">
            <span
              className="px-3 py-1.5 rounded-full text-xs font-semibold tabular-nums border"
              style={{ background: 'var(--scrim-soft)', borderColor: 'var(--border)', color: 'var(--brand-ink)' }}
            >
              {safeIndex + 1} / {galleryImages.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="View photos in fullscreen"
              className="w-11 h-11 rounded-full flex items-center justify-center border transition hover:scale-105"
              style={{ background: 'var(--scrim-soft)', borderColor: 'var(--border)', color: 'var(--brand-ink)' }}
            >
              <Expand className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Thumbnail Strip */}
      {hasMultiple && (
        <div
          className="flex items-center gap-2.5 overflow-x-auto p-3 border-t"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-soft)' }}
          role="region"
          aria-label="Property photo thumbnails"
        >
          {galleryImages.map((imgUrl, idx) => {
            const isSelected = idx === safeIndex;
            const thumbBroken = failedUrls.has(imgUrl);
            return (
              <button
                key={`${imgUrl}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Select photo ${idx + 1} of ${galleryImages.length}`}
                aria-current={isSelected ? 'true' : undefined}
                className="relative h-16 w-24 shrink-0 rounded-lg overflow-hidden border-2 transition cursor-pointer"
                style={{
                  borderColor: isSelected ? 'var(--brand)' : 'var(--border-soft)',
                  background: 'var(--surface-tint)',
                  opacity: isSelected ? 1 : 0.72
                }}
              >
                {!thumbBroken ? (
                  <img
                    src={imgUrl}
                    alt={`${title} thumbnail ${idx + 1}`}
                    onError={() => markFailed(imgUrl)}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--ink-faint)' }}>
                    <Building2 className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && galleryImages.length > 0 && (
        <div
          className="fixed inset-0 z-[100] flex flex-col justify-between p-4 sm:p-6"
          style={{ background: 'var(--scrim-strong)' }}
          role="dialog"
          aria-modal="true"
          aria-label={`${title} fullscreen photo gallery`}
          onClick={() => setLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p
                className="text-sm sm:text-base font-semibold truncate"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-ink)' }}
              >
                {title}
              </p>
              <p className="text-xs font-medium tabular-nums" style={{ color: 'var(--brand-soft)' }}>
                Photo {safeIndex + 1} of {galleryImages.length}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close fullscreen gallery"
              className="w-11 h-11 rounded-full flex items-center justify-center border shrink-0 transition hover:opacity-90"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink)' }}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Center Image Stage with Swipe & Arrows */}
          <div
            className="flex-1 flex items-center justify-center relative my-4 min-h-0"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {hasMultiple && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous photo"
                className="absolute left-1 sm:left-4 z-10 w-11 h-11 rounded-full flex items-center justify-center border transition hover:scale-105"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink)' }}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {!currentBroken ? (
              <img
                src={currentUrl}
                alt={`${title} — fullscreen photo ${safeIndex + 1} of ${galleryImages.length}`}
                onError={() => markFailed(currentUrl)}
                className="max-h-[72vh] max-w-full object-contain rounded-xl shadow-2xl"
              />
            ) : (
              <div
                className="surface p-10 text-center space-y-2 max-w-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <Building2 className="w-10 h-10 mx-auto" style={{ color: 'var(--brand)' }} />
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  Image failed to load
                </p>
              </div>
            )}

            {hasMultiple && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next photo"
                className="absolute right-1 sm:right-4 z-10 w-11 h-11 rounded-full flex items-center justify-center border transition hover:scale-105"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--ink)' }}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnails Strip */}
          {hasMultiple && (
            <div
              className="flex items-center justify-center gap-2 overflow-x-auto py-1"
              onClick={(e) => e.stopPropagation()}
            >
              {galleryImages.map((imgUrl, idx) => {
                const isSelected = idx === safeIndex;
                const thumbBroken = failedUrls.has(imgUrl);
                return (
                  <button
                    key={`lb-${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Jump to photo ${idx + 1}`}
                    aria-current={isSelected ? 'true' : undefined}
                    className="h-14 w-20 shrink-0 rounded-lg overflow-hidden border-2 transition cursor-pointer"
                    style={{
                      borderColor: isSelected ? 'var(--brand)' : 'var(--border)',
                      opacity: isSelected ? 1 : 0.6,
                      background: 'var(--surface)'
                    }}
                  >
                    {!thumbBroken ? (
                      <img
                        src={imgUrl}
                        alt=""
                        onError={() => markFailed(imgUrl)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--ink-faint)' }}>
                        <Building2 className="w-4 h-4" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

