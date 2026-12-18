const request = require('supertest');

jest.mock('../models/RentPrediction');
const RentPrediction = require('../models/RentPrediction');
const { app } = require('../app');

describe('Rent Prediction Module (TC-12)', () => {
  afterEach(() => jest.clearAllMocks());

  // TC-12: When DB has too few comparables, endpoint falls back gracefully with a clear message (no fake data)
  test('TC-12: returns structured response and graceful fallback when too little data', async () => {
    RentPrediction.create.mockResolvedValue({ _id: 'rp1' });

    const res = await request(app).post('/api/rent-prediction').send({
      location: 'Lahore',
      bedrooms: 2,
      bathrooms: 2,
      propertyType: 'Apartment',
      sqft: 1200
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      location: 'Lahore',
      bedrooms: 2,
      propertyType: 'Apartment',
      comparables: 0,
      verdict: 'fair',
      fallback: true
    });
    expect(typeof res.body.data.message).toBe('string');
    expect(res.body.data.message.length).toBeGreaterThan(10);
  });

  test('TC-12b: missing required fields returns a validation error', async () => {
    const res = await request(app).post('/api/rent-prediction').send({});

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('TC-12c: invalid property type returns a validation error', async () => {
    const res = await request(app).post('/api/rent-prediction').send({
      location: 'Lahore',
      bedrooms: 2,
      propertyType: 'Castle'
    });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
