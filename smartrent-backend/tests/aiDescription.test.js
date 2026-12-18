const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');

const User = require('../models/User');
const chatController = require('../controllers/chatController');
const { aiDescriptionRateLimiter } = require('../middlewares/rateLimiter');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');

const OWNER_ID = '507f1f77bcf86cd799439911';
const RENTER_ID = '507f1f77bcf86cd799439912';

describe('Feature C: AI Listing Description Writer (POST /api/ai/listing-description)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    aiDescriptionRateLimiter.reset();
  });

  test('blocks guests (401) and renters (403), validates area & language (400)', async () => {
    const guestRes = await request(app)
      .post('/api/ai/listing-description')
      .send({ type: 'House', area: 'DHA', beds: 3, baths: 3 });
    expect(guestRes.statusCode).toBe(401);

    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Ali' });
    const renterRes = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${generateToken(RENTER_ID, 'renter')}`)
      .send({ type: 'House', area: 'DHA', beds: 3, baths: 3 });
    expect(renterRes.statusCode).toBe(403);

    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    const token = generateToken(OWNER_ID, 'owner');

    const noAreaRes = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'House', beds: 3 });
    expect(noAreaRes.statusCode).toBe(400);

    const badLangRes = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'House', area: 'Gulberg', beds: 2, baths: 2, language: 'fr' });
    expect(badLangRes.statusCode).toBe(400);
  });

  test('truncates LLM output to <= 120 words and falls back safely when LLM fails', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    const token = generateToken(OWNER_ID, 'owner');

    const longReply = Array.from({ length: 160 }, (_, i) => `word${i}`).join(' ');
    const spy = jest.spyOn(chatController, 'callLLM').mockResolvedValueOnce(longReply);

    const aiRes = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'Apartment',
        area: 'Gulberg III',
        beds: 2,
        baths: 2,
        size: '1200 sq ft',
        amenities: ['Parking', 'AC'],
        language: 'en'
      });
    expect(aiRes.statusCode).toBe(200);
    expect(aiRes.body.data.source).toBe('ai');
    expect(aiRes.body.data.wordCount).toBeLessThanOrEqual(120);
    expect(spy).toHaveBeenCalledTimes(1);

    // Fallback when LLM fails (both English and Urdu)
    spy.mockRejectedValueOnce(new Error('Provider down'));
    const fallbackEn = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'House',
        area: 'Johar Town',
        beds: 3,
        baths: 2,
        amenities: ['Gas'],
        language: 'en'
      });
    expect(fallbackEn.statusCode).toBe(200);
    expect(fallbackEn.body.data.source).toBe('fallback');
    expect(fallbackEn.body.data.description).toContain('Johar Town');
    expect(fallbackEn.body.data.description).toContain('Gas');
    expect(fallbackEn.body.data.wordCount).toBeLessThanOrEqual(120);

    spy.mockRejectedValueOnce(new Error('Provider down'));
    const fallbackUr = await request(app)
      .post('/api/ai/listing-description')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'Studio',
        area: 'Bahria Town',
        beds: 1,
        baths: 1,
        language: 'ur'
      });
    expect(fallbackUr.statusCode).toBe(200);
    expect(fallbackUr.body.data.source).toBe('fallback');
    expect(fallbackUr.body.data.description).toContain('Bahria Town');
  });

  test('enforces rate limit (429) on POST /api/ai/listing-description', async () => {
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Owner' });
    jest.spyOn(chatController, 'callLLM').mockResolvedValue('Clean 2-bed flat in DHA.');
    const token = generateToken(OWNER_ID, 'owner');

    let status = 200;
    for (let i = 0; i < 16; i += 1) {
      const res = await request(app)
        .post('/api/ai/listing-description')
        .set('Authorization', `Bearer ${token}`)
        .send({ type: 'Apartment', area: 'DHA', beds: 2, baths: 2 });
      status = res.statusCode;
    }
    expect(status).toBe(429);
  });
});

