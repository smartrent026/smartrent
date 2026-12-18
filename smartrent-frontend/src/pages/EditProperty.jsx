import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Pencil, Upload, X, Sparkles, ArrowLeft, Loader2, AlertCircle } from 'lucide-react';
import { getStoredUser } from '../utils/authStorage';
import { API_BASE, getStoredToken } from '../utils/apiConfig';
import { AMENITY_OPTIONS } from '../utils/amenities';
import { showToast } from '../utils/toast';
import {
  normalizeRentPrediction,
  getConfidenceMeta,
  getVerdictMeta,
  formatComparablesText
} from '../utils/rentEstimate';
import LocationPickerMap from '../components/LocationPickerMap';

const ALLOWED_AMENITY_VALUES = new Set(AMENITY_OPTIONS.map((a) => a.value));

const EditProperty = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    price: '',
    securityDeposit: '',
    location: '',
    bedrooms: 1,
    bathrooms: 1,
    propertyType: 'Apartment',
    status: 'Available',
    amenities: []
  });

  const [existingImages, setExistingImages] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [newPreviews, setNewPreviews] = useState([]);
  const [coords, setCoords] = useState({ lat: null, lng: null });

  const [loadingProperty, setLoadingProperty] = useState(true);
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [rentEstimateInfo, setRentEstimateInfo] = useState(null);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [descLanguage, setDescLanguage] = useState('en');
  const [aiSizeHint, setAiSizeHint] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const clearFieldError = (field) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: '' } : prev));
  };

  const handleGenerateDescription = async () => {
    if (!formData.location.trim()) {
      setFieldErrors((prev) => ({
        ...prev,
        location: 'Enter a location first to generate a description.'
      }));
      showToast('Enter the property area/location first.', 'error');
      return;
    }
    setGeneratingDesc(true);
    try {
      const res = await fetch(`${API_BASE}/ai/listing-description`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          type: formData.propertyType,
          area: formData.location.trim(),
          beds: Number(formData.bedrooms) || 1,
          baths: Number(formData.bathrooms) || 1,
          size: aiSizeHint.trim(),
          amenities: formData.amenities,
          language: descLanguage
        })
      });
      const data = await res.json();
      if (res.ok && data.success && data.data?.description) {
        setFormData((prev) => ({ ...prev, description: data.data.description }));
        clearFieldError('description');
        showToast(
          data.data.source === 'fallback'
            ? 'Generated description from template (AI temporarily unavailable).'
            : 'AI description generated — review or edit freely.',
          'success'
        );
      } else {
        showToast(data.message || 'Could not generate description.', 'error');
      }
    } catch {
      showToast('Network error generating description.', 'error');
    } finally {
      setGeneratingDesc(false);
    }
  };

  const currentUser = getStoredUser();
  const token = getStoredToken();

  useEffect(() => {
    const fetchProperty = async () => {
      try {
        const res = await fetch(`${API_BASE}/properties/${id}`);
        const data = await res.json();
        if (data.success && data.data?.property) {
          const prop = data.data.property;

          // Check authorization
          const ownerId = prop.owner?._id || prop.owner;
          if (ownerId !== currentUser._id && currentUser.role !== 'admin') {
            setError('You are not authorized to edit this property listing.');
            setLoadingProperty(false);
            return;
          }

          setFormData({
            title: prop.title || '',
            description: prop.description || '',
            price: prop.price || '',
            securityDeposit:
              prop.securityDeposit !== undefined && prop.securityDeposit !== null
                ? String(prop.securityDeposit)
                : '',
            location: prop.location || '',
            bedrooms: prop.bedrooms || 1,
            bathrooms: prop.bathrooms || 1,
            propertyType: prop.propertyType || 'Apartment',
            status: prop.status || 'Available',
            amenities: Array.isArray(prop.amenities) ? prop.amenities : []
          });
          setExistingImages(prop.images || []);
          if (Array.isArray(prop.geo?.coordinates) && prop.geo.coordinates.length === 2) {
            setCoords({
              lng: Number(prop.geo.coordinates[0]),
              lat: Number(prop.geo.coordinates[1])
            });
          }
        } else {
          setError('Property not found');
        }
      } catch (err) {
        console.error(err);
        setError('Failed to fetch property details.');
      } finally {
        setLoadingProperty(false);
      }
    };

    fetchProperty();
  }, [id, currentUser._id, currentUser.role]);

  const handleSuggestRent = async () => {
    if (!formData.location.trim()) {
      setFieldErrors((prev) => ({ ...prev, location: 'Enter a location first to estimate fair rent.' }));
      return;
    }
    setSuggesting(true);
    setError('');
    setRentEstimateInfo(null);
    const currentAsk = Number(formData.price);
    const hasAskingPrice = Number.isFinite(currentAsk) && currentAsk > 0;
    try {
      const payload = {
        location: formData.location,
        bedrooms: Number(formData.bedrooms),
        bathrooms: Number(formData.bathrooms),
        propertyType: formData.propertyType,
        amenities: formData.amenities
      };
      if (hasAskingPrice) {
        payload.askingPrice = currentAsk;
      }
      const res = await fetch(`${API_BASE}/rent-prediction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.status === 429) {
        const msg =
          data?.message ||
          'Too many rent estimate requests. Please wait a minute and try again.';
        setRentEstimateInfo({ error: msg, isRateLimited: true });
        showToast(msg, 'error');
        return;
      }

      if (!res.ok || !data?.success || !data?.data) {
        const msg = data?.message || 'Could not calculate rent estimate for this location.';
        setRentEstimateInfo({ error: msg });
        showToast(msg, 'error');
        return;
      }

      const normalized = normalizeRentPrediction(data.data);
      setRentEstimateInfo({ ...normalized, hasAskingPrice });

      if (normalized.fallback || normalized.estimate === null) {
        showToast(normalized.message, 'info');
        return;
      }

      setFormData((prev) => ({ ...prev, price: normalized.estimate }));
      clearFieldError('price');
      showToast('Applied estimated rent — you can adjust it freely.', 'success');
    } catch {
      const msg = 'Network error while fetching AI rent estimate.';
      setRentEstimateInfo({ error: msg });
      showToast(msg, 'error');
    } finally {
      setSuggesting(false);
    }
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    const totalCount = existingImages.length + selectedFiles.length + files.length;
    if (totalCount > 5) {
      setFieldErrors((prev) => ({
        ...prev,
        images: `Maximum 5 images allowed. You already have ${existingImages.length + selectedFiles.length}.`
      }));
      return;
    }
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (files.some((f) => !allowedTypes.has(f.type))) {
      setFieldErrors((prev) => ({ ...prev, images: 'Only JPEG, PNG, and WebP images are allowed.' }));
      return;
    }
    if (files.some((f) => f.size > 5 * 1024 * 1024)) {
      setFieldErrors((prev) => ({ ...prev, images: 'Each image must be 5 MB or smaller.' }));
      return;
    }
    setError('');
    clearFieldError('images');
    setSelectedFiles(prev => [...prev, ...files]);
    setNewPreviews(prev => [...prev, ...files.map(f => URL.createObjectURL(f))]);
  };

  const removeExistingImage = (index) => {
    setExistingImages(prev => prev.filter((_, i) => i !== index));
  };

  const removeNewFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setNewPreviews(prev => prev.filter((_, i) => i !== index));
  };

  const validateEditForm = () => {
    const next = {};
    if (!formData.title.trim()) next.title = 'Property title is required.';
    if (!formData.description.trim()) next.description = 'Description is required.';
    if (!formData.location.trim()) next.location = 'Location / address is required.';
    const numPrice = Number(formData.price);
    if (!formData.price || isNaN(numPrice) || numPrice <= 0) {
      next.price = 'Monthly rent must be at least 1 PKR.';
    }
    if (
      formData.securityDeposit !== '' &&
      (isNaN(Number(formData.securityDeposit)) || Number(formData.securityDeposit) < 0)
    ) {
      next.securityDeposit = 'Security deposit must be 0 or more PKR.';
    }
    if (Number(formData.bedrooms) < 1) next.bedrooms = 'At least 1 bedroom required.';
    if (Number(formData.bathrooms) < 1) next.bathrooms = 'At least 1 bathroom required.';
    if (
      !Array.isArray(formData.amenities) ||
      formData.amenities.some((a) => !ALLOWED_AMENITY_VALUES.has(a))
    ) {
      next.amenities = 'One or more selected amenities are invalid.';
    }
    if (existingImages.length === 0 && selectedFiles.length === 0) {
      next.images = 'Property must have at least one image.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const toggleAmenity = (value) => {
    setFormData((prev) => {
      const current = Array.isArray(prev.amenities) ? prev.amenities : [];
      const exists = current.includes(value);
      return {
        ...prev,
        amenities: exists ? current.filter((a) => a !== value) : [...current, value]
      };
    });
    clearFieldError('amenities');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateEditForm()) return;

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const bodyData = new FormData();
      Object.keys(formData).forEach((key) => {
        if (key === 'amenities') return;
        bodyData.append(key, formData[key]);
      });
      bodyData.append('amenities', JSON.stringify(formData.amenities || []));
      if (coords.lat !== null && coords.lng !== null) {
        bodyData.append('lat', String(coords.lat));
        bodyData.append('lng', String(coords.lng));
      }

      // Send existing images that the user kept
      existingImages.forEach(img => {
        bodyData.append('existingImages', img);
      });

      // Send newly uploaded files
      selectedFiles.forEach(file => {
        bodyData.append('images', file);
      });

      const res = await fetch(`${API_BASE}/properties/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: bodyData
      });

      const data = await res.json();
      if (data.success) {
        setSuccess('Listing updated successfully!');
        setTimeout(() => {
          navigate(`/properties/${id}`);
        }, 1200);
      } else {
        setError(data.message || 'Failed to update property');
      }
    } catch (err) {
      console.error(err);
      setError('Server network error while saving updates.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingProperty) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3" style={{ color: 'var(--ink-soft)' }}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand)' }} />
        <p className="text-sm">Loading property details…</p>
      </div>
    );
  }

  return (
    <div className="w-full flex items-start justify-center pb-12">
      <div className="w-full max-w-2xl surface p-6 sm:p-8 space-y-6">

        <div className="flex items-center justify-between pb-5 border-b" style={{ borderColor: 'var(--border-soft)' }}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl" style={{ background: 'var(--brand-soft)' }}>
              <Pencil className="w-5 h-5" style={{ color: 'var(--brand)' }} />
            </div>
            <div>
              <h1 className="text-xl font-semibold" style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                Edit property listing
              </h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--ink-faint)' }}>
                Update details, pricing, availability status, or photos
              </p>
            </div>
          </div>

          <Link
            to={`/properties/${id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold hover:opacity-80 transition"
            style={{ color: 'var(--ink-soft)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Link>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl text-xs font-medium text-center" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            {error}
          </div>
        )}

        {success && (
          <div className="p-3.5 rounded-xl text-xs font-medium text-center" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="edit-title" className="field-label">Property title</label>
            <input
              id="edit-title"
              type="text"
              value={formData.title}
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? 'edit-title-error' : undefined}
              onChange={(e) => {
                setFormData({ ...formData, title: e.target.value });
                clearFieldError('title');
              }}
              className="input"
              style={fieldErrors.title ? { borderColor: 'var(--danger)' } : undefined}
              placeholder="e.g. Modern 2-bedroom luxury apartment"
            />
            {fieldErrors.title && (
              <p id="edit-title-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="edit-description" className="field-label mb-0">Description</label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  maxLength={50}
                  value={aiSizeHint}
                  onChange={(e) => setAiSizeHint(e.target.value)}
                  placeholder="Size (e.g. 10 Marla)"
                  aria-label="Property size for AI writer"
                  className="input text-xs py-1 px-2.5 h-[34px] w-32"
                />
                <select
                  value={descLanguage}
                  onChange={(e) => setDescLanguage(e.target.value)}
                  aria-label="Description language"
                  className="input text-xs py-1 px-2 h-[34px] w-24"
                >
                  <option value="en">English</option>
                  <option value="ur">اردو</option>
                </select>
                <button
                  type="button"
                  disabled={generatingDesc}
                  onClick={handleGenerateDescription}
                  className="btn btn-secondary btn-sm h-[34px] text-xs"
                >
                  {generatingDesc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Generate description</span>
                </button>
              </div>
            </div>
            <textarea
              id="edit-description"
              rows="4"
              value={formData.description}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={fieldErrors.description ? 'edit-desc-error' : undefined}
              onChange={(e) => {
                setFormData({ ...formData, description: e.target.value });
                clearFieldError('description');
              }}
              className="input"
              style={fieldErrors.description ? { borderColor: 'var(--danger)' } : undefined}
              placeholder="Provide key details about amenities, surroundings, terms..."
            />
            {fieldErrors.description && (
              <p id="edit-desc-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-location" className="field-label">Location / address</label>
              <input
                id="edit-location"
                type="text"
                value={formData.location}
                aria-invalid={Boolean(fieldErrors.location)}
                aria-describedby={fieldErrors.location ? 'edit-location-error' : undefined}
                onChange={(e) => {
                  setFormData({ ...formData, location: e.target.value });
                  clearFieldError('location');
                }}
                className="input"
                style={fieldErrors.location ? { borderColor: 'var(--danger)' } : undefined}
                placeholder="Gulberg III, Lahore"
              />
              {fieldErrors.location && (
                <p id="edit-location-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                  {fieldErrors.location}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center mb-1.5">
                <label htmlFor="edit-price" className="text-xs font-semibold" style={{ color: 'var(--ink-soft)' }}>
                  Monthly price (PKR)
                </label>
                <button
                  type="button"
                  onClick={handleSuggestRent}
                  disabled={suggesting}
                  className="text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                  style={{ color: 'var(--brand)' }}
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {suggesting ? 'Estimating…' : 'Suggest AI rent'}
                </button>
              </div>
              <input
                id="edit-price"
                type="number"
                min="1"
                step="1"
                value={formData.price}
                aria-invalid={Boolean(fieldErrors.price)}
                aria-describedby={fieldErrors.price ? 'edit-price-error' : undefined}
                onChange={(e) => {
                  setFormData({ ...formData, price: e.target.value });
                  clearFieldError('price');
                }}
                className="input"
                style={fieldErrors.price ? { borderColor: 'var(--danger)' } : undefined}
                placeholder="45000"
              />
              {fieldErrors.price && (
                <p id="edit-price-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                  {fieldErrors.price}
                </p>
              )}
              {suggesting && (
                <div
                  aria-busy="true"
                  className="p-2.5 rounded-lg border space-y-1.5 animate-pulse"
                  style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
                >
                  <div className="h-3 w-36 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                  <div className="h-2.5 w-48 rounded" style={{ background: 'var(--surface-tint-strong)' }} />
                </div>
              )}
              {!suggesting && rentEstimateInfo && (
                <div aria-live="polite" className="pt-1">
                  {rentEstimateInfo.error ? (
                    <div
                      role="alert"
                      className="p-2.5 rounded-lg text-xs flex items-start gap-2"
                      style={{
                        background: rentEstimateInfo.isRateLimited ? 'var(--gold-soft)' : 'var(--danger-soft)',
                        color: rentEstimateInfo.isRateLimited ? 'var(--gold)' : 'var(--danger)'
                      }}
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{rentEstimateInfo.error}</span>
                    </div>
                  ) : rentEstimateInfo.fallback || rentEstimateInfo.estimate === null ? (
                    <div
                      className="p-2.5 rounded-lg border text-xs space-y-1"
                      style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                          Estimate unavailable
                        </span>
                        <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-faint)' }}>
                          {formatComparablesText(rentEstimateInfo.comparables)}
                        </span>
                      </div>
                      <p>{rentEstimateInfo.message}</p>
                    </div>
                  ) : (() => {
                    const verdictMeta = getVerdictMeta(rentEstimateInfo.verdict, {
                      hasAskingPrice: rentEstimateInfo.hasAskingPrice
                    });
                    const confMeta = getConfidenceMeta(rentEstimateInfo.confidence);
                    return (
                      <div
                        className="p-3 rounded-lg border text-xs space-y-1.5"
                        style={{ background: 'var(--surface-tint)', borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold tabular-nums" style={{ color: 'var(--brand-strong)' }}>
                            Estimated rent: PKR {rentEstimateInfo.estimate.toLocaleString()}/mo
                          </span>
                          <span className={`badge ${verdictMeta.badgeClass}`}>
                            {verdictMeta.label}
                          </span>
                        </div>
                        {rentEstimateInfo.low !== null && rentEstimateInfo.high !== null && (
                          <p className="tabular-nums" style={{ color: 'var(--ink)' }}>
                            Typical range: PKR {rentEstimateInfo.low.toLocaleString()} – PKR{' '}
                            {rentEstimateInfo.high.toLocaleString()}/mo
                          </p>
                        )}
                        <p style={{ color: 'var(--ink-soft)' }}>{verdictMeta.explanation}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>
                            {formatComparablesText(rentEstimateInfo.comparables)}
                          </span>
                          <span className={`badge ${confMeta.badgeClass}`}>
                            {confMeta.label}
                            {confMeta.percent !== null ? ` (${confMeta.percent}%)` : ''}
                          </span>
                        </div>
                        <p className="text-[10px]" style={{ color: 'var(--ink-faint)' }}>
                          Advisory estimate only — not a guaranteed rent.
                        </p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-deposit" className="field-label">Security deposit (PKR, optional)</label>
            <input
              id="edit-deposit"
              type="number"
              min="0"
              step="1"
              value={formData.securityDeposit}
              aria-invalid={Boolean(fieldErrors.securityDeposit)}
              aria-describedby={fieldErrors.securityDeposit ? 'edit-deposit-error' : undefined}
              onChange={(e) => {
                setFormData({ ...formData, securityDeposit: e.target.value });
                clearFieldError('securityDeposit');
              }}
              className="input"
              style={fieldErrors.securityDeposit ? { borderColor: 'var(--danger)' } : undefined}
              placeholder="Leave blank if negotiable / ask owner"
            />
            {fieldErrors.securityDeposit && (
              <p id="edit-deposit-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {fieldErrors.securityDeposit}
              </p>
            )}
          </div>

          <div>
            <label className="field-label">Pin exact location on map</label>
            <LocationPickerMap
              lat={coords.lat}
              lng={coords.lng}
              onChange={({ lat, lng, address }) => {
                setCoords({ lat, lng });
                if (address && !formData.location.trim()) {
                  setFormData(prev => ({ ...prev, location: address }));
                  clearFieldError('location');
                }
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-bedrooms" className="field-label">Bedrooms</label>
              <input
                id="edit-bedrooms"
                type="number"
                min="1"
                value={formData.bedrooms}
                aria-invalid={Boolean(fieldErrors.bedrooms)}
                aria-describedby={fieldErrors.bedrooms ? 'edit-bed-error' : undefined}
                onChange={(e) => {
                  setFormData({ ...formData, bedrooms: Number(e.target.value) });
                  clearFieldError('bedrooms');
                }}
                className="input"
                style={fieldErrors.bedrooms ? { borderColor: 'var(--danger)' } : undefined}
              />
              {fieldErrors.bedrooms && (
                <p id="edit-bed-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                  {fieldErrors.bedrooms}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-bathrooms" className="field-label">Bathrooms</label>
              <input
                id="edit-bathrooms"
                type="number"
                min="1"
                value={formData.bathrooms}
                aria-invalid={Boolean(fieldErrors.bathrooms)}
                aria-describedby={fieldErrors.bathrooms ? 'edit-bath-error' : undefined}
                onChange={(e) => {
                  setFormData({ ...formData, bathrooms: Number(e.target.value) });
                  clearFieldError('bathrooms');
                }}
                className="input"
                style={fieldErrors.bathrooms ? { borderColor: 'var(--danger)' } : undefined}
              />
              {fieldErrors.bathrooms && (
                <p id="edit-bath-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                  {fieldErrors.bathrooms}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-type" className="field-label">Property type</label>
              <select
                id="edit-type"
                value={formData.propertyType}
                onChange={(e) => setFormData({ ...formData, propertyType: e.target.value })}
                className="input"
              >
                <option value="Apartment">Apartment</option>
                <option value="House">House</option>
                <option value="Upper Portion">Upper Portion</option>
                <option value="Lower Portion">Lower Portion</option>
                <option value="Villa">Villa</option>
                <option value="Studio">Studio</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-status" className="field-label">Listing status</label>
            <select
              id="edit-status"
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              className="input"
            >
              <option value="Available">Available for rent</option>
              <option value="Rented">Rented (inactive)</option>
            </select>
          </div>

          <fieldset className="space-y-2" aria-describedby={fieldErrors.amenities ? 'edit-amenities-error' : undefined}>
            <div className="flex items-center justify-between gap-2">
              <legend className="field-label mb-0">Amenities & features (optional)</legend>
              <span className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                {formData.amenities.length} selected
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {AMENITY_OPTIONS.map((item) => {
                const Icon = item.icon;
                const checked = formData.amenities.includes(item.value);
                return (
                  <label
                    key={item.value}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-medium cursor-pointer transition min-h-[44px] select-none focus-within:ring-2 focus-within:ring-[var(--brand)]"
                    style={{
                      background: checked ? 'var(--brand-soft)' : 'var(--surface-2)',
                      borderColor: checked ? 'var(--brand)' : 'var(--border)',
                      color: checked ? 'var(--brand)' : 'var(--ink-soft)'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAmenity(item.value)}
                      className="sr-only"
                    />
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.amenities && (
              <p id="edit-amenities-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {fieldErrors.amenities}
              </p>
            )}
          </fieldset>

          {/* Photo Management Section */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label htmlFor="edit-images" className="field-label mb-0">Photos (max 5)</label>
              <span className="text-[11px]" style={{ color: 'var(--ink-faint)' }}>
                {existingImages.length + selectedFiles.length} of 5 photos
              </span>
            </div>

            {/* Existing Images */}
            {existingImages.length > 0 && (
              <div className="mb-3">
                <p className="text-[11px] font-semibold mb-2" style={{ color: 'var(--ink-faint)' }}>
                  Current photos:
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                  {existingImages.map((imgUrl, idx) => (
                    <div
                      key={`existing-${idx}`}
                      className="relative h-20 rounded-lg overflow-hidden border group"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <img src={imgUrl} alt={`Listing photo ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removeExistingImage(idx)}
                        className="absolute top-1 right-1 w-8 h-8 flex items-center justify-center rounded-full transition"
                        style={{ background: 'var(--danger)', color: 'var(--brand-ink)' }}
                        title="Remove photo"
                        aria-label={`Remove listing photo ${idx + 1}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* New Upload Previews */}
            {newPreviews.length > 0 && (
              <div className="mb-3">
                <p className="text-[11px] font-semibold mb-2" style={{ color: 'var(--brand)' }}>
                  New photos to add:
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                  {newPreviews.map((preview, idx) => (
                    <div
                      key={`new-${idx}`}
                      className="relative h-20 rounded-lg overflow-hidden border-2 border-dashed"
                      style={{ borderColor: 'var(--brand)' }}
                    >
                      <img src={preview} alt={`New upload preview ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removeNewFile(idx)}
                        className="absolute top-1 right-1 w-8 h-8 flex items-center justify-center rounded-full transition"
                        style={{ background: 'var(--danger)', color: 'var(--brand-ink)' }}
                        title="Remove photo"
                        aria-label={`Remove new photo ${idx + 1}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upload Area */}
            {existingImages.length + selectedFiles.length < 5 && (
              <div
                className="relative border-2 border-dashed rounded-xl p-5 text-center cursor-pointer hover:opacity-80 transition"
                style={{ borderColor: fieldErrors.images ? 'var(--danger)' : 'var(--border)' }}
              >
                <Upload className="w-6 h-6 mx-auto mb-1.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                <p className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                  Click to add photos
                </p>
                <p className="text-[10px] mt-0.5" style={{ color: 'var(--ink-faint)' }}>
                  JPEG, PNG, WEBP up to 5 MB
                </p>
                <input
                  id="edit-images"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  aria-invalid={Boolean(fieldErrors.images)}
                  aria-describedby={fieldErrors.images ? 'edit-images-error' : undefined}
                />
              </div>
            )}
            {fieldErrors.images && (
              <p id="edit-images-error" role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {fieldErrors.images}
              </p>
            )}
          </div>

          <div className="flex gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-soft)' }}>
            <Link
              to={`/properties/${id}`}
              className="btn btn-secondary flex-1 justify-center"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary flex-1 justify-center"
            >
              {saving ? 'Saving changes…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditProperty;
