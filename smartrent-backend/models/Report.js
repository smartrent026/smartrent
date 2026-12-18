const mongoose = require('mongoose');

const REPORT_REASONS = [
  'Inaccurate Information',
  'Suspected Fraud / Scam',
  'Already Rented',
  'Inappropriate Content',
  'Duplicate Listing',
  'Other'
];

const REPORT_STATUSES = ['open', 'reviewed', 'dismissed', 'action_taken'];

const reportSchema = new mongoose.Schema(
  {
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    reportType: {
      type: String,
      enum: ['System Analytics', 'User Report', 'Financial Summary', 'Listing Report'],
      required: true
    },
    metrics: {
      totalUsers: { type: Number, default: 0 },
      totalProperties: { type: Number, default: 0 },
      totalBookings: { type: Number, default: 0 },
      totalRevenue: { type: Number, default: 0 }
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      default: null
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reason: {
      type: String,
      enum: REPORT_REASONS
    },
    note: {
      type: String,
      trim: true,
      maxlength: [500, 'Report note cannot exceed 500 characters'],
      default: ''
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: 'open'
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    adminAction: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { timestamps: true }
);

reportSchema.index({ reportType: 1, status: 1, createdAt: -1 });
reportSchema.index(
  { property: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { reportType: 'Listing Report' }
  }
);

const Report = mongoose.model('Report', reportSchema);
Report.REPORT_REASONS = REPORT_REASONS;
Report.REPORT_STATUSES = REPORT_STATUSES;
module.exports = Report;
