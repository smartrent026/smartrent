const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Booking');
jest.mock('../models/SavedProperty');
jest.mock('../models/Conversation');
jest.mock('../models/Message');
jest.mock('../models/Report');
jest.mock('../utils/notifyUser', () => {
  const actual = jest.requireActual('../utils/notifyUser');
  return {
    ...actual,
    notifyUser: jest.fn().mockResolvedValue(null)
  };
});

const User = require('../models/User');
const Property = require('../models/Property');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Report = require('../models/Report');
const { reportWriteRateLimiter } = require('../middlewares/rateLimiter');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439a01';
const OWNER_ID = '507f1f77bcf86cd799439a02';
const STRANGER_ID = '507f1f77bcf86cd799439a03';
const ADMIN_ID = '507f1f77bcf86cd799439a04';
const PROP_ID = '507f1f77bcf86cd799439b01';
const CONV_ID = '507f1f77bcf86cd799439c01';
const REPORT_ID = '507f1f77bcf86cd799439d01';

describe('Feature D: Chat Upgrade, Report Listing & Move-in Cost', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    reportWriteRateLimiter.reset();
  });

  test('Chat upgrade: createConversation attaches property, getUnreadCount sums unread counts, markRead checks membership', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Ali' });
    const renterToken = generateToken(RENTER_ID, 'renter');
    const strangerToken = generateToken(STRANGER_ID, 'renter');

    const createdConv = {
      _id: CONV_ID,
      tenant: RENTER_ID,
      landlord: OWNER_ID,
      property: { _id: PROP_ID, title: 'DHA Flat', price: 50000 },
      populate: jest.fn().mockResolvedValue(true)
    };
    Conversation.findOne.mockReturnValue(mockQuery(null));
    Conversation.create.mockResolvedValue(createdConv);

    const convRes = await request(app)
      .post('/api/messaging/conversations')
      .set('Authorization', `Bearer ${renterToken}`)
      .send({ landlordId: OWNER_ID, propertyId: PROP_ID });
    expect(convRes.statusCode).toBe(200);
    expect(Conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({ tenant: RENTER_ID, landlord: OWNER_ID, property: PROP_ID })
    );

    // Unread count sums tenant unread across user's conversations
    Conversation.find.mockReturnValue(
      mockQuery([
        { tenant: RENTER_ID, landlord: OWNER_ID, unreadCountTenant: 3, unreadCountLandlord: 1 },
        { tenant: OWNER_ID, landlord: RENTER_ID, unreadCountTenant: 5, unreadCountLandlord: 2 }
      ])
    );
    const unreadRes = await request(app)
      .get('/api/messaging/unread-count')
      .set('Authorization', `Bearer ${renterToken}`);
    expect(unreadRes.statusCode).toBe(200);
    expect(unreadRes.body.data.unreadCount).toBe(5);

    // Non-participant cannot mark read -> 403
    User.findById.mockResolvedValue({ _id: STRANGER_ID, role: 'renter', name: 'Stranger' });
    Conversation.findById.mockResolvedValue({ _id: CONV_ID, tenant: RENTER_ID, landlord: OWNER_ID });
    const badReadRes = await request(app)
      .patch(`/api/messaging/conversations/${CONV_ID}/read`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(badReadRes.statusCode).toBe(403);

    // Participant marks read -> 200 and updates readAt
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Ali' });
    Message.updateMany.mockResolvedValue({ modifiedCount: 2 });
    Conversation.findByIdAndUpdate.mockResolvedValue({});
    const okReadRes = await request(app)
      .patch(`/api/messaging/conversations/${CONV_ID}/read`)
      .set('Authorization', `Bearer ${renterToken}`);
    expect(okReadRes.statusCode).toBe(200);
    expect(Message.updateMany).toHaveBeenCalled();
  });

  test('Report listing: blocks guests (401), own listing (403), duplicate (409), rate limits (429), and restricts admin moderation', async () => {
    const guestRes = await request(app)
      .post('/api/reports')
      .send({ propertyId: PROP_ID, reason: 'Already Rented' });
    expect(guestRes.statusCode).toBe(401);

    // Owner reporting own property -> 403
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    Property.findById.mockReturnValue(mockQuery({ _id: PROP_ID, owner: OWNER_ID, title: 'My Place' }));
    const ownReport = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${generateToken(OWNER_ID, 'owner')}`)
      .send({ propertyId: PROP_ID, reason: 'Other' });
    expect(ownReport.statusCode).toBe(403);

    // Renter valid report -> 201, duplicate -> 409
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Renter' });
    const renterToken = generateToken(RENTER_ID, 'renter');
    Report.findOne.mockResolvedValueOnce(null);
    Report.create.mockImplementation(async (payload) => ({
      _id: REPORT_ID,
      ...payload,
      createdAt: new Date()
    }));
    const okReport = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${renterToken}`)
      .send({ propertyId: PROP_ID, reason: 'Already Rented', note: 'Owner confirmed rented' });
    expect(okReport.statusCode).toBe(201);

    Report.findOne.mockResolvedValueOnce({ _id: REPORT_ID });
    const dupReport = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${renterToken}`)
      .send({ propertyId: PROP_ID, reason: 'Already Rented' });
    expect(dupReport.statusCode).toBe(409);

    // Rate limit 429 (max 15/min -> 16th returns 429; 2 calls above already counted)
    let lastStatus = 409;
    for (let i = 0; i < 15; i += 1) {
      Report.findOne.mockResolvedValueOnce({ _id: REPORT_ID });
      const r = await request(app)
        .post('/api/reports')
        .set('Authorization', `Bearer ${renterToken}`)
        .send({ propertyId: PROP_ID, reason: 'Other' });
      lastStatus = r.statusCode;
    }
    expect(lastStatus).toBe(429);

    // Non-admin blocked from GET /api/admin/reports -> 403
    const nonAdminRes = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${renterToken}`);
    expect(nonAdminRes.statusCode).toBe(403);

    // Admin hide_listing sets Property isHidden: true and report status: 'action_taken'
    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin', name: 'Admin' });
    const reportDoc = {
      _id: REPORT_ID,
      reportType: 'Listing Report',
      reason: 'Suspected Fraud / Scam',
      status: 'open',
      property: { _id: PROP_ID, title: 'Scam Listing', owner: { _id: OWNER_ID, name: 'Owner', email: 'o@test.com' } },
      save: jest.fn().mockResolvedValue(true)
    };
    Report.findById.mockReturnValue(mockQuery(reportDoc));
    Property.findByIdAndUpdate.mockResolvedValue({});

    const adminHideRes = await request(app)
      .patch(`/api/admin/reports/${REPORT_ID}`)
      .set('Authorization', `Bearer ${generateToken(ADMIN_ID, 'admin')}`)
      .send({ action: 'hide_listing' });
    expect(adminHideRes.statusCode).toBe(200);
    expect(Property.findByIdAndUpdate).toHaveBeenCalledWith(PROP_ID, {
      isHidden: true,
      status: 'Rented'
    });
    expect(reportDoc.status).toBe('action_taken');
  });

  test('Move-in cost: securityDeposit is allowlisted and negative values return 400', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    const ownerToken = generateToken(OWNER_ID, 'owner');

    const badDepRes = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Test Home',
        description: 'Desc',
        price: 50000,
        location: 'Gulberg',
        securityDeposit: -5000
      });
    expect(badDepRes.statusCode).toBe(400);

    Property.create.mockImplementation(async (payload) => ({ _id: PROP_ID, ...payload }));
    const okDepRes = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Deposit Home',
        description: 'Desc',
        price: 50000,
        location: 'Gulberg',
        securityDeposit: 100000,
        isHidden: true // disallowed field ignored
      });
    expect(okDepRes.statusCode).toBe(201);
    const createdArg = Property.create.mock.calls[0][0];
    expect(createdArg.securityDeposit).toBe(100000);
    expect(createdArg.isHidden).toBeUndefined();
  });
});

