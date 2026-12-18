const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    landlord: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      default: null
    },
    lastMessage: {
      type: String,
      default: ''
    },
    unreadCountTenant: {
      type: Number,
      default: 0
    },
    unreadCountLandlord: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

conversationSchema.index({ tenant: 1, landlord: 1 }, { unique: true });

const Conversation = mongoose.model('Conversation', conversationSchema);
module.exports = Conversation;