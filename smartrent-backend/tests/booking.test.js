const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Booking');
jest.mock('../utils/notifyUser', () => ({
  notifyUser: jest.fn().mockResolvedValue(null),
  generateEmailTemplate: jest.fn(() => '<html></html>'),
  escapeHtml: jest.fn((s) => String(s ?? ''))
}));

const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439077';
const OWNER_ID = '507f1f77bcf86cd799439088';

describe('Booking Business Logic Integrity (BIZ-01 & QUAL-04)', () => {
  afterEach(() => jest.clearAllMocks());

  test('BIZ-01: createBooking ignores client totalPrice and computes price server-side', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Ali', email: 'ali@test.com' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: 'prop1',
        title: 'Gulberg Flat',
        location: 'Gulberg, Lahore',
        price: 90000,
        status: 'Available',
        owner: { _id: OWNER_ID, name: 'Owner', email: 'owner@test.com' },
        bookingsCount: 0,
        save: jest.fn().mockResolvedValue(true)
      })
    );
    Booking.findOne.mockResolvedValue(null);
    Booking.create.mockImplementation(async (payload) => ({ _id: 'b1', ...payload }));

    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: 'prop1',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
        totalPrice: 1 // tampered price
      });

    expect(res.statusCode).toBe(201);
    expect(Booking.create).toHaveBeenCalledWith(
      expect.objectContaining({ totalPrice: 90000 })
    );
    expect(res.body.data.booking.totalPrice).toBe(90000);
  });

  test('BIZ-01: rejects booking when endDate <= startDate', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });
    const token = generateToken(RENTER_ID, 'renter');

    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: 'prop1',
        startDate: '2027-02-10',
        endDate: '2027-02-01',
        totalPrice: 50000
      });

    expect(res.statusCode).toBe(400);
    expect(Booking.create).not.toHaveBeenCalled();
  });

  test('BIZ-01: rejects booking on already Rented property', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: 'prop1',
        title: 'Rented Flat',
        price: 60000,
        status: 'Rented',
        owner: { _id: OWNER_ID, name: 'Owner', email: 'owner@test.com' }
      })
    );

    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: 'prop1',
        startDate: '2027-03-01',
        endDate: '2027-03-31'
      });

    expect(res.statusCode).toBe(400);
    expect(Booking.create).not.toHaveBeenCalled();
  });

  test('BIZ-01: rejects overlapping approved bookings with 409', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: 'prop1',
        title: 'Gulberg Flat',
        price: 60000,
        status: 'Available',
        owner: { _id: OWNER_ID, name: 'Owner', email: 'owner@test.com' }
      })
    );
    Booking.findOne.mockResolvedValue({ _id: 'existing-approved-booking' });

    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: 'prop1',
        startDate: '2027-03-01',
        endDate: '2027-03-31'
      });

    expect(res.statusCode).toBe(409);
    expect(Booking.create).not.toHaveBeenCalled();
  });

  test('BIZ-01: approving a booking marks the property status as Rented', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner' });
    Booking.findById.mockReturnValue(
      mockQuery({
        _id: 'b1',
        status: 'pending',
        property: { _id: 'prop1', title: 'Gulberg Flat', owner: OWNER_ID },
        renter: { _id: RENTER_ID, name: 'Ali', email: 'ali@test.com' },
        save: jest.fn().mockResolvedValue(true)
      })
    );
    Property.findByIdAndUpdate.mockResolvedValue({ _id: 'prop1', status: 'Rented' });

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .patch('/api/bookings/b1/status')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'approved' });

    expect(res.statusCode).toBe(200);
    expect(Property.findByIdAndUpdate).toHaveBeenCalledWith('prop1', { status: 'Rented' });
  });

  test('QUAL-04: updateBookingStatus returns 404 when booking.property is null', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner' });
    Booking.findById.mockReturnValue(
      mockQuery({
        _id: 'b-orphan',
        status: 'pending',
        property: null,
        renter: { _id: RENTER_ID, name: 'Ali' }
      })
    );

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .patch('/api/bookings/b-orphan/status')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'approved' });

    expect(res.statusCode).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

