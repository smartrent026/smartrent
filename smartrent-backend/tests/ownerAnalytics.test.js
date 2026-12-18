const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/SavedProperty');
jest.mock('../models/Booking');
jest.mock('../models/Visit');
jest.mock('../models/Review');

const User = require('../models/User');
const Property = require('../models/Property');
const SavedProperty = require('../models/SavedProperty');
const Booking = require('../models/Booking');
const Visit = require('../models/Visit');
const Review = require('../models/Review');
const { ownerWriteRateLimiter } = require('../middlewares/rateLimiter');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const OWNER_A_ID = '507f1f77bcf86cd799439611';
const OWNER_B_ID = '507f1f77bcf86cd799439612';
const RENTER_ID = '507f1f77bcf86cd799439613';
const PROP_1_ID = '507f1f77bcf86cd799439621';
const PROP_2_ID = '507f1f77bcf86cd799439622';

describe('Owner Analytics & Status Toggle (/api/owner/analytics, PATCH /api/properties/:id/status)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    ownerWriteRateLimiter.reset();
  });

  test('GET /api/owner/analytics blocks guests (401), renters (403), and scopes strictly to logged-in owner', async () => {
    const guestRes = await request(app).get('/api/owner/analytics');
    expect(guestRes.statusCode).toBe(401);

    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Renter' });
    const renterRes = await request(app)
      .get('/api/owner/analytics')
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`);
    expect(renterRes.statusCode).toBe(403);

    // Owner B passing ?owner=<OWNER_A_ID> still queries ONLY Owner B's listings
    User.findById.mockResolvedValue({ _id: OWNER_B_ID, role: 'owner', name: 'Owner B' });
    Property.find.mockReturnValue(mockQuery([]));
    const ownerBRes = await request(app)
      .get(`/api/owner/analytics?owner=${OWNER_A_ID}`)
      .set('Authorization', `Bearer ${generateToken(OWNER_B_ID, 'owner')}`);
    expect(ownerBRes.statusCode).toBe(200);
    expect(Property.find).toHaveBeenCalledWith({ owner: OWNER_B_ID });
    expect(ownerBRes.body.data.listings).toEqual([]);
    expect(ownerBRes.body.data.totals.totalListings).toBe(0);
  });

  test('GET /api/owner/analytics aggregates per-listing metrics, totals, honest viewsNote, and 30-day booking trend', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_A_ID, role: 'owner', name: 'Owner A' });
    Property.find.mockReturnValue(
      mockQuery([
        {
          _doc: {
            _id: PROP_1_ID,
            title: 'DHA Phase 5 Villa',
            location: 'DHA Phase 5, Lahore',
            propertyType: 'Villa',
            price: 150000,
            status: 'Available',
            verified: true,
            images: ['v1.jpg'],
            viewsCount: 42
          }
        },
        {
          _doc: {
            _id: PROP_2_ID,
            title: 'Gulberg Studio',
            location: 'Gulberg III, Lahore',
            propertyType: 'Studio',
            price: 35000,
            status: 'Rented',
            verified: false,
            images: [],
            viewsCount: 18
          }
        }
      ])
    );

    SavedProperty.aggregate.mockResolvedValue([
      { _id: PROP_1_ID, count: 7 },
      { _id: PROP_2_ID, count: 2 }
    ]);
    const todayKey = new Date().toISOString().slice(0, 10);
    Booking.aggregate
      .mockResolvedValueOnce([
        {
          _id: PROP_1_ID,
          pendingCount: 3,
          approvedCount: 1,
          activeApprovedCount: 1,
          approvedRevenue: 150000
        },
        {
          _id: PROP_2_ID,
          pendingCount: 0,
          approvedCount: 2,
          activeApprovedCount: 0,
          approvedRevenue: 70000
        }
      ])
      .mockResolvedValueOnce([{ _id: todayKey, requests: 2, approved: 1 }]);
    Visit.aggregate.mockResolvedValue([{ _id: PROP_1_ID, count: 4 }]);
    Review.aggregate.mockResolvedValue([{ _id: PROP_1_ID, avg: 4.5, count: 2 }]);

    const res = await request(app)
      .get('/api/owner/analytics')
      .set('Authorization', `Bearer ${generateToken(OWNER_A_ID, 'owner')}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    const { listings, totals, trend } = res.body.data;
    expect(listings).toHaveLength(2);
    expect(listings[0]).toMatchObject({
      _id: PROP_1_ID,
      viewsCount: 42,
      savesCount: 7,
      pendingBookingsCount: 3,
      approvedBookingsCount: 1,
      activeApprovedBookingsCount: 1,
      approvedRevenue: 150000,
      visitsRequestedCount: 4,
      ratingAverage: 4.5,
      ratingCount: 2
    });
    expect(totals).toEqual({
      totalListings: 2,
      availableListings: 1,
      rentedListings: 1,
      totalViews: 60,
      totalSaves: 9,
      pendingBookings: 3,
      approvedBookings: 3,
      approvedRevenue: 220000,
      visitsRequested: 4,
      averageRating: 4.5,
      totalReviews: 2
    });
    expect(trend.viewsHistoryAvailable).toBe(false);
    expect(trend.bookingsHistoryAvailable).toBe(true);
    expect(trend.bookings).toHaveLength(30);
    expect(trend.bookings[trend.bookings.length - 1]).toEqual({
      date: todayKey,
      requests: 2,
      approved: 1
    });
  });

  test('PATCH /api/properties/:id/status blocks other owners (403) and asks confirmation when active approved booking exists (409 -> 200)', async () => {
    const tokenOwnerA = generateToken(OWNER_A_ID, 'owner');
    const tokenOwnerB = generateToken(OWNER_B_ID, 'owner');

    // Another owner cannot toggle status -> 403
    User.findById.mockResolvedValue({ _id: OWNER_B_ID, role: 'owner', name: 'Owner B' });
    Property.findById.mockResolvedValue({
      _id: PROP_1_ID,
      owner: OWNER_A_ID,
      status: 'Available'
    });
    const otherRes = await request(app)
      .patch(`/api/properties/${PROP_1_ID}/status`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .send({ status: 'Rented' });
    expect(otherRes.statusCode).toBe(403);

    // Invalid status -> 400
    User.findById.mockResolvedValue({ _id: OWNER_A_ID, role: 'owner', name: 'Owner A' });
    const badStatusRes = await request(app)
      .patch(`/api/properties/${PROP_1_ID}/status`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'Archived' });
    expect(badStatusRes.statusCode).toBe(400);

    // Setting Available when active approved booking exists returns 409 confirmation prompt
    const propDoc = {
      _id: PROP_1_ID,
      owner: OWNER_A_ID,
      status: 'Rented',
      save: jest.fn().mockResolvedValue(true)
    };
    Property.findById.mockResolvedValue(propDoc);
    Booking.countDocuments.mockResolvedValue(1);

    const warnRes = await request(app)
      .patch(`/api/properties/${PROP_1_ID}/status`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'Available' });
    expect(warnRes.statusCode).toBe(409);
    expect(warnRes.body.code).toBe('ACTIVE_APPROVED_BOOKING');
    expect(propDoc.save).not.toHaveBeenCalled();

    // Confirmed toggle succeeds -> 200
    const confirmRes = await request(app)
      .patch(`/api/properties/${PROP_1_ID}/status`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'Available', confirmActiveBooking: true });
    expect(confirmRes.statusCode).toBe(200);
    expect(confirmRes.body.data.property.status).toBe('Available');
    expect(propDoc.save).toHaveBeenCalledTimes(1);
  });
});

