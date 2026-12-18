const mongoose = require('mongoose');
const Property = require('../models/Property');
const SavedProperty = require('../models/SavedProperty');
const Booking = require('../models/Booking');
const Visit = require('../models/Visit');
const Review = require('../models/Review');

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_WINDOW_DAYS = 30;

function toPlainObject(doc) {
  if (!doc) return {};
  if (typeof doc.toObject === 'function') return doc.toObject();
  return doc._doc ? { ...doc._doc } : { ...doc };
}

function build30DayDateKeys(nowMs) {
  const keys = [];
  for (let i = TREND_WINDOW_DAYS - 1; i >= 0; i -= 1) {
    keys.push(new Date(nowMs - i * DAY_MS).toISOString().slice(0, 10));
  }
  return keys;
}

// Owner only: aggregate analytics across the authenticated owner's listings
exports.getOwnerAnalytics = async (req, res, next) => {
  try {
    const ownerId = req.user._id;
    const rawProperties = await Property.find({ owner: ownerId })
      .select('title location propertyType price status verified images viewsCount ratingAverage ratingCount createdAt')
      .sort({ createdAt: -1 });

    const properties = (rawProperties || []).map(toPlainObject);

    if (properties.length === 0) {
      return res.status(200).json({
        success: true,
        data: {
          listings: [],
          totals: {
            totalListings: 0,
            availableListings: 0,
            rentedListings: 0,
            totalViews: 0,
            totalSaves: 0,
            pendingBookings: 0,
            approvedBookings: 0,
            approvedRevenue: 0,
            visitsRequested: 0,
            averageRating: null,
            totalReviews: 0
          },
          trend: {
            windowDays: TREND_WINDOW_DAYS,
            viewsHistoryAvailable: false,
            viewsNote: 'Daily view history is not stored; cumulative view totals are shown.',
            bookingsHistoryAvailable: true,
            bookings: []
          }
        }
      });
    }

    const propertyIds = properties.map((p) =>
      mongoose.Types.ObjectId.isValid(p._id)
        ? new mongoose.Types.ObjectId(p._id)
        : p._id
    );

    const now = new Date();
    const nowMs = now.getTime();
    const thirtyDaysAgo = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
        (TREND_WINDOW_DAYS - 1) * DAY_MS
    );

    const [
      savesAgg,
      bookingsAgg,
      visitsAgg,
      reviewsAgg,
      bookingTrendAgg
    ] = await Promise.all([
      SavedProperty.aggregate([
        { $match: { property: { $in: propertyIds } } },
        { $group: { _id: '$property', count: { $sum: 1 } } }
      ]),
      Booking.aggregate([
        { $match: { property: { $in: propertyIds } } },
        {
          $group: {
            _id: '$property',
            pendingCount: {
              $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] }
            },
            approvedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] }
            },
            activeApprovedCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'approved'] },
                      { $gt: ['$endDate', now] }
                    ]
                  },
                  1,
                  0
                ]
              }
            },
            approvedRevenue: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'approved'] },
                  { $ifNull: ['$totalPrice', 0] },
                  0
                ]
              }
            }
          }
        }
      ]),
      Visit.aggregate([
        { $match: { property: { $in: propertyIds } } },
        { $group: { _id: '$property', count: { $sum: 1 } } }
      ]),
      Review.aggregate([
        { $match: { property: { $in: propertyIds } } },
        { $group: { _id: '$property', avg: { $avg: '$rating' }, count: { $sum: 1 } } }
      ]),
      Booking.aggregate([
        {
          $match: {
            property: { $in: propertyIds },
            createdAt: { $gte: thirtyDaysAgo }
          }
        },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            requests: { $sum: 1 },
            approved: {
              $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] }
            }
          }
        },
        { $sort: { _id: 1 } }
      ])
    ]);

    const savesMap = new Map((savesAgg || []).map((r) => [String(r._id), Number(r.count || 0)]));
    const bookingsMap = new Map((bookingsAgg || []).map((r) => [String(r._id), r]));
    const visitsMap = new Map((visitsAgg || []).map((r) => [String(r._id), Number(r.count || 0)]));
    const reviewsMap = new Map((reviewsAgg || []).map((r) => [String(r._id), r]));

    let availableListings = 0;
    let rentedListings = 0;
    let totalViews = 0;
    let totalSaves = 0;
    let pendingBookings = 0;
    let approvedBookings = 0;
    let approvedRevenue = 0;
    let visitsRequested = 0;
    let totalReviews = 0;
    let weightedRatingSum = 0;

    const listings = properties.map((prop) => {
      const id = String(prop._id);
      const viewsCount = Number(prop.viewsCount || 0);
      const savesCount = savesMap.get(id) || 0;
      const bStat = bookingsMap.get(id) || {};
      const pendingCount = Number(bStat.pendingCount || 0);
      const approvedCount = Number(bStat.approvedCount || 0);
      const activeApprovedBookingsCount = Number(bStat.activeApprovedCount || 0);
      const revenue = Number(bStat.approvedRevenue || 0);
      const visitsCount = visitsMap.get(id) || 0;
      const rStat = reviewsMap.get(id);
      const reviewCount = rStat ? Number(rStat.count || 0) : 0;
      const ratingAverage =
        reviewCount > 0 && Number.isFinite(Number(rStat.avg))
          ? Math.round(Number(rStat.avg) * 10) / 10
          : null;

      if (prop.status === 'Rented') rentedListings += 1;
      else availableListings += 1;

      totalViews += viewsCount;
      totalSaves += savesCount;
      pendingBookings += pendingCount;
      approvedBookings += approvedCount;
      approvedRevenue += revenue;
      visitsRequested += visitsCount;
      if (reviewCount > 0 && ratingAverage !== null) {
        totalReviews += reviewCount;
        weightedRatingSum += Number(rStat.avg) * reviewCount;
      }

      return {
        _id: prop._id,
        title: prop.title,
        location: prop.location,
        propertyType: prop.propertyType || 'Apartment',
        price: Number(prop.price || 0),
        status: prop.status || 'Available',
        verified: Boolean(prop.verified),
        image: Array.isArray(prop.images) && prop.images[0] ? prop.images[0] : '',
        viewsCount,
        savesCount,
        pendingBookingsCount: pendingCount,
        approvedBookingsCount: approvedCount,
        activeApprovedBookingsCount,
        approvedRevenue: revenue,
        visitsRequestedCount: visitsCount,
        ratingAverage,
        ratingCount: reviewCount,
        createdAt: prop.createdAt || null
      };
    });

    const trendMap = new Map(
      (bookingTrendAgg || []).map((row) => [
        String(row._id),
        {
          requests: Number(row.requests || 0),
          approved: Number(row.approved || 0)
        }
      ])
    );

    const bookingsTrend = build30DayDateKeys(nowMs).map((date) => {
      const entry = trendMap.get(date);
      return {
        date,
        requests: entry ? entry.requests : 0,
        approved: entry ? entry.approved : 0
      };
    });

    const averageRating =
      totalReviews > 0 ? Math.round((weightedRatingSum / totalReviews) * 10) / 10 : null;

    res.status(200).json({
      success: true,
      data: {
        listings,
        totals: {
          totalListings: listings.length,
          availableListings,
          rentedListings,
          totalViews,
          totalSaves,
          pendingBookings,
          approvedBookings,
          approvedRevenue,
          visitsRequested,
          averageRating,
          totalReviews
        },
        trend: {
          windowDays: TREND_WINDOW_DAYS,
          viewsHistoryAvailable: false,
          viewsNote: 'Daily view history is not stored; cumulative view totals are shown.',
          bookingsHistoryAvailable: true,
          bookings: bookingsTrend
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

