const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const { calculateDemand, calculateLocationScore } = require('../utils/analyticsHelper');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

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

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

// 1. Get All Properties (with Search, Radius Geo Filter, Query Filters & Analytics)
exports.getAllProperties = async (req, res, next) => {
  try {
    const { location, type, budget, maxPrice, minPrice, bedrooms, owner, lat, lng, radius } = req.query;
    let query = {};

    const latNum = lat !== undefined && lat !== '' ? Number(lat) : NaN;
    const lngNum = lng !== undefined && lng !== '' ? Number(lng) : NaN;
    const radiusKm = radius !== undefined && radius !== '' ? Number(radius) : 5;
    const hasGeoFilter =
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum) &&
      latNum >= -90 &&
      latNum <= 90 &&
      lngNum >= -180 &&
      lngNum <= 180 &&
      Number.isFinite(radiusKm) &&
      radiusKm > 0;

    const trimmedLocation = location && location.trim() ? location.trim() : '';
    const trimmedType = type && type.trim() ? type.trim() : '';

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

    if (owner) {
      query.owner = owner;
    }

    const hasSearchFilter = Boolean(
      hasGeoFilter || trimmedLocation || trimmedType || query.price || query.bedrooms
    );

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 12, maxLimit: 500 });
    const hasCustomLimit = req.query.limit !== undefined || req.query.page !== undefined;

    let propertiesQuery = Property.find(query).sort({ createdAt: -1 });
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

    // Inject Demand Indicator and Location Analytics dynamically
    const formattedProperties = properties.map(prop => {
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

    res.status(200).json({
      success: true,
      count: pagedProperties.length,
      data: {
        properties: pagedProperties,
        pagination: buildPaginationMeta({ page, limit, total }),
        isFallback,
        ...(fallbackMessage ? { fallbackMessage } : {})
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
    if (!property) {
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

    if (req.body.price !== undefined) {
      const priceNum = Number(req.body.price);
      if (isNaN(priceNum) || priceNum <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Monthly rent must be a positive number (at least 1 PKR)'
        });
      }
      updatePayload.price = priceNum;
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

    property = await Property.findByIdAndUpdate(req.params.id, updatePayload, {
      new: true,
      runValidators: true
    });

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

    res.status(200).json({
      success: true,
      message: 'Property removed successfully'
    });
  } catch (error) {
    next(error);
  }
};