const mongoose = require('mongoose');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const Review = require('../models/Review');
const { calculateDemand, calculateLocationScore } = require('../utils/analyticsHelper');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { notifyPriceDrops } = require('../services/alertService');

const AMENITY_ENUM =
  Array.isArray(Property.AMENITY_ENUM) && Property.AMENITY_ENUM.length > 0
    ? Property.AMENITY_ENUM
    : [
      'Parking',
      'Furnished',
      'UPS/Generator',
      'Gas',
      'AC',
      'Security',
      'Lift',
      'Balcony',
      'Garden'
    ];
const AMENITY_SET = new Set(AMENITY_ENUM);

const ALLOWED_PROPERTY_FIELDS = [
  'title',
  'description',
  'price',
  'location',
  'bedrooms',
  'bathrooms',
  'propertyType',
  'status'
];

function parseAmenities(raw) {
  if (raw === undefined || raw === null || raw === '') return [];

  let items = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        items = JSON.parse(trimmed);
      } catch {
        const err = new Error('Invalid amenities format');
        err.statusCode = 400;
        throw err;
      }
    } else {
      items = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  if (!Array.isArray(items)) {
    const err = new Error('Amenities must be an array of valid amenity names');
    err.statusCode = 400;
    throw err;
  }

  const deduped = [];
  for (const entry of items) {
    const val = String(entry).trim();
    if (!val) continue;
    if (!AMENITY_SET.has(val)) {
      const err = new Error(`Invalid amenity: ${val}`);
      err.statusCode = 400;
      throw err;
    }
    if (!deduped.includes(val)) deduped.push(val);
  }
  return deduped;
}

function pickAllowedPropertyFields(body = {}) {
  const picked = {};
  for (const field of ALLOWED_PROPERTY_FIELDS) {
    if (body[field] !== undefined) {
      picked[field] = body[field];
    }
  }
  return picked;
}

const EARTH_RADIUS_KM = 6378.1;
const VIEW_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes per viewer per property
const recentPropertyViews = new Map();

const HOME_PROPERTY_TYPES = ['House', 'Apartment', 'Upper Portion', 'Lower Portion', 'Villa', 'Studio'];
const HOME_AREAS = ['DHA', 'Gulberg', 'Bahria Town', 'Johar Town', 'Askari 10', 'Askari 11'];
const HOME_STATS_CACHE_TTL_MS = 60 * 1000;
let homeStatsCache = { data: null, expiresAt: 0 };

exports.clearHomeStatsCache = () => {
  homeStatsCache = { data: null, expiresAt: 0 };
};

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSortSpec(sortParam) {
  if (sortParam === 'popular') return { viewsCount: -1, createdAt: -1 };
  if (sortParam === 'price_asc') return { price: 1, createdAt: -1 };
  return { createdAt: -1 };
}

function shouldCountPropertyView(propertyId, req) {
  const now = Date.now();
  const forwarded = req.headers?.['x-forwarded-for'];
  const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) || req.ip || 'anonymous';
  const viewerKey = req.user?._id ? `u:${req.user._id}` : `ip:${ip}`;
  const key = `${propertyId}:${viewerKey}`;

  const lastSeen = recentPropertyViews.get(key);
  if (lastSeen && now - lastSeen < VIEW_COOLDOWN_MS) {
    return false;
  }

  recentPropertyViews.set(key, now);
  if (recentPropertyViews.size > 5000) {
    for (const [k, ts] of recentPropertyViews.entries()) {
      if (now - ts >= VIEW_COOLDOWN_MS) recentPropertyViews.delete(k);
    }
  }
  return true;
}

function parseGeoFromBody(body) {
  let lat = body.lat ?? body.latitude;
  let lng = body.lng ?? body.longitude;

  if ((lat === undefined || lng === undefined) && body.geo) {
    try {
      const parsed = typeof body.geo === 'string' ? JSON.parse(body.geo) : body.geo;
      if (parsed && Array.isArray(parsed.coordinates) && parsed.coordinates.length === 2) {
        lng = parsed.coordinates[0];
        lat = parsed.coordinates[1];
      }
    } catch {
      // Ignore malformed geo JSON
    }
  }

  delete body.lat;
  delete body.lng;
  delete body.latitude;
  delete body.longitude;
  delete body.geo;

  if (lat === undefined || lng === undefined || lat === '' || lng === '') {
    return null;
  }

  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return null;
  }

  return { type: 'Point', coordinates: [lngNum, latNum] };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 0. Public Home Page Statistics (active listings only, 60s in-memory cache)
exports.getHomeStats = async (req, res, next) => {
  try {
    if (homeStatsCache.data && Date.now() < homeStatsCache.expiresAt) {
      return res.status(200).json({
        success: true,
        data: homeStatsCache.data
      });
    }

    const facetStage = {
      totals: [
        {
          $group: {
            _id: null,
            active: { $sum: 1 },
            avgRent: { $avg: '$price' },
            minRent: { $min: '$price' },
            maxRent: { $max: '$price' }
          }
        }
      ],
      byType: [
        {
          $group: {
            _id: '$propertyType',
            count: { $sum: 1 },
            avgRent: { $avg: '$price' }
          }
        }
      ],
      budget: [
        {
          $group: {
            _id: null,
            under30000: { $sum: { $cond: [{ $lte: ['$price', 30000] }, 1, 0] } },
            under50000: { $sum: { $cond: [{ $lte: ['$price', 50000] }, 1, 0] } },
            under80000: { $sum: { $cond: [{ $lte: ['$price', 80000] }, 1, 0] } },
            under120000: { $sum: { $cond: [{ $lte: ['$price', 120000] }, 1, 0] } }
          }
        }
      ],
      verified: [
        { $match: { verified: true } },
        { $count: 'count' }
      ],
      featured: [
        {
          $addFields: {
            _hasImg: {
              $cond: [{ $gt: [{ $size: { $ifNull: ['$images', []] } }, 0] }, 1, 0]
            }
          }
        },
        { $sort: { _hasImg: -1, verified: -1, ratingAverage: -1, viewsCount: -1, createdAt: -1 } },
        { $limit: 1 },
        {
          $project: {
            _id: 1,
            title: 1,
            price: 1,
            location: 1,
            bedrooms: 1,
            bathrooms: 1,
            propertyType: 1,
            verified: 1,
            images: { $slice: ['$images', 1] },
            ratingAverage: 1,
            ratingCount: 1,
            viewsCount: 1,
            status: 1
          }
        }
      ],
      mapPreview: [
        {
          $match: {
            'geo.coordinates.0': { $exists: true },
            'geo.coordinates.1': { $exists: true }
          }
        },
        { $sort: { verified: -1, viewsCount: -1, createdAt: -1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 1,
            title: 1,
            price: 1,
            location: 1,
            bedrooms: 1,
            bathrooms: 1,
            propertyType: 1,
            verified: 1,
            images: { $slice: ['$images', 1] },
            geo: 1
          }
        }
      ]
    };

    HOME_AREAS.forEach((area, idx) => {
      facetStage[`area_${idx}`] = [
        { $match: { location: { $regex: escapeRegex(area), $options: 'i' } } },
        {
          $addFields: {
            _firstImage: { $arrayElemAt: [{ $ifNull: ['$images', []] }, 0] }
          }
        },
        { $sort: { verified: -1, viewsCount: -1, createdAt: -1 } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            avgRent: { $avg: '$price' },
            coverImages: { $push: '$_firstImage' }
          }
        }
      ];
    });

    const aggResult = await Property.aggregate([
      { $match: { status: { $ne: 'Rented' } } },
      { $facet: facetStage }
    ]);

    const facet = aggResult?.[0] || {};
    const totalsDoc = facet.totals?.[0] || {};
    const typeMap = new Map(
      (facet.byType || []).map((row) => [row._id, row])
    );
    const budgetDoc = facet.budget?.[0] || {};

    const byType = HOME_PROPERTY_TYPES.map((type) => {
      const row = typeMap.get(type);
      const count = row?.count || 0;
      return {
        type,
        count,
        avgRent: count > 0 && Number.isFinite(row.avgRent) ? Math.round(row.avgRent) : null
      };
    });

    const byArea = HOME_AREAS.map((area, idx) => {
      const row = facet[`area_${idx}`]?.[0];
      const count = row?.count || 0;
      const coverImage =
        (typeof row?.coverImage === 'string' && row.coverImage.trim()) ||
        (Array.isArray(row?.coverImages)
          ? row.coverImages.find((img) => typeof img === 'string' && img.trim())
          : null) ||
        null;
      return {
        area,
        count,
        avgRent: count > 0 && Number.isFinite(row.avgRent) ? Math.round(row.avgRent) : null,
        coverImage
      };
    });

    let topReviews = [];
    try {
      const rawReviews = await Review.find({})
        .sort({ rating: -1, createdAt: -1 })
        .limit(3)
        .populate('reviewer', 'name')
        .populate('property', 'title location')
        .lean();
      if (Array.isArray(rawReviews)) {
        topReviews = rawReviews
          .filter((r) => r && r.property && r.comment)
          .map((r) => ({
            _id: r._id,
            rating: r.rating,
            comment: r.comment,
            createdAt: r.createdAt,
            reviewerFirstName: r.reviewer?.name
              ? String(r.reviewer.name).trim().split(/\s+/)[0]
              : 'Verified renter',
            property: {
              _id: r.property._id,
              title: r.property.title,
              location: r.property.location
            }
          }));
      }
    } catch {
      topReviews = [];
    }

    const activeTotal = totalsDoc.active || 0;
    const verifiedCount = facet.verified?.[0]?.count || 0;
    const featuredListing = Array.isArray(facet.featured) && facet.featured[0] ? facet.featured[0] : null;
    const mapPreview = Array.isArray(facet.mapPreview) ? facet.mapPreview : [];

    const payload = {
      byType,
      byArea,
      budget: {
        under30000: budgetDoc.under30000 || 0,
        under50000: budgetDoc.under50000 || 0,
        under80000: budgetDoc.under80000 || 0,
        under120000: budgetDoc.under120000 || 0
      },
      totals: {
        active: activeTotal,
        avgRent: activeTotal > 0 && Number.isFinite(totalsDoc.avgRent) ? Math.round(totalsDoc.avgRent) : null,
        minRent: activeTotal > 0 && Number.isFinite(totalsDoc.minRent) ? totalsDoc.minRent : null,
        maxRent: activeTotal > 0 && Number.isFinite(totalsDoc.maxRent) ? totalsDoc.maxRent : null
      },
      verifiedCount,
      featuredListing,
      mapPreview,
      topReviews
    };

    homeStatsCache = {
      data: payload,
      expiresAt: Date.now() + HOME_STATS_CACHE_TTL_MS
    };

    res.status(200).json({
      success: true,
      data: payload
    });
  } catch (error) {
    next(error);
  }
};

// 0b. Compare up to 3 Properties (Public fields only, validates & deduplicates IDs)
exports.compareProperties = async (req, res, next) => {
  try {
    const rawParam = req.query.ids;
    let rawIds = [];
    if (Array.isArray(rawParam)) {
      rawIds = rawParam.flatMap((v) => String(v).split(','));
    } else if (typeof rawParam === 'string') {
      rawIds = rawParam.split(',');
    }

    const cleanedIds = rawIds.map((id) => id.trim()).filter(Boolean);
    if (cleanedIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide 1 to 3 property IDs to compare'
      });
    }

    const uniqueIds = [];
    for (const id of cleanedIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: `Invalid property ID: ${id}`
        });
      }
      if (!uniqueIds.includes(id)) {
        uniqueIds.push(id);
      }
    }

    if (uniqueIds.length > 3) {
      return res.status(400).json({
        success: false,
        message: 'You can compare at most 3 properties at a time'
      });
    }

    const docs = await Property.find({ _id: { $in: uniqueIds } })
      .select('title description price securityDeposit location bedrooms bathrooms propertyType status images viewsCount bookingsCount amenities verified verifiedAt ratingAverage ratingCount isHidden createdAt owner')
      .populate('owner', 'name');

    const byId = new Map(
      docs
        .filter((doc) => !(doc._doc?.isHidden || doc.isHidden))
        .map((doc) => [String(doc._id), doc])
    );
    const ordered = uniqueIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((prop) => {
        const base = prop._doc || prop;
        return {
          ...base,
          demand: calculateDemand(base.viewsCount || 0, base.bookingsCount || 0),
          locationAnalytics: calculateLocationScore(base.location || '')
        };
      });

    res.status(200).json({
      success: true,
      count: ordered.length,
      data: { properties: ordered }
    });
  } catch (error) {
    next(error);
  }
};

// 1. Get All Properties (with Search, Radius Geo Filter, Query Filters & Analytics)
exports.getAllProperties = async (req, res, next) => {
  try {
    const { location, area, type, budget, maxPrice, minPrice, bedrooms, amenities, verified, owner, lat, lng, radius, sort } = req.query;
    let query = {};
    const sortSpec = getSortSpec(sort);

    const latNum = lat !== undefined && lat !== '' ? Number(lat) : NaN;
    const lngNum = lng !== undefined && lng !== '' ? Number(lng) : NaN;
    const radiusKm = radius !== undefined && radius !== '' ? Number(radius) : 5;
    const hasAnyGeoParam =
      (lat !== undefined && lat !== '') || (lng !== undefined && lng !== '');

    if (hasAnyGeoParam) {
      if (
        !Number.isFinite(latNum) ||
        !Number.isFinite(lngNum) ||
        latNum < -90 ||
        latNum > 90 ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        return res.status(400).json({
          success: false,
          message: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required'
        });
      }
      if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 50) {
        return res.status(400).json({
          success: false,
          message: 'Radius must be greater than 0 and at most 50 km'
        });
      }
    }

    const hasGeoFilter = Boolean(hasAnyGeoParam);

    const rawLocation = location || area;
    const trimmedLocation = rawLocation && String(rawLocation).trim() ? String(rawLocation).trim() : '';
    const trimmedType = type && String(type).trim() ? String(type).trim() : '';

    if (hasGeoFilter) {
      query.geo = {
        $geoWithin: {
          $centerSphere: [[lngNum, latNum], radiusKm / EARTH_RADIUS_KM]
        }
      };
    } else if (trimmedLocation) {
      query.location = { $regex: escapeRegex(trimmedLocation), $options: 'i' };
    }
    if (trimmedType) {
      query.propertyType = trimmedType;
    }

    const budgetVal = budget || maxPrice;
    const parsedBudget = budgetVal ? Number(String(budgetVal).replace(/[^0-9.]/g, '')) : NaN;
    const hasValidBudget = Number.isFinite(parsedBudget) && parsedBudget > 0;

    if (budgetVal || minPrice) {
      query.price = {};
      if (hasValidBudget) {
        query.price.$lte = parsedBudget;
      }
      if (minPrice) {
        const numMin = Number(String(minPrice).replace(/[^0-9.]/g, ''));
        if (!isNaN(numMin) && numMin > 0) {
          query.price.$gte = numMin;
        }
      }
      if (Object.keys(query.price).length === 0) {
        delete query.price;
      }
    }

    if (bedrooms && !isNaN(Number(bedrooms))) {
      query.bedrooms = { $gte: Number(bedrooms) };
    }

    if (amenities !== undefined && amenities !== '') {
      const parsedAmenities = parseAmenities(amenities);
      if (parsedAmenities.length > 0) {
        query.amenities = { $all: parsedAmenities };
      }
    }

    if (verified === 'true') {
      query.verified = true;
    } else if (verified === 'false') {
      query.verified = { $ne: true };
    }

    if (owner) {
      query.owner = owner;
    }

    const hasSearchFilter = Boolean(
      hasGeoFilter ||
        trimmedLocation ||
        trimmedType ||
        query.price ||
        query.bedrooms ||
        query.amenities ||
        query.verified !== undefined
    );

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 12, maxLimit: 500 });
    const hasCustomLimit = req.query.limit !== undefined || req.query.page !== undefined;

    let propertiesQuery = Property.find(query).sort(sortSpec);
    if (!hasGeoFilter && hasCustomLimit) {
      propertiesQuery = propertiesQuery.skip(skip).limit(limit);
    } else if (!hasGeoFilter && !owner) {
      propertiesQuery = propertiesQuery.skip(skip).limit(limit);
    }

    let properties = await propertiesQuery.populate('owner', 'name');

    let isFallback = false;
    let fallbackMessage = '';

    if (!owner && hasSearchFilter && properties.length === 0) {
      // Tier 1: Same location/geo + budget, relax type & bedrooms
      const q1 = {};
      if (query.geo) q1.geo = query.geo;
      else if (query.location) q1.location = query.location;
      if (query.price) q1.price = query.price;

      const q1Differs =
        Object.keys(q1).length > 0 &&
        (Boolean(query.propertyType) || Boolean(query.bedrooms));

      if (q1Differs) {
        properties = await Property.find(q1)
          .sort({ createdAt: -1 })
          .populate('owner', 'name');
        if (properties.length > 0) {
          isFallback = true;
          fallbackMessage = 'Showing available listings in this area and budget (all property types).';
        }
      }

      // Tier 2: Same location or expanded geo radius, relax price & type
      if (properties.length === 0) {
        if (hasGeoFilter) {
          const expandedRadiusKm = Math.max(radiusKm * 4, 25);
          properties = await Property.find({
            geo: {
              $geoWithin: {
                $centerSphere: [[lngNum, latNum], expandedRadiusKm / EARTH_RADIUS_KM]
              }
            }
          })
            .sort({ createdAt: -1 })
            .populate('owner', 'name');
        } else if (trimmedLocation) {
          const locRegex = { $regex: escapeRegex(trimmedLocation), $options: 'i' };
          properties = await Property.find({
            $or: [{ location: locRegex }, { title: locRegex }]
          })
            .sort({ createdAt: -1 })
            .populate('owner', 'name');

          if (properties.length === 0) {
            const tokens = trimmedLocation
              .split(/[\s,.-]+/)
              .map((t) => t.trim())
              .filter((t) => t.length >= 3);
            if (tokens.length > 0) {
              const tokenOrs = tokens.flatMap((t) => {
                const rx = { $regex: escapeRegex(t), $options: 'i' };
                return [{ location: rx }, { title: rx }];
              });
              properties = await Property.find({ $or: tokenOrs })
                .sort({ createdAt: -1 })
                .populate('owner', 'name');
            }
          }
        }

        if (properties.length > 0) {
          isFallback = true;
          fallbackMessage = 'No exact match for all filters — showing closest listings in this area.';
        }
      }

      // Tier 3: Relax location, keep type + price, then price only, then type only
      if (properties.length === 0) {
        const tier3Queries = [];
        if (trimmedType && query.price) {
          tier3Queries.push({ propertyType: trimmedType, price: query.price });
        }
        if (query.price) {
          tier3Queries.push({ price: query.price });
        }
        if (trimmedType) {
          tier3Queries.push({ propertyType: trimmedType });
        }

        for (const tq of tier3Queries) {
          properties = await Property.find(tq)
            .sort({ createdAt: -1 })
            .limit(24)
            .populate('owner', 'name');
          if (properties.length > 0) {
            isFallback = true;
            fallbackMessage = 'Showing closest matching listings across available areas.';
            break;
          }
        }
      }

      // Tier 4: Ultimate guarantee — closest available listings
      if (properties.length === 0) {
        properties = await Property.find({})
          .sort({ createdAt: -1 })
          .limit(24)
          .populate('owner', 'name');
        if (properties.length > 0) {
          isFallback = true;
          fallbackMessage = 'Showing closest available rentals near your search.';
        }
      }
    }

    // Inject Demand Indicator and Location Analytics dynamically (hide moderated listings from public results)
    const formattedProperties = properties
      .filter((prop) => !(prop._doc?.isHidden || prop.isHidden))
      .map(prop => {
      const demand = calculateDemand(prop.viewsCount || 0, prop.bookingsCount || 0);
      const locationAnalytics = calculateLocationScore(prop.location || '');
      let distanceKm = null;
      if (hasGeoFilter && Array.isArray(prop.geo?.coordinates) && prop.geo.coordinates.length === 2) {
        const [propLng, propLat] = prop.geo.coordinates;
        distanceKm = Number(haversineKm(latNum, lngNum, propLat, propLng).toFixed(2));
      }
      return {
        ...prop._doc,
        demand,
        locationAnalytics,
        ...(distanceKm !== null ? { distanceKm } : {})
      };
    });

    if (hasGeoFilter) {
      formattedProperties.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    } else if (isFallback && hasValidBudget) {
      formattedProperties.sort(
        (a, b) =>
          Math.abs((a.price || 0) - parsedBudget) - Math.abs((b.price || 0) - parsedBudget)
      );
    }

    const counted = isFallback ? formattedProperties.length : await Property.countDocuments(query);
    const total = Number.isFinite(counted) ? counted : formattedProperties.length;
    const pagedProperties =
      hasGeoFilter || isFallback
        ? formattedProperties.slice(skip, skip + limit)
        : formattedProperties;

    let geoMeta = null;
    if (hasGeoFilter) {
      const unmappedRaw = await Property.countDocuments({
        'geo.coordinates.0': { $exists: false }
      });
      geoMeta = {
        lat: latNum,
        lng: lngNum,
        radiusKm,
        unmappedCount: Number.isFinite(unmappedRaw) ? unmappedRaw : 0
      };
    }

    res.status(200).json({
      success: true,
      count: pagedProperties.length,
      data: {
        properties: pagedProperties,
        pagination: buildPaginationMeta({ page, limit, total }),
        isFallback,
        ...(fallbackMessage ? { fallbackMessage } : {}),
        ...(geoMeta ? { geoMeta } : {})
      }
    });
  } catch (error) {
    next(error);
  }
};

// 2. Get Single Property by ID (Deduplicated viewsCount & returns Analytics)
exports.getPropertyById = async (req, res, next) => {
  try {
    const property = await Property.findById(req.params.id).populate('owner', 'name');
    if (!property || property.isHidden || property._doc?.isHidden) {
      res.status(404);
      throw new Error('Property not found');
    }

    const shouldIncrement = shouldCountPropertyView(req.params.id, req);
    if (shouldIncrement) {
      Property.updateOne({ _id: req.params.id }, { $inc: { viewsCount: 1 } }).exec();
    }

    const currentViews = (property.viewsCount || 0) + (shouldIncrement ? 1 : 0);
    const demand = calculateDemand(currentViews, property.bookingsCount || 0);
    const locationAnalytics = calculateLocationScore(property.location);

    res.status(200).json({
      success: true,
      data: { 
        property: {
          ...property._doc,
          viewsCount: currentViews,
          demand,
          locationAnalytics
        } 
      }
    });
  } catch (error) {
    next(error);
  }
};

// 3. Create Property (Owner/Admin) - WITH MULTER/CLOUDINARY
exports.createProperty = async (req, res, next) => {
  try {
    const priceNum = Number(req.body.price);
    if (isNaN(priceNum) || priceNum <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Monthly rent must be a positive number (at least 1 PKR)'
      });
    }

    const propertyPayload = {
      ...pickAllowedPropertyFields(req.body),
      owner: req.user._id,
      price: priceNum
    };
    if (req.body.amenities !== undefined) {
      propertyPayload.amenities = parseAmenities(req.body.amenities);
    }
    if (req.body.securityDeposit !== undefined) {
      if (req.body.securityDeposit === '' || req.body.securityDeposit === null) {
        propertyPayload.securityDeposit = null;
      } else {
        const depNum = Number(req.body.securityDeposit);
        if (Number.isNaN(depNum) || depNum < 0) {
          return res.status(400).json({
            success: false,
            message: 'Security deposit must be a non-negative number'
          });
        }
        propertyPayload.securityDeposit = depNum;
      }
    }

    if (req.files && req.files.length > 0) {
      propertyPayload.images = req.files.map(file => file.path);
    } else {
      propertyPayload.images = [];
    }

    const geoPoint = parseGeoFromBody(req.body);
    if (geoPoint) {
      propertyPayload.geo = geoPoint;
    }

    const newProperty = await Property.create(propertyPayload);
    exports.clearHomeStatsCache();
    if (typeof newProperty.populate === 'function') {
      await newProperty.populate('owner', 'name');
    }

    if (req.io) {
      req.io.emit('propertyCreated', newProperty);
    }

    res.status(201).json({
      success: true,
      data: { property: newProperty }
    });
  } catch (error) {
    next(error);
  }
};

// 4. Update Property (Owner/Admin) - WITH MULTER/CLOUDINARY
exports.updateProperty = async (req, res, next) => {
  try {
    let property = await Property.findById(req.params.id);
    if (!property) {
      res.status(404);
      throw new Error('Property not found');
    }

    if (property.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      res.status(403);
      throw new Error('Not authorized to update this property');
    }

    const updatePayload = pickAllowedPropertyFields(req.body);
    if (req.body.amenities !== undefined) {
      updatePayload.amenities = parseAmenities(req.body.amenities);
    }
    if (req.body.securityDeposit !== undefined) {
      if (req.body.securityDeposit === '' || req.body.securityDeposit === null) {
        updatePayload.securityDeposit = null;
      } else {
        const depNum = Number(req.body.securityDeposit);
        if (Number.isNaN(depNum) || depNum < 0) {
          return res.status(400).json({
            success: false,
            message: 'Security deposit must be a non-negative number'
          });
        }
        updatePayload.securityDeposit = depNum;
      }
    }

    if (req.body.price !== undefined) {
      const priceNum = Number(req.body.price);
      if (isNaN(priceNum) || priceNum <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Monthly rent must be a positive number (at least 1 PKR)'
        });
      }
      updatePayload.price = priceNum;
      if (Number(property.price) > priceNum) {
        updatePayload.previousPrice = Number(property.price);
        updatePayload.priceChangedAt = new Date();
      }
    }

    // Handle image updates
    let updatedImages = [];
    if (req.body.existingImages) {
      const existing = Array.isArray(req.body.existingImages)
        ? req.body.existingImages
        : [req.body.existingImages];
      updatedImages.push(...existing);
    } else if (req.body.images && (!req.files || req.files.length === 0)) {
      const imgs = Array.isArray(req.body.images) ? req.body.images : [req.body.images];
      updatedImages.push(...imgs);
    } else if (!req.files || req.files.length === 0) {
      updatedImages = property.images || [];
    }

    if (req.files && req.files.length > 0) {
      const newImages = req.files.map(file => file.path);
      updatedImages.push(...newImages);
    }

    updatePayload.images = updatedImages;

    const geoPoint = parseGeoFromBody(req.body);
    if (geoPoint) {
      updatePayload.geo = geoPoint;
    }

    const prevPrice = Number(property.price);
    property = await Property.findByIdAndUpdate(req.params.id, updatePayload, {
      new: true,
      runValidators: true
    });
    exports.clearHomeStatsCache();

    if (
      updatePayload.price !== undefined &&
      Number.isFinite(prevPrice) &&
      updatePayload.price < prevPrice &&
      property
    ) {
      notifyPriceDrops(property, prevPrice, updatePayload.price, req.io).catch((err) => {
        console.warn('[PriceDropAlert] Failed:', err.message);
      });
    }

    res.status(200).json({
      success: true,
      data: { property }
    });
  } catch (error) {
    next(error);
  }
};

// 5. Delete Property (Owner/Admin)
exports.deleteProperty = async (req, res, next) => {
  try {
    const property = await Property.findById(req.params.id);
    if (!property) {
      res.status(404);
      throw new Error('Property not found');
    }

    if (property.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      res.status(403);
      throw new Error('Not authorized to delete this property');
    }

    await Property.findByIdAndDelete(req.params.id);
    await Booking.deleteMany({ property: req.params.id });
    await SavedProperty.deleteMany({ property: req.params.id });
    exports.clearHomeStatsCache();

    res.status(200).json({
      success: true,
      message: 'Property removed successfully'
    });
  } catch (error) {
    next(error);
  }
};

// 6. One-click Available / Rented Status Toggle (Property Owner only)
exports.updatePropertyStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid property ID' });
    }

    const { status, confirmActiveBooking } = req.body || {};
    if (!['Available', 'Rented'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be either Available or Rented'
      });
    }

    const property = await Property.findById(id);
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    if (property.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to change status of this property'
      });
    }

    if (status === 'Available') {
      const activeBookingsCount = await Booking.countDocuments({
        property: property._id,
        status: 'approved',
        endDate: { $gt: new Date() }
      });

      if (activeBookingsCount > 0 && confirmActiveBooking !== true) {
        return res.status(409).json({
          success: false,
          code: 'ACTIVE_APPROVED_BOOKING',
          activeBookingsCount,
          message:
            'This property currently has an active approved booking. Confirm before setting status to Available.'
        });
      }
    }

    property.status = status;
    await property.save();
    exports.clearHomeStatsCache();

    res.status(200).json({
      success: true,
      data: { property }
    });
  } catch (error) {
    next(error);
  }
};