const mongoose = require('mongoose');

const AMENITY_ENUM = [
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

const propertySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Property must belong to an owner']
    },
    title: {
      type: String,
      required: [true, 'Property title is required'],
      trim: true
    },
    description: {
      type: String,
      required: [true, 'Description is required']
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [1, 'Rent price must be at least 1 PKR']
    },
    location: {
      type: String,
      required: [true, 'Location is required']
    },
    geo: {
      type: {
        type: String,
        enum: ['Point']
      },
      coordinates: {
        type: [Number] // [lng, lat]
      }
    },
    bedrooms: {
      type: Number,
      default: 1,
      min: [1, 'Bedrooms must be at least 1']
    },
    bathrooms: {
      type: Number,
      default: 1,
      min: [1, 'Bathrooms must be at least 1']
    },
    propertyType: {
      type: String,
      enum: ['Apartment', 'Villa', 'House', 'Studio', 'Upper Portion', 'Lower Portion'],
      default: 'Apartment'
    },
    images: [
      {
        type: String
      }
    ],
    status: {
      type: String,
      enum: ['Available', 'Rented'],
      default: 'Available'
    },
    viewsCount: {
      type: Number,
      default: 0
    },
    bookingsCount: {
      type: Number,
      default: 0
    },
    amenities: {
      type: [String],
      enum: AMENITY_ENUM,
      default: []
    },
    verified: {
      type: Boolean,
      default: false
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verificationLog: [
      {
        action: { type: String, enum: ['verified', 'unverified'], required: true },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        at: { type: Date, default: Date.now }
      }
    ],
    ratingAverage: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0
    },
    previousPrice: {
      type: Number,
      default: null
    },
    priceChangedAt: {
      type: Date,
      default: null
    },
    securityDeposit: {
      type: Number,
      default: null,
      min: [0, 'Security deposit cannot be negative']
    },
    isHidden: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

propertySchema.index({ geo: '2dsphere' });
propertySchema.index({ owner: 1 });
propertySchema.index({ price: 1 });
propertySchema.index({ propertyType: 1 });
propertySchema.index({ createdAt: -1 });
propertySchema.index({ status: 1, propertyType: 1, price: 1 });
propertySchema.index({ viewsCount: -1, createdAt: -1 });
propertySchema.index({ amenities: 1 });
propertySchema.index({ verified: 1, createdAt: -1 });

const Property = mongoose.model('Property', propertySchema);
Property.AMENITY_ENUM = AMENITY_ENUM;
module.exports = Property;