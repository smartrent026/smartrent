const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Booking');
jest.mock('../models/Review');
jest.mock('../utils/notifyUser', () => {
  const actual = jest.requireActual('../utils/notifyUser');
  return {
    ...actual,
    notifyUser: jest.fn().mockResolvedValue(null)
  };
});

const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const { reviewWriteRateLimiter } = require('../middlewares/rateLimiter');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439401';
const OWNER_ID = '507f1f77bcf86cd799439402';
const OTHER_ID = '507f1f77bcf86cd799439403';
const ADMIN_ID = '507f1f77bcf86cd799439404';
const PROP_ID = '507f1f77bcf86cd799439501';
const REVIEW_ID = '507f1f77bcf86cd799439601';

describe('Verified Reviews and Ratings API (/api/reviews & /api/properties/:id/reviews)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    reviewWriteRateLimiter.reset();
  });

  test('POST /api/reviews & GET /api/reviews/eligibility: ineligible reviewer gets 403 and owner reviewing own property gets 403', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Zainab Ali' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: PROP_ID,
        title: 'Johar Town House',
        owner: { _id: OWNER_ID, name: 'Kamran', email: 'kamran@test.com' }
      })
    );
    Booking.findOne.mockResolvedValue(null);
    Review.findOne.mockReturnValue(mockQuery(null));

    const token = generateToken(RENTER_ID, 'renter');
    const eligRes = await request(app)
      .get(`/api/reviews/eligibility?property=${PROP_ID}`)
      .set('Authorization', `Bearer ${token}`);
    expect(eligRes.statusCode).toBe(200);
    expect(eligRes.body.data).toEqual({
      eligible: false,
      reason: 'no_approved_booking',
      existingReview: null
    });

    const ineligibleRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, rating: 5, comment: 'Never stayed here' });
    expect(ineligibleRes.statusCode).toBe(403);

    // Owner cannot review own property
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Kamran' });
    const ownRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${generateToken(OWNER_ID, 'owner')}`)
      .send({ propertyId: PROP_ID, rating: 5, comment: 'My own place is awesome' });
    expect(ownRes.statusCode).toBe(403);
  });

  test('POST /api/reviews: validates rating bounds (1-5 integer) and comment length (<=1000)', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Zainab Ali' });
    const token = generateToken(RENTER_ID, 'renter');

    for (const badRating of [0, 6, 3.5, 'five', null]) {
      const res = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${token}`)
        .send({ propertyId: PROP_ID, rating: badRating, comment: 'Valid comment' });
      expect(res.statusCode).toBe(400);
    }

    const longCommentRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ propertyId: PROP_ID, rating: 4, comment: 'x'.repeat(1001) });
    expect(longCommentRes.statusCode).toBe(400);
  });

  test('POST /api/reviews: approved booking creates review, recalculates Property ratingAverage, and rejects duplicate with 409', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Zainab Tariq' });
    Property.findById.mockReturnValue(
      mockQuery({
        _id: PROP_ID,
        title: 'Model Town Portion',
        owner: { _id: OWNER_ID, name: 'Hassan', email: 'hassan@test.com' }
      })
    );
    Booking.findOne.mockResolvedValue({ _id: 'b-approved', status: 'approved' });
    Review.findOne.mockResolvedValueOnce(null);
    Review.create.mockImplementation(async (payload) => ({
      _id: REVIEW_ID,
      ...payload,
      createdAt: new Date()
    }));
    Review.aggregate.mockResolvedValue([{ _id: PROP_ID, avg: 4.5, count: 2 }]);
    Property.findByIdAndUpdate.mockResolvedValue({});

    const token = generateToken(RENTER_ID, 'renter');
    const createRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: PROP_ID,
        rating: 5,
        comment: '<script>alert(1)</script>Clean & peaceful neighborhood.'
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.review.comment).toBe('alert(1)Clean & peaceful neighborhood.');
    expect(createRes.body.data.review.reviewer).toEqual({
      _id: RENTER_ID,
      firstName: 'Zainab'
    });
    expect(createRes.body.data.ratingAverage).toBe(4.5);
    expect(createRes.body.data.ratingCount).toBe(2);
    expect(Property.findByIdAndUpdate).toHaveBeenCalledWith(PROP_ID, {
      ratingAverage: 4.5,
      ratingCount: 2
    });

    // Duplicate review returns 409
    Review.findOne.mockResolvedValueOnce({ _id: REVIEW_ID });
    const dupRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({
        propertyId: PROP_ID,
        rating: 4,
        comment: 'Second review attempt'
      });
    expect(dupRes.statusCode).toBe(409);
  });

  test('GET /api/properties/:id/reviews: returns public paginated reviews with first name only and rating distribution', async () => {
    Review.find.mockReturnValue(
      mockQuery([
        {
          _doc: {
            _id: REVIEW_ID,
            property: PROP_ID,
            owner: OWNER_ID,
            rating: 5,
            comment: 'Great stay!',
            reviewer: { _id: RENTER_ID, name: 'Ayesha Siddiqui', email: 'secret@hidden.com' },
            createdAt: new Date()
          }
        }
      ])
    );
    Review.aggregate.mockResolvedValue([
      { _id: 5, count: 3 },
      { _id: 4, count: 1 }
    ]);

    const res = await request(app).get(`/api/properties/${PROP_ID}/reviews?page=1&limit=10`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.reviews).toHaveLength(1);
    expect(res.body.data.reviews[0].reviewer).toEqual({ _id: RENTER_ID, firstName: 'Ayesha' });
    expect(res.body.data.reviews[0].reviewer.email).toBeUndefined();
    expect(res.body.data.summary).toEqual({
      ratingAverage: 4.8,
      ratingCount: 4,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 3 }
    });
  });

  test('PATCH /api/reviews/:id, POST /api/reviews/:id/reply, DELETE /api/reviews/:id enforce edit window, single owner reply, and recalculation', async () => {
    const tokenRenter = generateToken(RENTER_ID, 'renter');
    const tokenOwner = generateToken(OWNER_ID, 'owner');
    const tokenOther = generateToken(OTHER_ID, 'renter');
    const tokenAdmin = generateToken(ADMIN_ID, 'admin');

    // Edit within 7 days succeeds and recalculates
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter', name: 'Zainab Ali' });
    const recentReview = {
      _id: REVIEW_ID,
      property: PROP_ID,
      reviewer: { _id: RENTER_ID, name: 'Zainab Ali' },
      owner: OWNER_ID,
      rating: 4,
      comment: 'Good place',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      save: jest.fn().mockResolvedValue(true)
    };
    Review.findById.mockReturnValue(mockQuery(recentReview));
    Review.aggregate.mockResolvedValue([{ _id: PROP_ID, avg: 3, count: 1 }]);
    Property.findByIdAndUpdate.mockResolvedValue({});

    const editRes = await request(app)
      .patch(`/api/reviews/${REVIEW_ID}`)
      .set('Authorization', `Bearer ${tokenRenter}`)
      .send({ rating: 3, comment: 'Updated rating' });
    expect(editRes.statusCode).toBe(200);
    expect(editRes.body.data.ratingAverage).toBe(3);

    // Edit after 7 days -> 403
    const expiredReview = {
      ...recentReview,
      createdAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000)
    };
    Review.findById.mockReturnValue(mockQuery(expiredReview));
    const expiredRes = await request(app)
      .patch(`/api/reviews/${REVIEW_ID}`)
      .set('Authorization', `Bearer ${tokenRenter}`)
      .send({ rating: 2 });
    expect(expiredRes.statusCode).toBe(403);

    // Non-owner reply -> 403
    User.findById.mockResolvedValue({ _id: OTHER_ID, role: 'owner', name: 'Other' });
    Review.findById.mockReturnValue(mockQuery({ ...recentReview, ownerReply: null }));
    const badReplyRes = await request(app)
      .post(`/api/reviews/${REVIEW_ID}/reply`)
      .set('Authorization', `Bearer ${tokenOther}`)
      .send({ text: 'Unauthorized reply' });
    expect(badReplyRes.statusCode).toBe(403);

    // Owner replies once (200), second reply returns 409
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner', name: 'Hassan' });
    const replyable = { ...recentReview, ownerReply: null, save: jest.fn().mockResolvedValue(true) };
    Review.findById.mockReturnValue(mockQuery(replyable));
    const replyRes = await request(app)
      .post(`/api/reviews/${REVIEW_ID}/reply`)
      .set('Authorization', `Bearer ${tokenOwner}`)
      .send({ text: 'Thank you for staying with us!' });
    expect(replyRes.statusCode).toBe(200);
    expect(replyRes.body.data.review.ownerReply.text).toBe('Thank you for staying with us!');

    Review.findById.mockReturnValue(mockQuery({ ...recentReview, ownerReply: { text: 'Already replied' } }));
    const dupReplyRes = await request(app)
      .post(`/api/reviews/${REVIEW_ID}/reply`)
      .set('Authorization', `Bearer ${tokenOwner}`)
      .send({ text: 'Second reply' });
    expect(dupReplyRes.statusCode).toBe(409);

    // Non-author renter cannot delete (403); admin can remove (200) and recalculates to 0
    User.findById.mockResolvedValue({ _id: OTHER_ID, role: 'renter', name: 'Other' });
    Review.findById.mockReturnValue(mockQuery(recentReview));
    const badDelRes = await request(app)
      .delete(`/api/reviews/${REVIEW_ID}`)
      .set('Authorization', `Bearer ${tokenOther}`);
    expect(badDelRes.statusCode).toBe(403);

    User.findById.mockResolvedValue({ _id: ADMIN_ID, role: 'admin', name: 'Admin' });
    Review.findById.mockReturnValue(mockQuery(recentReview));
    Review.findByIdAndDelete.mockResolvedValue(recentReview);
    Review.aggregate.mockResolvedValue([]);
    const adminDelRes = await request(app)
      .delete(`/api/reviews/${REVIEW_ID}`)
      .set('Authorization', `Bearer ${tokenAdmin}`);
    expect(adminDelRes.statusCode).toBe(200);
    expect(adminDelRes.body.data).toEqual({ ratingAverage: 0, ratingCount: 0 });
    expect(Property.findByIdAndUpdate).toHaveBeenLastCalledWith(PROP_ID, {
      ratingAverage: 0,
      ratingCount: 0
    });
  });
});
