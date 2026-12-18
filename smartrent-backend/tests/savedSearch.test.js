const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/SavedProperty');
jest.mock('../models/SavedSearch');
jest.mock('../utils/sendEmail', () => jest.fn().mockResolvedValue({ success: true }));
jest.mock('../utils/notifyUser', () => {
  const actual = jest.requireActual('../utils/notifyUser');
  return {
    ...actual,
    notifyUser: jest.fn().mockResolvedValue(null)
  };
});

const User = require('../models/User');
const Property = require('../models/Property');
const SavedProperty = require('../models/SavedProperty');
const SavedSearch = require('../models/SavedSearch');
const sendEmail = require('../utils/sendEmail');
const { notifyUser } = require('../utils/notifyUser');
const { savedSearchWriteRateLimiter } = require('../middlewares/rateLimiter');
const {
  buildSavedSearchPropertyQuery,
  runSavedSearchAlerts,
  notifyPriceDrops
} = require('../services/alertService');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const USER_A = '507f1f77bcf86cd799439811';
const USER_B = '507f1f77bcf86cd799439812';
const SEARCH_ID = '507f1f77bcf86cd799439821';
const PROP_ID = '507f1f77bcf86cd799439831';

describe('Feature A: Saved Searches & New-Listing / Price-Drop Alerts', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    savedSearchWriteRateLimiter.reset();
    sendEmail.mockResolvedValue({ success: true });
    notifyUser.mockResolvedValue(null);
  });

  test('requires auth, enforces max 10 per user, and isolates ownership on PATCH/DELETE', async () => {
    const guestRes = await request(app).get('/api/saved-searches');
    expect(guestRes.statusCode).toBe(401);

    User.findById.mockResolvedValue({ _id: USER_A, role: 'renter', name: 'Ali' });
    const tokenA = generateToken(USER_A, 'renter');
    const tokenB = generateToken(USER_B, 'renter');

    // Enforce max 10 saved searches
    SavedSearch.countDocuments.mockResolvedValueOnce(10);
    const maxRes = await request(app)
      .post('/api/saved-searches')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '11th search', filters: { location: 'DHA' } });
    expect(maxRes.statusCode).toBe(400);
    expect(maxRes.body.message).toMatch(/at most 10/i);

    // Valid creation (allowlisted filters, strips extra keys, omits unsubscribeToken)
    SavedSearch.countDocuments.mockResolvedValueOnce(2);
    SavedSearch.create.mockImplementation(async (payload) => ({
      _id: SEARCH_ID,
      ...payload
    }));
    const createRes = await request(app)
      .post('/api/saved-searches')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Gulberg 2-Bed <script>',
        user: USER_B, // tampered owner ignored
        filters: {
          location: 'Gulberg',
          type: 'Apartment',
          maxPrice: 70000,
          bedrooms: 2,
          amenities: ['Parking', 'AC'],
          verified: true
        }
      });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.savedSearch.user).toBe(USER_A);
    expect(createRes.body.data.savedSearch.name).toBe('Gulberg 2-Bed');
    expect(createRes.body.data.savedSearch.unsubscribeToken).toBeUndefined();

    // User B cannot update or delete User A's saved search -> 403
    User.findById.mockResolvedValue({ _id: USER_B, role: 'renter', name: 'Bilal' });
    SavedSearch.findById.mockResolvedValue({ _id: SEARCH_ID, user: USER_A });
    const otherPatch = await request(app)
      .patch(`/api/saved-searches/${SEARCH_ID}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ active: false });
    expect(otherPatch.statusCode).toBe(403);

    const otherDel = await request(app)
      .delete(`/api/saved-searches/${SEARCH_ID}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherDel.statusCode).toBe(403);
  });

  test('unsubscribe token disables email alerts and write rate limiter returns 429', async () => {
    const searchDoc = {
      _id: SEARCH_ID,
      name: 'DHA Alert',
      notifyEmail: true,
      save: jest.fn().mockResolvedValue(true)
    };
    SavedSearch.findOne.mockResolvedValue(searchDoc);

    const unsubRes = await request(app).get('/api/saved-searches/unsubscribe/abcdef1234567890abcdef');
    expect(unsubRes.statusCode).toBe(200);
    expect(searchDoc.notifyEmail).toBe(false);
    expect(searchDoc.save).toHaveBeenCalledTimes(1);

    // Trigger rate limit (30 req/min max -> 31st returns 429)
    User.findById.mockResolvedValue({ _id: USER_A, role: 'renter', name: 'Ali' });
    SavedSearch.countDocuments.mockResolvedValue(0);
    SavedSearch.create.mockResolvedValue({ _id: SEARCH_ID, name: 'Test', filters: { location: 'DHA' } });
    const tokenA = generateToken(USER_A, 'renter');
    let lastStatus = 201;
    for (let i = 0; i < 31; i += 1) {
      const r = await request(app)
        .post('/api/saved-searches')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: `S${i}`, filters: { location: 'DHA' } });
      lastStatus = r.statusCode;
    }
    expect(lastStatus).toBe(429);
  });

  test('alert matching builds escaped query and batches multiple saved searches into 1 email per user', async () => {
    const since = new Date('2026-12-01T00:00:00.000Z');
    const query = buildSavedSearchPropertyQuery(
      {
        location: 'DHA[5]',
        type: 'House',
        minPrice: 40000,
        maxPrice: 120000,
        bedrooms: 3,
        amenities: ['Parking'],
        verified: true
      },
      since,
      USER_A
    );
    expect(query.location).toEqual({ $regex: 'DHA\\[5\\]', $options: 'i' });
    expect(query.propertyType).toBe('House');
    expect(query.price).toEqual({ $gte: 40000, $lte: 120000 });
    expect(query.bedrooms).toEqual({ $gte: 3 });
    expect(query.amenities).toEqual({ $all: ['Parking'] });
    expect(query.verified).toBe(true);
    expect(query.owner).toEqual({ $ne: USER_A });

    // Two active searches belonging to the SAME user match properties -> only ONE email sent
    SavedSearch.find.mockReturnValue(
      mockQuery([
        {
          _id: 's1',
          name: 'DHA Search',
          user: { _id: USER_A, name: 'Ali <b>', email: 'ali@test.com' },
          filters: { location: 'DHA' },
          notifyInApp: true,
          notifyEmail: true,
          lastCheckedAt: since,
          unsubscribeToken: 'tok1234567890abcdef'
        },
        {
          _id: 's2',
          name: 'Gulberg Search',
          user: { _id: USER_A, name: 'Ali <b>', email: 'ali@test.com' },
          filters: { location: 'Gulberg' },
          notifyInApp: true,
          notifyEmail: true,
          lastCheckedAt: since,
          unsubscribeToken: 'tok1234567890abcdef'
        }
      ])
    );

    Property.find
      .mockReturnValueOnce(
        mockQuery([
          { _id: 'p1', title: 'DHA Home <script>', location: 'DHA', price: 80000, propertyType: 'House' }
        ])
      )
      .mockReturnValueOnce(
        mockQuery([
          { _id: 'p2', title: 'Gulberg Flat', location: 'Gulberg', price: 50000, propertyType: 'Apartment' }
        ])
      );
    SavedSearch.updateMany.mockResolvedValue({ modifiedCount: 2 });

    const summary = await runSavedSearchAlerts(null);
    expect(summary).toEqual({
      searchesChecked: 2,
      usersNotified: 1,
      emailsSent: 1,
      totalMatches: 2
    });
    expect(notifyUser).toHaveBeenCalledTimes(2);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const emailArg = sendEmail.mock.calls[0][0];
    expect(emailArg.email).toBe('ali@test.com');
    expect(emailArg.html).toContain('&lt;script&gt;');
    expect(emailArg.html).toContain('/saved-searches?unsubscribe=tok1234567890abcdef');
  });

  test('notifyPriceDrops alerts users who saved a property when rent decreases', async () => {
    SavedProperty.find.mockReturnValue(
      mockQuery([
        { tenant: { _id: USER_A, name: 'Sara', email: 'sara@test.com' } },
        { tenant: { _id: USER_B, name: 'Owner Self', email: 'owner@test.com' } }
      ])
    );

    const notified = await notifyPriceDrops(
      { _id: PROP_ID, title: 'Johar House', location: 'Johar Town', owner: USER_B },
      70000,
      62000,
      null
    );
    expect(notified).toBe(1);
    expect(notifyUser).toHaveBeenCalledTimes(1);
    expect(notifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_A,
        text: expect.stringContaining('Price drop')
      })
    );
  });
});

