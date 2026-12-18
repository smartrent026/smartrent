const mongoose = require('mongoose');
const Property = require('./Property');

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

const savedSearchFiltersSchema = new mongoose.Schema(
  {
    location: { type: String, trim: true, maxlength: 120, default: '' },
    type: {
      type: String,
      enum: ['', 'Apartment', 'Villa', 'House', 'Studio', 'Upper Portion', 'Lower Portion'],
      default: ''
    },
    minPrice: { type: Number, min: 0, default: null },
    maxPrice: { type: Number, min: 0, default: null },
    bedrooms: { type: Number, min: 1, max: 20, default: null },
    amenities: {
      type: [String],
      enum: AMENITY_ENUM,
      default: []
    },
    verified: { type: Boolean, default: false }
  },
  { _id: false }
);

const savedSearchSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Saved search must belong to a user']
    },
    name: {
      type: String,
      required: [true, 'Saved search name is required'],
      trim: true,
      maxlength: [80, 'Saved search name cannot exceed 80 characters']
    },
    filters: {
      type: savedSearchFiltersSchema,
      default: () => ({})
    },
    notifyInApp: {
      type: Boolean,
      default: true
    },
    notifyEmail: {
      type: Boolean,
      default: true
    },
    lastCheckedAt: {
      type: Date,
      default: Date.now
    },
    active: {
      type: Boolean,
      default: true
    },
    unsubscribeToken: {
      type: String,
      select: false
    }
  },
  { timestamps: true }
);

savedSearchSchema.index({ user: 1, createdAt: -1 });
savedSearchSchema.index({ active: 1, lastCheckedAt: 1 });
savedSearchSchema.index({ unsubscribeToken: 1 }, { unique: true, sparse: true });

const SavedSearch = mongoose.model('SavedSearch', savedSearchSchema);
SavedSearch.MAX_PER_USER = 10;
module.exports = SavedSearch;

