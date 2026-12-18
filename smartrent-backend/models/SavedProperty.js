const mongoose = require('mongoose');

const savedPropertySchema = new mongoose.Schema(
  {
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true
    }
  },
  { timestamps: true }
);

savedPropertySchema.index({ tenant: 1, property: 1 }, { unique: true });
savedPropertySchema.index({ property: 1 });

const SavedProperty = mongoose.model('SavedProperty', savedPropertySchema);
module.exports = SavedProperty;