const mongoose = require('mongoose');
const Property = require('../models/Property');
const User = require('../models/User');
const Recommendation = require('../models/Recommendation');
const SavedProperty = require('../models/SavedProperty');
const { computeMedian } = require('../services/rentPredictionService');
const { recordAiMetric } = require('../utils/aiLogger');

function extractArea(location) {
  return String(location || '').split(',')[0].trim();
}

function normalizeArea(location) {
  return extractArea(location).toLowerCase();
}

function safeDoc(prop) {
  return prop && prop._doc ? prop._doc : prop;
}

function computeContentSimilarity(candidate, referenceProps) {
  if (!referenceProps.length) return { score: 0, matchedField: null };

  let best = 0;
  let matchedField = null;

  const candArea = normalizeArea(candidate.location);
  const candType = String(candidate.propertyType || '').toLowerCase();
  const candBeds = Number(candidate.bedrooms || 0);
  const candAmenities = new Set(
    (Array.isArray(candidate.amenities) ? candidate.amenities : []).map((a) => String(a).toLowerCase())
  );

  for (const ref of referenceProps) {
    let sim = 0;
    if (candType && candType === String(ref.propertyType || '').toLowerCase()) sim += 0.35;
    if (candArea && candArea === normalizeArea(ref.location)) sim += 0.35;
    if (candBeds > 0 && candBeds === Number(ref.bedrooms || 0)) sim += 0.2;

    if (candAmenities.size > 0 && Array.isArray(ref.amenities) && ref.amenities.length > 0) {
      let overlap = 0;
      for (const a of ref.amenities) {
        if (candAmenities.has(String(a).toLowerCase())) overlap += 1;
      }
      sim += Math.min(0.1, (overlap / Math.max(candAmenities.size, ref.amenities.length)) * 0.1);
    }

    if (sim > best) {
      best = sim;
      if (candArea && candArea === normalizeArea(ref.location)) matchedField = 'area';
      else if (candType && candType === String(ref.propertyType || '').toLowerCase()) matchedField = 'type';
      else matchedField = 'similarity';
    }
  }

  return { score: Math.min(1, best), matchedField };
}

exports.getRecommendations = async (req, res, next) => {
  const startedAt = Date.now();
  try {
    const user = await User.findById(req.user._id);
    const prefs = user?.preferences || {};

    // Fetch saved properties safely (only when DB is connected or explicitly mocked)
    let savedPropDocs = [];
    let savedIdSet = new Set();
    try {
      if (
        SavedProperty &&
        typeof SavedProperty.find === 'function' &&
        (mongoose.connection.readyState === 1 || SavedProperty.find._isMockFunction)
      ) {
        const savedRows = await SavedProperty.find({ tenant: req.user._id })
          .populate('property')
          .limit(30);
        if (Array.isArray(savedRows)) {
          savedPropDocs = savedRows
            .map((r) => (r && r.property ? safeDoc(r.property) : null))
            .filter(Boolean);
          savedIdSet = new Set(savedPropDocs.map((p) => String(p._id)));
        }
      }
    } catch {
      savedPropDocs = [];
    }

    // Exclude Rented, hidden, and the user's own listings; never expose email/phone
    const properties = await Property.find({
      status: { $ne: 'Rented' },
      isHidden: { $ne: true },
      owner: { $ne: req.user._id }
    }).populate('owner', 'name');

    const docs = (Array.isArray(properties) ? properties : []).map((p) => ({
      raw: p,
      doc: safeDoc(p)
    }));

    // Build real area median prices from the fetched DB listings
    const areaPrices = new Map();
    for (const { doc } of docs) {
      const areaKey = normalizeArea(doc.location);
      const price = Number(doc.price);
      if (!areaKey || !Number.isFinite(price) || price <= 0) continue;
      if (!areaPrices.has(areaKey)) areaPrices.set(areaKey, []);
      areaPrices.get(areaKey).push(price);
    }

    const maxViews = Math.max(1, ...docs.map(({ doc }) => Number(doc.viewsCount || 0)));
    const maxBookings = Math.max(1, ...docs.map(({ doc }) => Number(doc.bookingsCount || 0)));
    const nowMs = Date.now();

    const hasPrefs = Boolean(
      prefs.preferredLocation ||
        prefs.preferredType ||
        (prefs.maxBudget && prefs.maxBudget > 0) ||
        prefs.bedrooms
    );
    const isColdStart = !hasPrefs && savedPropDocs.length === 0;

    // Candidate pool excludes already-saved listings when showing recommendations
    const candidates = docs.filter(({ doc }) => !savedIdSet.has(String(doc._id)));
    const pool = candidates.length > 0 ? candidates : docs;

    const scoredProperties = pool.map(({ doc }) => {
      const matchReasons = [];
      const views = Number(doc.viewsCount || 0);
      const bookings = Number(doc.bookingsCount || 0);
      const popScore = 0.65 * (views / maxViews) + 0.35 * (bookings / maxBookings);

      const createdMs = doc.createdAt ? new Date(doc.createdAt).getTime() : 0;
      const ageDays = createdMs > 0 ? Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60 * 24)) : 90;
      const recencyScore = Math.max(0, 1 - ageDays / 90);

      let score = 0;

      if (isColdStart) {
        // Cold-start for new users: popular + newest listings
        score = 0.6 * popScore + 0.4 * recencyScore;
        if (views > 0) matchReasons.push(`Popular listing (${views} views)`);
        if (ageDays <= 14) matchReasons.push('Newly listed');
      } else {
        // Hybrid scoring:
        // 1. Preferred area (25%)
        if (
          prefs.preferredLocation &&
          String(doc.location || '').toLowerCase().includes(String(prefs.preferredLocation).toLowerCase())
        ) {
          score += 0.25;
          matchReasons.push(`In ${extractArea(doc.location)}`);
        }

        // 2. Content similarity to saved/viewed properties (25%) or preferred type/beds fallback
        if (savedPropDocs.length > 0) {
          const { score: simScore } = computeContentSimilarity(doc, savedPropDocs);
          score += simScore * 0.25;
          if (simScore >= 0.35) {
            matchReasons.push('Similar to your saved properties');
          }
        } else {
          if (prefs.preferredType && doc.propertyType === prefs.preferredType) {
            score += 0.15;
            matchReasons.push(`Matches your ${prefs.preferredType.toLowerCase()} preference`);
          }
          if (prefs.bedrooms && Number(doc.bedrooms) >= Number(prefs.bedrooms)) {
            score += 0.1;
            matchReasons.push(`Matches your ${prefs.bedrooms}-bed preference`);
          }
        }

        // 3. Budget fit (25%)
        if (prefs.maxBudget && prefs.maxBudget > 0) {
          const price = Number(doc.price || 0);
          if (price > 0 && price <= prefs.maxBudget) {
            score += 0.25;
            matchReasons.push('Within your budget');
          } else if (price > 0 && price <= prefs.maxBudget * 1.15) {
            score += 0.12;
            matchReasons.push('Close to your budget');
          }
        } else {
          score += 0.1;
        }

        // 4. Property type & bedrooms bonus when user also has saved properties
        if (savedPropDocs.length > 0) {
          if (prefs.preferredType && doc.propertyType === prefs.preferredType) {
            score += 0.08;
            matchReasons.push(`Matches your ${prefs.preferredType.toLowerCase()} preference`);
          }
          if (prefs.bedrooms && Number(doc.bedrooms) >= Number(prefs.bedrooms)) {
            score += 0.07;
            matchReasons.push(`Matches your ${prefs.bedrooms}-bed preference`);
          }
        }

        // 5. Popularity (15%)
        score += 0.15 * popScore;
      }

      // Real-data price vs area median reason
      const areaKey = normalizeArea(doc.location);
      const areaLabel = extractArea(doc.location);
      const peerPrices = areaPrices.get(areaKey) || [];
      if (peerPrices.length >= 2 && Number(doc.price) > 0) {
        const medianPrice = computeMedian(peerPrices);
        if (medianPrice && medianPrice > 0) {
          const pctDiff = Math.round(((medianPrice - Number(doc.price)) / medianPrice) * 100);
          if (pctDiff >= 5) {
            matchReasons.unshift(`${pctDiff}% below the ${areaLabel} median`);
          }
        }
      }

      if (matchReasons.length === 0) {
        matchReasons.push(areaLabel ? `Available in ${areaLabel}` : 'Available listing');
      }

      const matchPercentage = Math.min(Math.round(score * 100), 100);

      return {
        ...doc,
        recommendationScore: parseFloat(score.toFixed(2)),
        matchPercentage,
        reason: matchReasons[0],
        matchReasons
      };
    });

    scoredProperties.sort((a, b) => b.recommendationScore - a.recommendationScore);
    const topRecommendations = scoredProperties.slice(0, 6);

    for (const rec of topRecommendations) {
      await Recommendation.findOneAndUpdate(
        { tenant: req.user._id, property: rec._id },
        { score: rec.recommendationScore },
        { upsert: true, new: true }
      );
    }

    recordAiMetric({
      feature: 'recommendation',
      ok: true,
      durationMs: Date.now() - startedAt
    });

    res.status(200).json({
      success: true,
      count: topRecommendations.length,
      data: { recommendations: topRecommendations }
    });
  } catch (error) {
    recordAiMetric({
      feature: 'recommendation',
      ok: false,
      durationMs: Date.now() - startedAt,
      errorType: error.name || 'server_error'
    });
    next(error);
  }
};
