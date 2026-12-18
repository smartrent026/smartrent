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

  test('BUG-03: rate limits login per IP+email to 10 requests per 15 min (11th returns 429)', async () => {
    User.findOne.mockResolvedValue(null);

    for (let i = 0; i < 10; i += 1) {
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
    expect(blockedRes.body.message).toMatch(/15 minutes/i);

    const otherEmailRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'other@example.com', password: 'Password123' });
    expect(otherEmailRes.statusCode).toBe(400);
  });

  test('BUG-03: 5 wrong OTPs produce per-account lockout message even after register/login traffic on same IP', async () => {
    User.findOne.mockResolvedValue(null);
    User.create.mockResolvedValue({
      _id: 'u-lock',
      name: 'Lock User',
      email: 'lock-flow@example.com',
      role: 'renter',
      isVerified: false
    });

    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/auth/register').send({
        name: 'Lock User',
        email: `other-${i}@example.com`,
        password: 'Password@123'
      });
      await request(app).post('/api/auth/login').send({
        email: `other-${i}@example.com`,
        password: 'Password@123'
      });
    }

    const userDoc = {
      _id: 'u-lock',
      email: 'lock-flow@example.com',
      isVerified: false,
      verificationCode: 'a'.repeat(64),
      verificationCodeExpire: Date.now() + 10 * 60 * 1000,
      verificationAttempts: 0,
      save: jest.fn().mockResolvedValue(true)
    };
    User.findOne.mockResolvedValue(userDoc);

    for (let i = 0; i < 4; i += 1) {
      const r = await request(app).post('/api/auth/verify-email').send({
        email: 'lock-flow@example.com',
        otp: '000000'
      });
      expect(r.statusCode).toBe(400);
    }

    const lockRes = await request(app).post('/api/auth/verify-email').send({
      email: 'lock-flow@example.com',
      otp: '000000'
    });
    expect(lockRes.statusCode).toBe(429);
    expect(lockRes.body.message).toMatch(/Too many failed OTP attempts/i);
  });

  test('SEC-03 & SEC-05: register hashes OTP (SHA-256) and never logs OTP to console', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    User.findOne.mockResolvedValue(null);
    User.create.mockImplementation(async (doc) => ({ _id: 'u9', ...doc }));

    const res = await request(app).post('/api/auth/register').send({
      name: 'Safe User',
      email: 'safe@example.com',
      password: 'Password@123'
    });

    expect(res.statusCode).toBe(201);
    const createdDoc = User.create.mock.calls[0][0];
    expect(createdDoc.verificationCode).toMatch(/^[a-f0-9]{64}$/);

    const loggedText = logSpy.mock.calls.flat().join(' ');
    expect(loggedText).not.toMatch(/SmartRent OTP/);
    logSpy.mockRestore();
  });

  test('SEC-05: verifyEmail locks after 5 failed OTP attempts (429)', async () => {
    const userDoc = {
      _id: 'u10',
      email: 'lock@example.com',
      isVerified: false,
      verificationCode: 'a'.repeat(64),
      verificationCodeExpire: Date.now() + 10 * 60 * 1000,
      verificationAttempts: 0,
      save: jest.fn().mockResolvedValue(true)
    };
    User.findOne.mockResolvedValue(userDoc);

    for (let i = 0; i < 4; i += 1) {
      const r = await request(app).post('/api/auth/verify-email').send({
        email: 'lock@example.com',
        otp: '000000'
      });
      expect(r.statusCode).toBe(400);
    }

    const lockRes = await request(app).post('/api/auth/verify-email').send({
      email: 'lock@example.com',
      otp: '000000'
    });
    expect(lockRes.statusCode).toBe(429);
  });

  test('SEC-06: googleAuth rejects ID token with mismatched audience', async () => {
    const origId = process.env.GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_ID = 'expected-client-id.apps.googleusercontent.com';
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        aud: 'evil-other-client-id.apps.googleusercontent.com',
        email: 'victim@example.com',
        email_verified: true,
        sub: 'sub123'
      })
    });

    const res = await request(app).post('/api/auth/google').send({ credential: 'fake-id-token' });
    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);

    fetchSpy.mockRestore();
    if (origId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = origId;
  });

  test('SEC-14: forgot-password returns generic 200 for unknown email (no enumeration)', async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'doesnotexist@example.com' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
