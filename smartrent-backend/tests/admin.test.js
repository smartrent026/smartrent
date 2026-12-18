const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Booking');
jest.mock('../models/SavedProperty');
jest.mock('../models/Report');
jest.mock('../models/Visit');
jest.mock('../models/Review');
jest.mock('../models/AuditLog');

const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const Report = require('../models/Report');
const Visit = require('../models/Visit');
const Review = require('../models/Review');
const AuditLog = require('../models/AuditLog');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const ADMIN_ID = '507f1f77bcf86cd799439099';
const RENTER_ID = '507f1f77bcf86cd799439010';

describe('Admin Management Module (TC-20 to TC-23)', () => {
  afterEach(() => jest.clearAllMocks());

  // TC-20: Administrator views registered users
  test('TC-20: admin can view the complete list of users', async () => {
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin' });
    User.find.mockReturnValue(
      mockQuery([
        { _id: 'u1', name: 'Ali Raza', role: 'renter' },
        { _id: 'u2', name: 'Hammad Haider', role: 'owner' }
      ])
    );

    const token = generateToken(ADMIN_ID, 'admin');
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.users.length).toBe(2);
  });

  // TC-21: Administrator monitors property listings
  test('TC-21: admin can see all active property listings', async () => {
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin' });
    Property.find.mockReturnValue(
      mockQuery([{ _doc: { _id: 'p1', title: 'Lahore Apartment', status: 'Available' } }])
    );

    const res = await request(app).get('/api/properties');

    expect(res.statusCode).toBe(200);
    expect(res.body.data.properties.length).toBe(1);
  });

  // TC-22: Administrator generates system reports
  test('TC-22: system report computes real revenue from approved bookings (BIZ-02)', async () => {
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin' });
    User.countDocuments.mockResolvedValue(10);
    Property.countDocuments.mockResolvedValue(5);
    Booking.countDocuments.mockResolvedValue(8);
    Booking.find.mockResolvedValue([{ totalPrice: 50000 }, { totalPrice: 25000 }]);
    Report.create.mockImplementation(async (doc) => ({ _id: 'r1', ...doc }));

    const token = generateToken(ADMIN_ID, 'admin');
    const res = await request(app)
      .post('/api/admin/reports')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.report.metrics.totalUsers).toBe(10);
    expect(res.body.data.report.metrics.totalRevenue).toBe(75000);
  });

  // TC-23: Unauthorized user attempts to access admin panel
  test('TC-23: non-admin user is denied access to the admin panel', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });

    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('TC-23b: request with no token at all is rejected', async () => {
    const res = await request(app).get('/api/admin/users');
    expect(res.statusCode).toBe(401);
  });

  test('BIZ-03: admin cannot delete or demote themselves or the last admin', async () => {
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin' });
    User.countDocuments.mockResolvedValue(1);
    const token = generateToken(ADMIN_ID, 'admin');

    const selfDel = await request(app)
      .delete(`/api/admin/users/${ADMIN_ID}`)
      .set('Authorization', `Bearer ${token}`);
    expect(selfDel.statusCode).toBe(400);

    const selfDemote = await request(app)
      .patch(`/api/admin/users/${ADMIN_ID}/role`)
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'renter' });
    expect(selfDemote.statusCode).toBe(400);

    const otherAdminId = '507f1f77bcf86cd799439088';
    const lastAdminDemote = await request(app)
      .patch(`/api/admin/users/${otherAdminId}/role`)
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'owner' });
    expect(lastAdminDemote.statusCode).toBe(400);
  });

  test('FEATURE-A: admin can verify/unverify a property with audit log; non-admins and guests are rejected', async () => {
    const propId = '507f1f77bcf86cd799439055';
    const ownerId = '507f1f77bcf86cd799439012';

    // Guest blocked (401)
    const guestRes = await request(app).patch(`/api/admin/properties/${propId}/verify`).send({ verified: true });
    expect(guestRes.statusCode).toBe(401);

    // Non-admin (renter) blocked (403)
    User.findById.mockResolvedValueOnce({ _id: RENTER_ID, role: 'renter' });
    const renterRes = await request(app)
      .patch(`/api/admin/properties/${propId}/verify`)
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`)
      .send({ verified: true });
    expect(renterRes.statusCode).toBe(403);

    // Non-admin (owner) blocked (403)
    User.findById.mockResolvedValueOnce({ _id: ownerId, role: 'owner' });
    const ownerRes = await request(app)
      .patch(`/api/admin/properties/${propId}/verify`)
      .set('Authorization', `Bearer ${generateToken(ownerId, 'owner')}`)
      .send({ verified: true });
    expect(ownerRes.statusCode).toBe(403);

    // Admin invalid ObjectId (400)
    User.findById.mockResolvedValueOnce({ _id: ADMIN_ID, role: 'admin' });
    const badIdRes = await request(app)
      .patch('/api/admin/properties/not-an-id/verify')
      .set('Authorization', `Bearer ${generateToken(ADMIN_ID, 'admin')}`)
      .send({ verified: true });
    expect(badIdRes.statusCode).toBe(400);

    // Admin verifies property (200)
    User.findById.mockResolvedValueOnce({ _id: ADMIN_ID, role: 'admin' });
    const mockPropertyDoc = {
      _id: propId,
      title: 'Test Villa',
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
      verificationLog: [],
      save: jest.fn().mockResolvedValue(true)
    };
    Property.findById.mockResolvedValueOnce(mockPropertyDoc);

    const adminRes = await request(app)
      .patch(`/api/admin/properties/${propId}/verify`)
      .set('Authorization', `Bearer ${generateToken(ADMIN_ID, 'admin')}`)
      .send({ verified: true });

    expect(adminRes.statusCode).toBe(200);
    expect(adminRes.body.success).toBe(true);
    expect(mockPropertyDoc.verified).toBe(true);
    expect(mockPropertyDoc.verifiedBy).toBe(ADMIN_ID);
    expect(mockPropertyDoc.verifiedAt).toBeInstanceOf(Date);
    expect(mockPropertyDoc.verificationLog).toHaveLength(1);
    expect(mockPropertyDoc.verificationLog[0].action).toBe('verified');
    expect(mockPropertyDoc.save).toHaveBeenCalledTimes(1);
  });

  test('ADMIN-UPGRADE: analytics, activity, visits, reviews, suspend, and system-health endpoints work and block non-admins', async () => {
    // Non-admin rejected on new endpoints
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });
    const renterToken = generateToken(RENTER_ID, 'renter');
    for (const path of ['/api/admin/analytics', '/api/admin/activity', '/api/admin/visits', '/api/admin/reviews', '/api/admin/system-health']) {
      const denied = await request(app).get(path).set('Authorization', `Bearer ${renterToken}`);
      expect(denied.statusCode).toBe(403);
    }

    // Admin token
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin' });
    const adminToken = generateToken(ADMIN_ID, 'admin');

    // Analytics
    Property.aggregate.mockResolvedValueOnce([
      {
        area_0: [{ _id: null, count: 5, avgRent: 120000 }],
        area_1: [{ _id: null, count: 3, avgRent: 90000 }],
        area_2: [],
        area_3: [],
        area_4: [],
        area_5: [],
        verification: [
          { _id: 'verified', count: 4 },
          { _id: 'unverified', count: 4 }
        ]
      }
    ]);
    User.aggregate
      .mockResolvedValueOnce([
        { _id: 'renter', count: 10 },
        { _id: 'owner', count: 4 }
      ])
      .mockResolvedValueOnce([{ _id: new Date().toISOString().slice(0, 10), count: 2 }]);
    Booking.aggregate.mockResolvedValueOnce([
      { _id: 'pending', count: 3 },
      { _id: 'approved', count: 5 },
      { _id: 'rejected', count: 1 }
    ]);

    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyticsRes.statusCode).toBe(200);
    expect(analyticsRes.body.data.usersByRole.renter).toBe(10);
    expect(analyticsRes.body.data.propertiesVerification).toEqual({ verified: 4, unverified: 4 });
    expect(analyticsRes.body.data.bookingsByStatus).toEqual({ pending: 3, approved: 5, rejected: 1 });
    expect(analyticsRes.body.data.signupsLast30Days).toHaveLength(30);

    // Activity feed
    const now = new Date();
    AuditLog.find.mockReturnValueOnce(
      mockQuery([
        { _id: 'a1', action: 'verify_property', admin: { name: 'Sys Admin' }, targetType: 'property', targetId: 'p1', targetLabel: 'DHA House', createdAt: now }
      ])
    );
    User.find.mockReturnValueOnce(mockQuery([{ _id: 'u9', name: 'Sara', role: 'renter', createdAt: now }]));
    Property.find.mockReturnValueOnce(mockQuery([]));
    Booking.find.mockReturnValueOnce(mockQuery([]));
    Visit.find.mockReturnValueOnce(mockQuery([]));

    const actRes = await request(app)
      .get('/api/admin/activity')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(actRes.statusCode).toBe(200);
    expect(actRes.body.data.events.length).toBeGreaterThanOrEqual(2);

    // Visits
    Visit.find.mockReturnValueOnce(mockQuery([{ _id: 'v1', status: 'pending', type: 'in-person' }]));
    Visit.countDocuments.mockResolvedValueOnce(1);
    const visitsRes = await request(app)
      .get('/api/admin/visits')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(visitsRes.statusCode).toBe(200);
    expect(visitsRes.body.data.visits).toHaveLength(1);

    // Reviews
    Review.find.mockReturnValueOnce(mockQuery([{ _id: 'rev1', rating: 5, comment: 'Great place' }]));
    Review.countDocuments.mockResolvedValueOnce(1);
    const reviewsRes = await request(app)
      .get('/api/admin/reviews')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reviewsRes.statusCode).toBe(200);
    expect(reviewsRes.body.data.reviews).toHaveLength(1);

    // Suspend: block self-suspend, allow suspending renter
    const selfSus = await request(app)
      .patch(`/api/admin/users/${ADMIN_ID}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isSuspended: true });
    expect(selfSus.statusCode).toBe(400);

    User.findById
      .mockResolvedValueOnce({ _id: ADMIN_ID, role: 'admin' })
      .mockResolvedValueOnce({ _id: RENTER_ID, name: 'Ali', role: 'renter', isSuspended: false });
    User.findByIdAndUpdate.mockReturnValueOnce(
      mockQuery({ _id: RENTER_ID, name: 'Ali', role: 'renter', isSuspended: true })
    );
    const susRes = await request(app)
      .patch(`/api/admin/users/${RENTER_ID}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isSuspended: true });
    expect(susRes.statusCode).toBe(200);
    expect(susRes.body.data.user.isSuspended).toBe(true);

    // System health
    const healthRes = await request(app)
      .get('/api/admin/system-health')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.body.data).toHaveProperty('dbState');
    expect(healthRes.body.data).toHaveProperty('aiMetrics');
  });
});
