const mongoose = require('mongoose');

const ownerReplySchema = new mongoose.Schema(
  {
    text: {
      type: String,
      trim: true,
      maxlength: [1000, 'Reply cannot exceed 1000 characters']
    },
    repliedAt: {
      type: Date
    }
  },
  { _id: false }
);

const reviewSchema = new mongoose.Schema(
  {
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: [true, 'Review must belong to a property']
    },
    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Review must belong to a reviewer']
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Review must reference property owner']
    },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating cannot exceed 5'],
      validate: {
        validator: Number.isInteger,
        message: 'Rating must be an integer between 1 and 5'
      }
    },
    comment: {
      type: String,
      required: [true, 'Review comment is required'],
      trim: true,
      maxlength: [1000, 'Comment cannot exceed 1000 characters']
    },
    ownerReply: {
      type: ownerReplySchema,
      default: null
    }
  },
  { timestamps: true }
);

reviewSchema.index({ property: 1, reviewer: 1 }, { unique: true });
reviewSchema.index({ property: 1, createdAt: -1 });
reviewSchema.index({ owner: 1, createdAt: -1 });

const Review = mongoose.model('Review', reviewSchema);
module.exports = Review;
