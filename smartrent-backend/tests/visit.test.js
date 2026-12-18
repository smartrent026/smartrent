const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Visit');
jest.mock('../utils/notifyUser', () => {
  const actual = jest.requireActual('../utils/notifyUser');
  return {
    ...actual,
    notifyUser: jest.fn().mockResolvedValue(null)
  };
});

const User = require('../models/User');
const Property = require('../models/Property');
const Visit = require('../models/Visit');
const { notifyUser } = require('../utils/notifyUser');
const { visitWriteRateLimiter } = require('../middlewares/rateLimiter');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439101';
const OWNER_ID = '507f1f77bcf86cd799439102';
const OTHER_ID = '507f1f77bcf86cd799439103';
const PROP_ID = '507f1f77bcf86cd799439201';
const VISIT_ID = '507f1f77bcf86cd799439301';

function futureYmd(daysAhead) {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

describe('Schedule a Visit API (/api/visits)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    visitWriteRateLimiter.reset();
  });

  test('POST /api/visits: renter schedules visit, owner derived server-side, notifications sent, no PII exposed', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Sara Khan', email: 'sara@test.com' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: PROP_ID,
        title: 'Gulberg Apartment <script>',
        location: 'Gulberg III, Lahore',
        price: 55000,
        propertyType: 'Apartment',
        images: ['img1.jpg'],
        owner: { _id: OWNER_ID, name: 'Tariq Mahmood', email: 'tariq@secret.com' }
      })
    );
    Visit.findOne.mockResolvedValue(null);
    Visit.create.mockImplementation(async (payload) => ({
      _id: VISIT_ID,
      ...payload,
      createdAt: new Date()
    }));

    const dateStr = futureYmd(3);
    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: PROP_ID,
        owner: OTHER_ID, // tampered owner must be ignored
        status: 'confirmed', // tampered status must be ignored
        date: dateStr,
        timeSlot: '11:00-12:00',
        type: 'video',
        note: '<b>Evening</b> works best'
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(Visit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        property: PROP_ID,
        renter: RENTER_ID,
        owner: OWNER_ID,
        status: 'pending',
        type: 'video',
        timeSlot: '11:00-12:00',
        note: 'Evening works best'
      })
    );
    expect(res.body.data.visit.owner).toEqual({ _id: OWNER_ID, name: 'Tariq Mahmood' });
    expect(res.body.data.visit.owner.email).toBeUndefined();
    expect(notifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER_ID,
        emailHtml: expect.stringContaining('&lt;script&gt;')
      })
    );
  });

  test('POST /api/visits: blocks unauthenticated users, owner role, and owner booking own property', async () => {
    const guestRes = await request(app).post('/api/visits').send({
      propertyId: PROP_ID,
      date: futureYmd(2),
      timeSlot: '10:00-11:00'
    });
    expect(guestRes.statusCode).toBe(401);

    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    const ownerRoleToken = generateToken(OWNER_ID, 'owner');
    const ownerRoleRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${ownerRoleToken}`)
      .send({
        propertyId: PROP_ID,
        date: futureYmd(2),
        timeSlot: '10:00-11:00'
      });
    expect(ownerRoleRes.statusCode).toBe(403);

    // Even if user holds renter role, owning that property must return 403
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'renter', name: 'Owner' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: PROP_ID,
        title: 'Own Flat',
        owner: { _id: OWNER_ID, name: 'Owner', email: 'own@test.com' }
      })
    );
    const ownPropToken = generateToken(OWNER_ID, 'renter');
    const ownPropRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${ownPropToken}`)
      .send({
        propertyId: PROP_ID,
        date: futureYmd(2),
        timeSlot: '10:00-11:00'
      });
    expect(ownPropRes.statusCode).toBe(403);
  });

  test('POST /api/visits: validates date window (future <= 30d), allowed slots, and rejects slot conflicts / duplicate pending', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Sara' });
    const token = generateToken(RENTER_ID, 'renter');

    const pastRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, date: futureYmd(-1), timeSlot: '10:00-11:00' });
    expect(pastRes.statusCode).toBe(400);

    const farRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, date: futureYmd(35), timeSlot: '10:00-11:00' });
    expect(farRes.statusCode).toBe(400);

    const badSlotRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, date: futureYmd(3), timeSlot: '22:00-23:00' });
    expect(badSlotRes.statusCode).toBe(400);

    Property.findById.mockReturnValue(
      mockQuery({
        _id: PROP_ID,
        title: 'DHA House',
        owner: { _id: OWNER_ID, name: 'Owner', email: 'o@test.com' }
      })
    );
    // First Visit.findOne checks confirmed slot conflict
    Visit.findOne.mockResolvedValueOnce({ _id: 'existing-confirmed', status: 'confirmed' });
    const conflictRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, date: futureYmd(3), timeSlot: '10:00-11:00' });
    expect(conflictRes.statusCode).toBe(409);

    // Next: no slot conflict, but duplicate pending visit exists for same renter+property
    Visit.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: 'existing-pending', status: 'pending' });
    const dupRes = await request(app)
      .post('/api/visits')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, date: futureYmd(4), timeSlot: '14:00-15:00' });
    expect(dupRes.statusCode).toBe(409);
  });

  test('GET /api/visits/slots and GET /api/visits return slots and paginated participant visits', async () => {
    const day = futureYmd(5);
    Property.findById.mockReturnValue(mockQuery({ _id: PROP_ID, owner: OWNER_ID }));
    Visit.find.mockReturnValueOnce(mockQuery([{ timeSlot: '10:00-11:00' }, { timeSlot: '15:00-16:00' }]));

    const slotsRes = await request(app).get(`/api/visits/slots?property=${PROP_ID}&date=${day}`);
    expect(slotsRes.statusCode).toBe(200);
    expect(slotsRes.body.data.takenSlots).toEqual(['10:00-11:00', '15:00-16:00']);

    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Sara' });
    Visit.find.mockReturnValueOnce(
      mockQuery([
        {
          _doc: {
            _id: VISIT_ID,
            property: { _id: PROP_ID, title: 'House 1' },
            renter: { _id: RENTER_ID, name: 'Sara' },
            owner: { _id: OWNER_ID, name: 'Tariq' },
            timeSlot: '10:00-11:00',
            status: 'pending'
          }
        }
      ])
    );
    Visit.countDocuments.mockResolvedValue(1);

    const listRes = await request(app)
      .get('/api/visits?page=1&limit=12')
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.visits).toHaveLength(1);
    expect(Visit.find).toHaveBeenCalledWith({
      $or: [{ renter: RENTER_ID }, { owner: RENTER_ID }]
    });
  });

  test('PATCH /api/visits/:id enforces participant ownership, role permissions, reschedule flow, and confirm slot conflict', async () => {
    const makeVisitDoc = (overrides = {}) => ({
      _id: VISIT_ID,
      property: { _id: PROP_ID, title: 'DHA Villa', location: 'DHA Phase 5' },
      renter: { _id: RENTER_ID, name: 'Sara', email: 'sara@test.com' },
      owner: { _id: OWNER_ID, name: 'Tariq', email: 'tariq@test.com' },
      date: new Date(`${futureYmd(4)}T00:00:00.000Z`),
      timeSlot: '10:00-11:00',
      type: 'in-person',
      status: 'pending',
      rescheduleProposal: null,
      save: jest.fn().mockResolvedValue(true),
      ...overrides
    });

    // Non-participant gets 403
    User.findById.mockResolvedValue({ _id: OTHER_ID, role: 'renter', name: 'Intruder' });
    Visit.findById.mockReturnValue(mockQuery(makeVisitDoc()));
    const nonParticipantRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(OTHER_ID, 'renter')}`)
      .send({ action: 'cancel' });
    expect(nonParticipantRes.statusCode).toBe(403);

    // Renter cannot confirm (owner-only action) -> 403
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Sara' });
    Visit.findById.mockReturnValue(mockQuery(makeVisitDoc()));
    const renterConfirmRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`)
      .send({ action: 'confirm' });
    expect(renterConfirmRes.statusCode).toBe(403);

    // Owner confirm fails 409 when slot already confirmed for another visit
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Tariq' });
    Visit.findById.mockReturnValue(mockQuery(makeVisitDoc()));
    Visit.findOne.mockResolvedValueOnce({ _id: 'other-visit', status: 'confirmed' });
    const confirmConflictRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(OWNER_ID, 'owner')}`)
      .send({ action: 'confirm' });
    expect(confirmConflictRes.statusCode).toBe(409);

    // Owner proposes new time -> rescheduled (200)
    const rescheduleDoc = makeVisitDoc({ status: 'pending' });
    Visit.findById.mockReturnValue(mockQuery(rescheduleDoc));
    Visit.findOne.mockResolvedValueOnce(null);
    const newDay = futureYmd(7);
    const rescheduleRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(OWNER_ID, 'owner')}`)
      .send({ action: 'reschedule', date: newDay, timeSlot: '16:00-17:00', note: 'Prefer afternoon' });
    expect(rescheduleRes.statusCode).toBe(200);
    expect(rescheduleRes.body.data.visit.status).toBe('rescheduled');
    expect(rescheduleDoc.rescheduleProposal.timeSlot).toBe('16:00-17:00');

    // Renter accepts proposal -> confirmed (200)
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Sara' });
    const acceptDoc = makeVisitDoc({
      status: 'rescheduled',
      rescheduleProposal: {
        date: new Date(`${newDay}T00:00:00.000Z`),
        timeSlot: '16:00-17:00',
        note: 'Prefer afternoon'
      }
    });
    Visit.findById.mockReturnValue(mockQuery(acceptDoc));
    Visit.findOne.mockResolvedValueOnce(null);
    const acceptRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`)
      .send({ action: 'accept_reschedule' });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.body.data.visit.status).toBe('confirmed');
    expect(acceptRes.body.data.visit.timeSlot).toBe('16:00-17:00');

    // Renter cancels -> cancelled (200)
    const cancelDoc = makeVisitDoc({ status: 'confirmed' });
    Visit.findById.mockReturnValue(mockQuery(cancelDoc));
    const cancelRes = await request(app)
      .patch(`/api/visits/${VISIT_ID}`)
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`)
      .send({ action: 'cancel' });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.body.data.visit.status).toBe('cancelled');
  });
});
