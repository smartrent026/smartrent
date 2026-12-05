const request = require('supertest');
const bcrypt = require('bcryptjs');

jest.mock('../models/User');
jest.mock('../utils/sendEmail', () => jest.fn().mockResolvedValue({ messageId: 'test-message-id' }));
const User = require('../models/User');
const { app } = require('../app');
const { authRateLimiter } = require('../middlewares/rateLimiter');

describe('Auth Module (TC-01 to TC-05)', () => {
  beforeEach(() => {
    authRateLimiter.reset();
  });
  afterEach(() => jest.clearAllMocks());

  // TC-01: User enters valid login credentials
  test('TC-01: valid login succeeds and returns a token', async () => {
    const hashedPassword = await bcrypt.hash('Password123', 10);
    User.findOne.mockResolvedValue({
      _id: 'u1',
      name: 'Ali Raza',
      email: 'ali@example.com',
      role: 'renter',
      password: hashedPassword,
      isVerified: true
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ali@example.com', password: 'Password123' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('ali@example.com');
  });

  // TC-02: User enters incorrect password
  test('TC-02: incorrect password returns Invalid Credentials error', async () => {
    const hashedPassword = await bcrypt.hash('Password123', 10);
    User.findOne.mockResolvedValue({
      _id: 'u1',
      email: 'ali@example.com',
      role: 'renter',
      password: hashedPassword,
      isVerified: true
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ali@example.com', password: 'WrongPassword' });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid/i);
  });

  // TC-03: User attempts login with unregistered email
  test('TC-03: login with unregistered email returns User Not Found style error', async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nouser@example.com', password: 'Password123' });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid/i);
  });

  // TC-04: User registers with valid information
  test('TC-04: register with valid info creates account and returns OTP message', async () => {
    User.findOne.mockResolvedValue(null); // no existing user
    User.create.mockResolvedValue({
      _id: 'u2',
      name: 'Hammad Haider',
      email: 'hammad@example.com',
      role: 'renter',
      isVerified: false
    });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Hammad Haider',
      email: 'hammad@example.com',
      password: 'Password@123'
    });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/OTP/i);
    expect(res.body.email).toBe('hammad@example.com');
  });

  // TC-05: User registers using an already registered email
  test('TC-05: register with already-registered email returns Email Already Exists error', async () => {
    User.findOne.mockResolvedValue({ _id: 'u1', email: 'ali@example.com', isVerified: true });

    const res = await request(app).post('/api/auth/register').send({
      name: 'Ali Raza',
      email: 'ali@example.com',
      password: 'Password@123'
    });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/already exists/i);
  });

  test('rejects weak passwords on register', async () => {
    const weakPasswords = ['Short1!', 'lowercase1!', 'UPPERCASE1!', 'NoNumber!', 'NoSymbol123'];

    for (const password of weakPasswords) {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Test User',
        email: 'weak@example.com',
        password
      });
      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
    }
  });

  test('rejects oversized passwords (>72 bytes) on register and login', async () => {
    const oversized = 'A1!a'.repeat(20); // 80 chars > 72 bytes

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'long@example.com',
      password: oversized
    });
    expect(regRes.statusCode).toBe(400);
    expect(regRes.body.message).toMatch(/72/);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'long@example.com',
      password: oversized
    });
    expect(loginRes.statusCode).toBe(400);
    expect(loginRes.body.message).toMatch(/72/);
  });

  test('rate limits auth attempts to 15 requests per minute (16th returns 429)', async () => {
    User.findOne.mockResolvedValue(null);

    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ali@example.com', password: 'Password123' });
      expect(res.statusCode).toBe(400);
    }

    const blockedRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ali@example.com', password: 'Password123' });

    expect(blockedRes.statusCode).toBe(429);
    expect(blockedRes.body.success).toBe(false);
  });
});
