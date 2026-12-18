const mongoose = require('mongoose');

const VISIT_TIME_SLOTS = [
  '09:00-10:00',
  '10:00-11:00',
  '11:00-12:00',
  '12:00-13:00',
  '14:00-15:00',
  '15:00-16:00',
  '16:00-17:00',
  '17:00-18:00'
];
const VISIT_TYPES = ['in-person', 'video'];
const VISIT_STATUSES = ['pending', 'confirmed', 'rescheduled', 'declined', 'cancelled', 'completed'];

const rescheduleProposalSchema = new mongoose.Schema(
  {
    date: { type: Date },
    timeSlot: { type: String, enum: VISIT_TIME_SLOTS },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    proposedAt: { type: Date }
  },
  { _id: false }
);

const visitSchema = new mongoose.Schema(
  {
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: [true, 'Visit must belong to a property']
    },
    renter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Visit must belong to a renter']
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Visit must belong to a property owner']
    },
    date: {
      type: Date,
      required: [true, 'Visit date is required']
    },
    timeSlot: {
      type: String,
      enum: VISIT_TIME_SLOTS,
      required: [true, 'Visit time slot is required']
    },
    type: {
      type: String,
      enum: VISIT_TYPES,
      default: 'in-person',
      required: true
    },
    status: {
      type: String,
      enum: VISIT_STATUSES,
      default: 'pending'
    },
    note: {
      type: String,
      trim: true,
      maxlength: [500, 'Note cannot exceed 500 characters'],
      default: ''
    },
    rescheduleProposal: {
      type: rescheduleProposalSchema,
      default: null
    }
  },
  { timestamps: true }
);

visitSchema.index({ property: 1, date: 1 });
visitSchema.index({ owner: 1, date: 1, timeSlot: 1, status: 1 });
visitSchema.index({ renter: 1, createdAt: -1 });
visitSchema.index({ owner: 1, createdAt: -1 });
visitSchema.index({ property: 1, renter: 1, status: 1 });

const Visit = mongoose.model('Visit', visitSchema);
Visit.VISIT_TIME_SLOTS = VISIT_TIME_SLOTS;
Visit.VISIT_TYPES = VISIT_TYPES;
Visit.VISIT_STATUSES = VISIT_STATUSES;
module.exports = Visit;
