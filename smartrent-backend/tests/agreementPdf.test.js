const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Booking');

const User = require('../models/User');
const Booking = require('../models/Booking');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439701';
const OWNER_ID = '507f1f77bcf86cd799439702';
const STRANGER_ID = '507f1f77bcf86cd799439703';
const ADMIN_ID = '507f1f77bcf86cd799439704';
const BOOKING_ID = '507f1f77bcf86cd799439801';
const PROP_ID = '507f1f77bcf86cd799439901';

function buildBookingMock(status = 'approved') {
  return {
    _id: BOOKING_ID,
    status,
    startDate: new Date('2027-02-01T00:00:00.000Z'),
    endDate: new Date('2027-03-03T00:00:00.000Z'),
    totalPrice: 65000,
    renter: { _id: RENTER_ID, name: 'Ali Raza' },
    property: {
      _id: PROP_ID,
      title: 'Gulberg Sunny Flat',
      location: 'Gulberg III, Lahore',
      price: 65000,
      propertyType: 'Apartment',
      bedrooms: 2,
      bathrooms: 2,
      owner: { _id: OWNER_ID, name: 'Bilal Ahmed' }
    }
  };
}

describe('Rental Agreement Summary PDF (GET /api/bookings/:id/agreement.pdf)', () => {
  beforeEach(() => jest.resetAllMocks());

  test('blocks unauthenticated (401) and non-participant (403) requests', async () => {
    const guestRes = await request(app).get(`/api/bookings/${BOOKING_ID}/agreement.pdf`);
    expect(guestRes.statusCode).toBe(401);

    User.findById.mockResolvedValue({ _id: STRANGER_ID, role: 'renter', name: 'Stranger' });
    Booking.findById.mockReturnValue(mockQuery(buildBookingMock('approved')));

    const nonParticipantRes = await request(app)
      .get(`/api/bookings/${BOOKING_ID}/agreement.pdf`)
      .set('Authorization', `Bearer ${generateToken(STRANGER_ID, 'renter')}`);
    expect(nonParticipantRes.statusCode).toBe(403);
  });

  test('rejects pending/rejected bookings with 400', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Ali Raza' });
    Booking.findById.mockReturnValue(mockQuery(buildBookingMock('pending')));

    const pendingRes = await request(app)
      .get(`/api/bookings/${BOOKING_ID}/agreement.pdf`)
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`);
    expect(pendingRes.statusCode).toBe(400);
    expect(pendingRes.body.message).toMatch(/approved/i);
  });

  test('generates valid application/pdf bytes for approved booking to renter, owner, and admin without fetching emails', async () => {
    for (const actor of [
      { id: RENTER_ID, role: 'renter', name: 'Ali Raza' },
      { id: OWNER_ID, role: 'owner', name: 'Bilal Ahmed' },
      { id: ADMIN_ID, role: 'admin', name: 'Admin' }
    ]) {
      User.findById.mockResolvedValue({ _id: actor.id, role: actor.role, name: actor.name });
      const bookingQuery = mockQuery(buildBookingMock('approved'));
      Booking.findById.mockReturnValue(bookingQuery);

      const res = await request(app)
        .get(`/api/bookings/${BOOKING_ID}/agreement.pdf`)
        .set('Authorization', `Bearer ${generateToken(actor.id, actor.role)}`);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/pdf/i);
      expect(res.headers['content-disposition']).toMatch(
        new RegExp(`smartrent-agreement-${BOOKING_ID}\\.pdf`)
      );

      const rawText = Buffer.isBuffer(res.body)
        ? res.body.toString('latin1')
        : String(res.text || '');
      expect(rawText.startsWith('%PDF-')).toBe(true);
      expect(bookingQuery.populate).toHaveBeenCalledWith('renter', 'name');
    }
  });
});

