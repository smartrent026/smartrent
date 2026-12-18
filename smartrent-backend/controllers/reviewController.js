const mongoose = require('mongoose');
const Review = require('../models/Review');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const config = require('../config/index');
const { notifyUser, generateEmailTemplate, escapeHtml } = require('../utils/notifyUser');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const EDIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function getFirstName(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'Tenant';
  return cleaned.split(/\s+/)[0];
}

function sanitizeTextField(raw, label = 'Comment', maxLen = 1000) {
  if (typeof raw !== 'string') {
    const err = new Error(`${label} is required and must be text`);
    err.statusCode = 400;
    throw err;
  }
  const stripped = raw.replace(/<[^>]*>/g, '').trim();
  if (!stripped) {
    const err = new Error(`${label} cannot be empty`);
    err.statusCode = 400;
    throw err;
  }
  if (raw.trim().length > maxLen || stripped.length > maxLen) {
    const err = new Error(`${label} cannot exceed ${maxLen} characters`);
    err.statusCode = 400;
    throw err;
  }
  return stripped;
}

function validateRating(raw) {
  if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') {
    return null;
  }
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 5) {
    return null;
  }
  return num;
}

function formatReview(doc, fallbackReviewer = null) {
  if (!doc) return null;
  const plain =
    typeof doc.toObject === 'function'
      ? doc.toObject()
      : doc._doc
      ? { ...doc._doc }
      : { ...doc };

  const reviewerObj =
    plain.reviewer && typeof plain.reviewer === 'object' && plain.reviewer._id
      ? plain.reviewer
      : fallbackReviewer;

  const reviewerId =
    reviewerObj?._id || (typeof plain.reviewer === 'string' ? plain.reviewer : plain.reviewer);

  return {
    _id: plain._id,
    property: plain.property,
    owner: plain.owner?._id || plain.owner,
    rating: plain.rating,
    comment: plain.comment,
    ownerReply: plain.ownerReply?.text
      ? {
          text: plain.ownerReply.text,
          repliedAt: plain.ownerReply.repliedAt || null
        }
      : null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    reviewer: {
      _id: reviewerId,
      firstName: getFirstName(reviewerObj?.name)
    }
  };
}

async function recalculatePropertyRating(propertyId) {
  const propObjId = mongoose.Types.ObjectId.isValid(propertyId)
    ? new mongoose.Types.ObjectId(propertyId)
    : propertyId;

  const stats = await Review.aggregate([
    { $match: { property: propObjId } },
    { $group: { _id: '$property', avg: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);

  const count = Number(stats?.[0]?.count || 0);
  const rawAvg = Number(stats?.[0]?.avg || 0);
  const ratingAverage = count > 0 ? Math.round(rawAvg * 10) / 10 : 0;

  await Property.findByIdAndUpdate(propertyId, {
    ratingAverage,
    ratingCount: count
  });

  return { ratingAverage, ratingCount: count };
}

// Public: paginated reviews for a property + distribution & summary
exports.getPropertyReviews = async (req, res, next) => {
  try {
    const propertyId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Invalid property ID' });
    }

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });

    const docs = await Review.find({ property: propertyId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('reviewer', 'name');

    const propObjId = new mongoose.Types.ObjectId(propertyId);
    const grouped = await Review.aggregate([
      { $match: { property: propObjId } },
      { $group: { _id: '$rating', count: { $sum: 1 } } }
    ]);

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingCount = 0;
    let ratingSum = 0;
    for (const bucket of grouped || []) {
      const star = Number(bucket._id);
      const count = Number(bucket.count || 0);
      if (star >= 1 && star <= 5) {
        distribution[star] = count;
        ratingCount += count;
        ratingSum += star * count;
      }
    }

    const ratingAverage = ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0;
    const reviews = (docs || []).map((doc) => formatReview(doc));

    res.status(200).json({
      success: true,
      count: reviews.length,
      data: {
        reviews,
        summary: {
          ratingAverage,
          ratingCount,
          distribution
        },
        pagination: buildPaginationMeta({ page, limit, total: ratingCount })
      }
    });
  } catch (error) {
    next(error);
  }
};

// Protected: server decides whether the current user may review a property
exports.checkEligibility = async (req, res, next) => {
  try {
    const propertyId = req.query.property || req.query.propertyId;
    if (!propertyId || !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Valid property ID is required' });
    }

    const property = await Property.findById(propertyId).select('owner');
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const ownerId = property.owner?._id?.toString() || property.owner?.toString();
    if (ownerId && ownerId === req.user._id.toString()) {
      return res.status(200).json({
        success: true,
        data: { eligible: false, reason: 'own_property', existingReview: null }
      });
    }

    const existingReviewDoc = await Review.findOne({
      property: propertyId,
      reviewer: req.user._id
    }).populate('reviewer', 'name');

    if (existingReviewDoc) {
      return res.status(200).json({
        success: true,
        data: {
          eligible: false,
          reason: 'already_reviewed',
          existingReview: formatReview(existingReviewDoc, req.user)
        }
      });
    }

    const approvedBooking = await Booking.findOne({
      property: propertyId,
      renter: req.user._id,
      status: 'approved'
    });

    if (!approvedBooking) {
      return res.status(200).json({
        success: true,
        data: { eligible: false, reason: 'no_approved_booking', existingReview: null }
      });
    }

    res.status(200).json({
      success: true,
      data: { eligible: true, reason: 'eligible', existingReview: null }
    });
  } catch (error) {
    next(error);
  }
};

// Protected: create verified review (approved booking required, 1 per renter per property)
exports.createReview = async (req, res, next) => {
  try {
    const propertyId = req.body.propertyId || req.body.property;
    if (!propertyId || !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Valid property ID is required' });
    }

    const rating = validateRating(req.body.rating);
    if (rating === null) {
      return res.status(400).json({
        success: false,
        message: 'Rating must be an integer between 1 and 5'
      });
    }

    const cleanComment = sanitizeTextField(req.body.comment, 'Review comment', 1000);

    const property = await Property.findById(propertyId).populate('owner', 'name email');
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const ownerId = property.owner?._id?.toString() || property.owner?.toString();
    if (!ownerId) {
      return res.status(400).json({ success: false, message: 'Property owner not found' });
    }

    if (ownerId === req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Property owners cannot review their own property'
      });
    }

    const approvedBooking = await Booking.findOne({
      property: propertyId,
      renter: req.user._id,
      status: 'approved'
    });
    if (!approvedBooking) {
      return res.status(403).json({
        success: false,
        message: 'Only renters with an approved booking for this property can submit a review'
      });
    }

    const existing = await Review.findOne({
      property: propertyId,
      reviewer: req.user._id
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'You have already reviewed this property'
      });
    }

    const review = await Review.create({
      property: propertyId,
      reviewer: req.user._id,
      owner: ownerId,
      rating,
      comment: cleanComment
    });

    const { ratingAverage, ratingCount } = await recalculatePropertyRating(propertyId);

    const reviewerFirst = getFirstName(req.user.name);
    if (property.owner) {
      const emailHtml = generateEmailTemplate({
        title: 'New Verified Review Posted',
        contentHtml: `
          <p>Hello <strong>${escapeHtml(property.owner.name)}</strong>,</p>
          <p><strong>${escapeHtml(reviewerFirst)}</strong> left a verified ${rating}-star review on your property:</p>
          <div class="info-box">
            <p style="margin: 0 0 8px; color: #ffffff; font-weight: bold; font-size: 15px;">${escapeHtml(property.title)}</p>
            <p style="margin: 0 0 6px;">⭐ <strong>Rating:</strong> ${rating} / 5</p>
            <p style="margin: 0;">"${escapeHtml(cleanComment)}"</p>
          </div>
          <p>You can post an official reply from the property page.</p>
        `,
        actionUrl: `${config.clientUrl}/properties/${propertyId}`,
        actionText: 'View & Reply to Review'
      });

      await notifyUser({
        userId: property.owner._id || ownerId,
        userEmail: property.owner.email,
        userName: property.owner.name,
        text: `${reviewerFirst} left a ${rating}-star review on "${property.title}".`,
        type: 'system',
        io: req.io,
        emailSubject: `⭐ New ${rating}-Star Review on "${property.title}"`,
        emailHtml
      });
    }

    res.status(201).json({
      success: true,
      data: {
        review: formatReview(review, req.user),
        ratingAverage,
        ratingCount
      }
    });
  } catch (error) {
    next(error);
  }
};

// Protected: reviewer may edit own review within 7 days of creation
exports.updateReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(id).populate('reviewer', 'name');
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    const reviewerId = review.reviewer?._id?.toString() || review.reviewer?.toString();
    if (reviewerId !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to edit this review' });
    }

    const createdMs = review.createdAt ? new Date(review.createdAt).getTime() : NaN;
    if (Number.isFinite(createdMs) && Date.now() - createdMs > EDIT_WINDOW_MS) {
      return res.status(403).json({
        success: false,
        message: 'Reviews can only be edited within 7 days of posting'
      });
    }

    const hasRating = req.body.rating !== undefined;
    const hasComment = req.body.comment !== undefined;
    if (!hasRating && !hasComment) {
      return res.status(400).json({
        success: false,
        message: 'Provide rating or comment to update'
      });
    }

    if (hasRating) {
      const rating = validateRating(req.body.rating);
      if (rating === null) {
        return res.status(400).json({
          success: false,
          message: 'Rating must be an integer between 1 and 5'
        });
      }
      review.rating = rating;
    }

    if (hasComment) {
      review.comment = sanitizeTextField(req.body.comment, 'Review comment', 1000);
    }

    await review.save();
    const { ratingAverage, ratingCount } = await recalculatePropertyRating(review.property);

    res.status(200).json({
      success: true,
      data: {
        review: formatReview(review, req.user),
        ratingAverage,
        ratingCount
      }
    });
  } catch (error) {
    next(error);
  }
};

// Protected: owner of the reviewed property may reply once
exports.replyToReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(id).populate('reviewer', 'name');
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    const ownerId = review.owner?._id?.toString() || review.owner?.toString();
    if (ownerId !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Only the property owner can reply to this review'
      });
    }

    if (review.ownerReply && review.ownerReply.text) {
      return res.status(409).json({
        success: false,
        message: 'You have already replied to this review'
      });
    }

    const rawReply = req.body.text !== undefined ? req.body.text : req.body.reply;
    const cleanReply = sanitizeTextField(rawReply, 'Reply', 1000);

    review.ownerReply = {
      text: cleanReply,
      repliedAt: new Date()
    };
    await review.save();

    res.status(200).json({
      success: true,
      data: { review: formatReview(review) }
    });
  } catch (error) {
    next(error);
  }
};

// Protected: reviewer may delete own review, or admin may remove any review
exports.deleteReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    const reviewerId = review.reviewer?._id?.toString() || review.reviewer?.toString();
    const isReviewer = reviewerId === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isReviewer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this review'
      });
    }

    await Review.findByIdAndDelete(id);
    const { ratingAverage, ratingCount } = await recalculatePropertyRating(review.property);

    res.status(200).json({
      success: true,
      message: 'Review deleted successfully',
      data: { ratingAverage, ratingCount }
    });
  } catch (error) {
    next(error);
  }
};
