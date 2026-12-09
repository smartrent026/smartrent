const Property = require('../models/Property');
const { calculateDemand, calculateLocationScore } = require('../utils/analyticsHelper');

const EARTH_RADIUS_KM = 6378.1;
const VIEW_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes per viewer per property
const recentPropertyViews = new Map();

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

    if (hasGeoFilter) {
      query.geo = {
        $geoWithin: {
          $centerSphere: [[lngNum, latNum], radiusKm / EARTH_RADIUS_KM]
        }
      };
    } else if (location && location.trim()) {
      query.location = { $regex: location.trim(), $options: 'i' };
    }
    if (type && type.trim()) {
      query.propertyType = type.trim();
    }

    const budgetVal = budget || maxPrice;
    if (budgetVal || minPrice) {
      query.price = {};
      if (budgetVal) {
        const numBudget = Number(String(budgetVal).replace(/[^0-9.]/g, ''));
        if (!isNaN(numBudget) && numBudget > 0) {
          query.price.$lte = numBudget;
        }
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

    const properties = await Property.find(query)
      .sort({ createdAt: -1 })
      .populate('owner', 'name');
    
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
    }

    res.status(200).json({
      success: true,
      count: formattedProperties.length,
      data: { properties: formattedProperties }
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
    req.body.owner = req.user._id;

    const priceNum = Number(req.body.price);
    if (isNaN(priceNum) || priceNum <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Monthly rent must be a positive number (at least 1 PKR)'
      });
    }

    if (req.files && req.files.length > 0) {
      req.body.images = req.files.map(file => file.path);
    } else {
      req.body.images = [];
    }

    const geoPoint = parseGeoFromBody(req.body);
    if (geoPoint) {
      req.body.geo = geoPoint;
    }

    const newProperty = await Property.create(req.body);
    await newProperty.populate('owner', 'name');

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

    if (req.body.price !== undefined) {
      const priceNum = Number(req.body.price);
      if (isNaN(priceNum) || priceNum <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Monthly rent must be a positive number (at least 1 PKR)'
        });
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

    req.body.images = updatedImages;
    delete req.body.existingImages;
    delete req.body.owner;

    const geoPoint = parseGeoFromBody(req.body);
    if (geoPoint) {
      req.body.geo = geoPoint;
    }

    property = await Property.findByIdAndUpdate(req.params.id, req.body, {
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

    res.status(200).json({
      success: true,
      message: 'Property removed successfully'
    });
  } catch (error) {
    next(error);
  }
};