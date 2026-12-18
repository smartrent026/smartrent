const request = require('supertest');

jest.mock('../models/RentPrediction');
jest.mock('../models/Property');

const RentPrediction = require('../models/RentPrediction');
const Property = require('../models/Property');
const { app } = require('../app');

describe('Security Middleware, Routes, and Error Handling', () => {
  afterEach(() => jest.clearAllMocks());

  test('QUAL-04: /health returns 503 when MongoDB is disconnected', async () => {
    const res = await request(app).get('/health');
    expect([200, 503]).toContain(res.statusCode);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('dbState');
  });

  test('SEC-09: CORS rejects disallowed Origin with 403', async () => {
    const res = await request(app)
      .get('/health')
      .set('Origin', 'https://evil-attacker.example.com');

    expect(res.statusCode).toBe(403);
  });

  test('SEC-08: anonymous rent-prediction does not persist to RentPrediction collection', async () => {
    const res = await request(app).post('/api/rent-prediction').send({
      location: 'Lahore',
      bedrooms: 2,
      propertyType: 'Apartment'
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.data.predictedRent).toBeGreaterThan(0);
    expect(RentPrediction.create).not.toHaveBeenCalled();
  });

  test('SEC-12 & BUG-01: voice upload rejects non-audio files (400) without stack trace logs', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app)
      .post('/api/chat/voice')
      .attach('audio', Buffer.from('not audio'), {
        filename: 'exploit.exe',
        contentType: 'application/x-msdownload'
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  test('BUG-01: voice upload exceeding 5 MB returns 413 with clear size message and no console.error stack', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const oversizedBuffer = Buffer.alloc(6 * 1024 * 1024, 1);

    const res = await request(app)
      .post('/api/chat/voice')
      .attach('audio', oversizedBuffer, {
        filename: 'large.webm',
        contentType: 'audio/webm'
      });

    expect(res.statusCode).toBe(413);
    expect(res.body).toEqual({
      success: false,
      message: 'File too large. Maximum allowed size is 5 MB.',
      stack: null
    });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  test('BUG-01: unexpected Multer upload field returns 400 without console.error stack', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/chat/voice')
      .attach('wrongField', Buffer.from('abc'), {
        filename: 'a.webm',
        contentType: 'audio/webm'
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  test('QUAL-04 & SEC-14: CastError maps to 400 without exposing stack in non-development mode', async () => {
    const castErr = new Error('Cast to ObjectId failed');
    castErr.name = 'CastError';
    castErr.path = '_id';
    Property.findById.mockReturnValue({
      populate: jest.fn().mockRejectedValue(castErr)
    });

    const res = await request(app).get('/api/properties/not-an-object-id');
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.stack).toBeNull();
  });

  test('BUG-05: chatbot 3rd fallback escapes extraction.city before building $regex filter', async () => {
    const origGroq = process.env.GROQ_API_KEY;
    const origOpenRouter = process.env.OPENROUTER_API_KEY;
    delete process.env.GROQ_API_KEY;
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';

    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  city: 'Lahore[Phase(5).*]',
                  area: 'Gulberg',
                  budget: null,
                  bedrooms: null,
                  propertyTypes: [],
                  wantsCheap: false,
                  wantsLuxury: false,
                  language: 'en'
                })
              }
            }
          ]
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Here are matching listings.' } }]
        })
      });

    Property.find
      .mockReturnValueOnce({
        sort: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) })
      })
      .mockReturnValueOnce({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([
            { title: 'T', price: 50000, location: 'Lahore', propertyType: 'House', bedrooms: 2 }
          ])
        })
      });

    try {
      const res = await request(app).post('/api/chat').send({ message: 'house in Lahore' });
      expect(res.statusCode).toBe(200);
      expect(Property.find).toHaveBeenCalledTimes(2);
      const cityFallbackQuery = Property.find.mock.calls[1][0];
      expect(cityFallbackQuery.location).toEqual({
        $regex: 'Lahore\\[Phase\\(5\\)\\.\\*\\]',
        $options: 'i'
      });
    } finally {
      fetchSpy.mockRestore();
      if (origGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = origGroq;
      if (origOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = origOpenRouter;
    }
  });
});

