const crypto = require('crypto');
const mongoose = require('mongoose');
const SavedSearch = require('../models/SavedSearch');
const Property = require('../models/Property');

const ALLOWED_TYPES = ['', 'Apartment', 'Villa', 'House', 'Studio', 'Upper Portion', 'Lower Portion'];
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
const MAX_PER_USER = SavedSearch.MAX_PER_USER || 10;

function sanitizeFilters(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const err = new Error('Filters must be an object');
    err.statusCode = 400;
    throw err;
  }

  const clean = {
    location: '',
    type: '',
    minPrice: null,
    maxPrice: null,
    bedrooms: null,
    amenities: [],
    verified: false
  };

  if (raw.location !== undefined && raw.location !== null) {
    clean.location = String(raw.location).replace(/<[^>]*>/g, '').trim().slice(0, 120);
  } else if (raw.area !== undefined && raw.area !== null) {
    clean.location = String(raw.area).replace(/<[^>]*>/g, '').trim().slice(0, 120);
  }

  if (raw.type !== undefined && raw.type !== null && raw.type !== '') {
    const t = String(raw.type).trim();
    if (!ALLOWED_TYPES.includes(t)) {
      const err = new Error('Invalid property type filter');
      err.statusCode = 400;
      throw err;
    }
    clean.type = t;
  }

  if (raw.minPrice !== undefined && raw.minPrice !== null && raw.minPrice !== '') {
    const minP = Number(raw.minPrice);
    if (!Number.isFinite(minP) || minP < 0) {
      const err = new Error('Minimum price must be a non-negative number');
      err.statusCode = 400;
      throw err;
    }
    clean.minPrice = minP;
  }

  if (raw.maxPrice !== undefined && raw.maxPrice !== null && raw.maxPrice !== '') {
    const maxP = Number(raw.maxPrice);
    if (!Number.isFinite(maxP) || maxP <= 0) {
      const err = new Error('Maximum price must be a positive number');
      err.statusCode = 400;
      throw err;
    }
    clean.maxPrice = maxP;
  }

  if (clean.minPrice !== null && clean.maxPrice !== null && clean.minPrice > clean.maxPrice) {
    const err = new Error('Minimum price cannot exceed maximum price');
    err.statusCode = 400;
    throw err;
  }

  if (raw.bedrooms !== undefined && raw.bedrooms !== null && raw.bedrooms !== '') {
    const beds = Number(raw.bedrooms);
    if (!Number.isInteger(beds) || beds < 1 || beds > 20) {
      const err = new Error('Bedrooms filter must be an integer between 1 and 20');
      err.statusCode = 400;
      throw err;
    }
    clean.bedrooms = beds;
  }

  if (raw.amenities !== undefined && raw.amenities !== null) {
    const arr = Array.isArray(raw.amenities)
      ? raw.amenities
      : String(raw.amenities)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    const deduped = [];
    for (const item of arr) {
      const val = String(item).trim();
      if (!AMENITY_SET.has(val)) {
        const err = new Error(`Invalid amenity in saved search: ${val}`);
        err.statusCode = 400;
        throw err;
      }
      if (!deduped.includes(val)) deduped.push(val);
    }
    clean.amenities = deduped;
  }

  if (raw.verified !== undefined) {
    clean.verified = raw.verified === true || raw.verified === 'true';
  }

  return clean;
}

exports.getSavedSearches = async (req, res, next) => {
  try {
    const searches = await SavedSearch.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      count: searches.length,
      data: { savedSearches: searches }
    });
  } catch (error) {
    next(error);
  }
};

exports.createSavedSearch = async (req, res, next) => {
  try {
    const existingCount = await SavedSearch.countDocuments({ user: req.user._id });
    if (existingCount >= MAX_PER_USER) {
      return res.status(400).json({
        success: false,
        message: `You can save at most ${MAX_PER_USER} searches. Delete one before creating a new alert.`
      });
    }

    const rawName = req.body.name;
    if (typeof rawName !== 'string' || !rawName.replace(/<[^>]*>/g, '').trim()) {
      return res.status(400).json({ success: false, message: 'Search name is required' });
    }
    const cleanName = rawName.replace(/<[^>]*>/g, '').trim();
    if (cleanName.length > 80) {
      return res.status(400).json({ success: false, message: 'Search name cannot exceed 80 characters' });
    }

    const filters = sanitizeFilters(req.body.filters || {});
    const hasFilterCriteria = Boolean(
      filters.location ||
        filters.type ||
        filters.minPrice !== null ||
        filters.maxPrice !== null ||
        filters.bedrooms !== null ||
        filters.amenities.length > 0 ||
        filters.verified
    );
    if (!hasFilterCriteria) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one search filter before saving'
      });
    }

    const unsubscribeToken = crypto.randomBytes(24).toString('hex');
    const savedSearch = await SavedSearch.create({
      user: req.user._id,
      name: cleanName,
      filters,
      notifyInApp: req.body.notifyInApp !== undefined ? Boolean(req.body.notifyInApp) : true,
      notifyEmail: req.body.notifyEmail !== undefined ? Boolean(req.body.notifyEmail) : true,
      active: req.body.active !== undefined ? Boolean(req.body.active) : true,
      lastCheckedAt: new Date(),
      unsubscribeToken
    });

    const plain =
      typeof savedSearch.toObject === 'function'
        ? savedSearch.toObject()
        : { ...(savedSearch._doc || savedSearch) };
    delete plain.unsubscribeToken;

    res.status(201).json({
      success: true,
      data: { savedSearch: plain }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateSavedSearch = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid saved search ID' });
    }

    const search = await SavedSearch.findById(id);
    if (!search) {
      return res.status(404).json({ success: false, message: 'Saved search not found' });
    }

    if (search.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to modify this saved search' });
    }

    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.replace(/<[^>]*>/g, '').trim()) {
        return res.status(400).json({ success: false, message: 'Search name cannot be empty' });
      }
      const cleanName = req.body.name.replace(/<[^>]*>/g, '').trim();
      if (cleanName.length > 80) {
        return res.status(400).json({ success: false, message: 'Search name cannot exceed 80 characters' });
      }
      search.name = cleanName;
    }

    if (req.body.filters !== undefined) {
      search.filters = sanitizeFilters(req.body.filters);
    }

    if (req.body.notifyInApp !== undefined) {
      search.notifyInApp = Boolean(req.body.notifyInApp);
    }

    if (req.body.notifyEmail !== undefined) {
      search.notifyEmail = Boolean(req.body.notifyEmail);
    }

    if (req.body.active !== undefined) {
      search.active = Boolean(req.body.active);
    }

    await search.save();

    res.status(200).json({
      success: true,
      data: { savedSearch: search }
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteSavedSearch = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid saved search ID' });
    }

    const search = await SavedSearch.findById(id);
    if (!search) {
      return res.status(404).json({ success: false, message: 'Saved search not found' });
    }

    if (search.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this saved search' });
    }

    await SavedSearch.findByIdAndDelete(id);
    res.status(200).json({ success: true, message: 'Saved search deleted' });
  } catch (error) {
    next(error);
  }
};

exports.unsubscribeEmailAlerts = async (req, res, next) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,128}$/i.test(token)) {
      return res.status(400).json({ success: false, message: 'Invalid unsubscribe token' });
    }

    const search = await SavedSearch.findOne({ unsubscribeToken: token });
    if (!search) {
      return res.status(404).json({ success: false, message: 'Subscription not found or already removed' });
    }

    search.notifyEmail = false;
    await search.save();

    res.status(200).json({
      success: true,
      message: `Email alerts turned off for "${search.name}".`
    });
  } catch (error) {
    next(error);
  }
};

