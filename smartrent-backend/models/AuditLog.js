const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        'verify_property',
        'unverify_property',
        'hide_property',
        'delete_property',
        'role_change',
        'suspend_user',
        'reactivate_user',
        'delete_user',
        'delete_booking',
        'delete_review',
        'report_action'
      ]
    },
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    targetType: {
      type: String,
      enum: ['property', 'user', 'booking', 'report', 'review'],
      required: true
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId
    },
    targetLabel: {
      type: String,
      trim: true,
      maxlength: 200
    },
    details: {
      type: String,
      trim: true,
      maxlength: 500
    }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);

