const mongoose = require('mongoose');
const RentPrediction = require('../models/RentPrediction');
const Property = require('../models/Property');
const { predictFromListings } = require('../services/rentPredictionService');
const { recordAiMetric } = require('../utils/aiLogger');

const ALLOWED_TYPES = ['Apartment', 'Villa', 'House', 'Studio', 'Upper Portion', 'Lower Portion'];

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeText(raw, maxLen = 120) {
  if (raw === undefined || raw === null) return '';
  return String(raw).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Explainable Rent Prediction backed by real MongoDB listings.
 * Method: tiered median rent (area + type + bedrooms) with IQR outlier removal
 * and optional OLS regression adjustment for size.
 */
exports.predictRent = async (req, res, next) => {
  const startedAt = Date.now();
  try {
    // Allowlist inputs only
    const {
      location,
      bedrooms,
      bathrooms,
      propertyType,
      sqft,
      amenities,
      furnished,
      askingPrice
    } = req.body || {};

    const cleanLocation = sanitizeText(location, 120);
    if (!cleanLocation || bedrooms === undefined || bedrooms === null || bedrooms === '') {
      recordAiMetric({
        feature: 'rentPrediction',
        ok: false,
        durationMs: Date.now() - startedAt,
        errorType: 'validation_error'
      });
      res.status(400);
      throw new Error('Location and bedrooms are required');
    }

    const beds = Number(bedrooms);
    if (!Number.isInteger(beds) || beds < 1 || beds > 20) {
      recordAiMetric({
        feature: 'rentPrediction',
        ok: false,
        durationMs: Date.now() - startedAt,
        errorType: 'validation_error'
      });
      res.status(400);
      throw new Error('Bedrooms must be an integer between 1 and 20');
    }

    let cleanType = 'Apartment';
    if (propertyType !== undefined && propertyType !== null && propertyType !== '') {
      const candidateType = sanitizeText(propertyType, 40);
      if (!ALLOWED_TYPES.includes(candidateType)) {
        recordAiMetric({
          feature: 'rentPrediction',
          ok: false,
          durationMs: Date.now() - startedAt,
          errorType: 'validation_error'
        });
        res.status(400);
        throw new Error('Invalid property type');
      }
      cleanType = candidateType;
    }

    const baths = bathrooms !== undefined && bathrooms !== null && bathrooms !== ''
      ? Math.max(1, Math.min(20, Math.round(Number(bathrooms) || beds)))
      : null;
    const areaSqft = sqft !== undefined && sqft !== null && sqft !== ''
      ? Math.max(100, Math.min(50000, Number(sqft) || 0))
      : null;
    const cleanAskingPrice = askingPrice !== undefined && askingPrice !== null && askingPrice !== ''
      ? Number(askingPrice)
      : null;
    const cleanAmenities = Array.isArray(amenities)
      ? amenities.map((a) => sanitizeText(a, 40)).filter(Boolean).slice(0, 15)
      : [];

    const input = {
      location: cleanLocation,
      bedrooms: beds,
      bathrooms: baths,
      propertyType: cleanType,
      sqft: areaSqft,
      amenities: cleanAmenities,
      furnished: furnished === true,
      askingPrice: cleanAskingPrice
    };

    const areaToken = cleanLocation.split(',')[0].trim();
    let listings = [];

    if (mongoose.connection.readyState === 1) {
      const baseFilter = { status: { $ne: 'Rented' }, isHidden: { $ne: true } };
      const projection = 'price location propertyType bedrooms bathrooms amenities status isHidden';

      if (areaToken) {
        listings = await Property.find({
          ...baseFilter,
          bedrooms: beds,
          location: { $regex: escapeRegex(areaToken), $options: 'i' }
        })
          .select(projection)
          .limit(100)
          .lean();
      }

      if (listings.length < 10) {
        const broader = await Property.find({ ...baseFilter, bedrooms: beds })
          .select(projection)
          .limit(150)
          .lean();
        const seen = new Set(listings.map((l) => String(l._id)));
        for (const item of broader) {
          if (!seen.has(String(item._id))) {
            listings.push(item);
            seen.add(String(item._id));
          }
        }
      }
    }

    const result = predictFromListings(input, listings);

    let predictionId = null;
    if (req.user?._id && result.estimate !== null) {
      const prediction = await RentPrediction.create({
        location: cleanLocation,
        bedrooms: beds,
        propertyType: cleanType,
        predictedRent: result.estimate,
        confidenceScore: result.confidence
      });
      predictionId = prediction._id;
    }

    recordAiMetric({
      feature: 'rentPrediction',
      ok: true,
      durationMs: Date.now() - startedAt
    });

    res.status(200).json({
      success: true,
      data: {
        location: cleanLocation,
        bedrooms: beds,
        propertyType: cleanType,
        // Backward-compatible fields
        predictedRent: result.estimate,
        confidenceScore: result.confidence,
        // Explainable prediction fields
        estimate: result.estimate,
        low: result.low,
        high: result.high,
        confidence: result.confidence,
        comparables: result.comparables,
        verdict: result.verdict,
        fallback: result.fallback,
        message: result.message,
        ...(predictionId ? { predictionId } : {})
      }
    });
  } catch (error) {
    recordAiMetric({
      feature: 'rentPrediction',
      ok: false,
      durationMs: Date.now() - startedAt,
      errorType: error.name || 'server_error'
    });
    next(error);
  }
};
