const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/Property');
jest.mock('../models/Booking');
jest.mock('../models/SavedProperty');
jest.mock('../models/Review');

const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const Review = require('../models/Review');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');
const { clearHomeStatsCache } = require('../controllers/propertyController');
const { homeStatsRateLimiter } = require('../middlewares/rateLimiter');

const OWNER_ID = '507f1f77bcf86cd799439011';

describe('Property Module (TC-06 to TC-10)', () => {
  beforeEach(() => {
    clearHomeStatsCache();
    homeStatsRateLimiter.reset();
    // protect() middleware always looks up the logged-in user by id
    User.findById.mockResolvedValue({ _id: OWNER_ID, role: 'owner' });
  });

  afterEach(() => jest.clearAllMocks());

  // TC-06: Landlord adds a new property listing
  test('TC-06: owner can create a new property listing', async () => {
    Property.create.mockResolvedValue({
      _id: 'p1',
      title: 'Cozy 2-Bed Apartment',
      location: 'Lahore',
      price: 40000,
      owner: OWNER_ID
    });

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Cozy 2-Bed Apartment',
        description: 'Nice place',
        price: 40000,
        location: 'Lahore',
        bedrooms: 2,
        propertyType: 'Apartment'
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.property.title).toBe('Cozy 2-Bed Apartment');
  });

  // TC-07: Landlord updates property information
  test('TC-07: owner can update their own property', async () => {
    Property.findById.mockResolvedValue({ _id: 'p1', owner: OWNER_ID });
    Property.findByIdAndUpdate.mockResolvedValue({
      _id: 'p1',
      title: 'Updated Title',
      price: 45000,
      owner: OWNER_ID
    });

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .put('/api/properties/p1')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated Title', price: 45000 });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.property.title).toBe('Updated Title');
  });

  // TC-08: Landlord deletes a property listing
  test('TC-08: owner can delete their own property and cascade-cleans bookings and saved entries', async () => {
    Property.findById.mockResolvedValue({ _id: 'p1', owner: OWNER_ID });
    Property.findByIdAndDelete.mockResolvedValue({ _id: 'p1' });
    Booking.deleteMany.mockResolvedValue({ deletedCount: 1 });
    SavedProperty.deleteMany.mockResolvedValue({ deletedCount: 2 });

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .delete('/api/properties/p1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Property.findByIdAndDelete).toHaveBeenCalledWith('p1');
    expect(Booking.deleteMany).toHaveBeenCalledWith({ property: 'p1' });
    expect(SavedProperty.deleteMany).toHaveBeenCalledWith({ property: 'p1' });
  });

  test('SEC-07: createProperty strips disallowed fields like viewsCount and bookingsCount', async () => {
    Property.create.mockImplementation(async (payload) => ({ _id: 'p2', ...payload }));

    const token = generateToken(OWNER_ID, 'owner');
    const res = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Clean Flat',
        description: 'Bright',
        price: 55000,
        location: 'Gulberg, Lahore',
        bedrooms: 2,
        viewsCount: 99999,
        bookingsCount: 500
      });

    expect(res.statusCode).toBe(201);
    const createdArg = Property.create.mock.calls[0][0];
    expect(createdArg.viewsCount).toBeUndefined();
    expect(createdArg.bookingsCount).toBeUndefined();
  });

  // TC-09: Tenant searches properties using valid filters
  test('TC-09: search with valid filters returns matching properties', async () => {
    Property.find.mockReturnValue(
      mockQuery([
        {
          _doc: {
            _id: 'p1',
            title: 'Lahore Apartment',
            location: 'Lahore',
            price: 30000,
            viewsCount: 0,
            bookingsCount: 0
          }
        }
      ])
    );

    const res = await request(app).get('/api/properties?location=Lahore');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.properties.length).toBe(1);
    expect(res.body.data.properties[0].location).toBe('Lahore');
  });

  // TC-10: Tenant searches with criteria that match no property
  test('TC-10: search with no matching criteria returns an empty list', async () => {
    Property.find.mockReturnValue(mockQuery([]));

    const res = await request(app).get('/api/properties?location=Atlantis');

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.properties).toEqual([]);
    expect(res.body.count).toBe(0);
  });

  test('HOME-STATS: aggregates active listings byType, byArea, budget, totals and caches for 60s', async () => {
    Property.aggregate.mockResolvedValue([
      {
        totals: [{ _id: null, active: 14, avgRent: 72499.6, minRent: 22000, maxRent: 210000 }],
        byType: [
          { _id: 'House', count: 5, avgRent: 110000.4 },
          { _id: 'Apartment', count: 6, avgRent: 48000 },
          { _id: 'Studio', count: 3, avgRent: 26000 }
        ],
        budget: [{ _id: null, under30000: 3, under50000: 7, under80000: 10, under120000: 12 }],
        verified: [{ count: 4 }],
        featured: [{ _id: 'feat1', title: 'Featured DHA House', price: 120000, location: 'DHA Phase 5' }],
        mapPreview: [{ _id: 'map1', title: 'Mapped Flat', price: 55000, geo: { type: 'Point', coordinates: [74.35, 31.51] } }],
        area_0: [{ _id: null, count: 4, avgRent: 120000, coverImages: ['https://example.com/dha.jpg'] }],
        area_1: [{ _id: null, count: 5, avgRent: 75000, coverImages: [null, 'https://example.com/gulberg.jpg'] }],
        area_2: [{ _id: null, count: 2, avgRent: 65000 }],
        area_3: [],
        area_4: [{ _id: null, count: 1, avgRent: 90000 }],
        area_5: []
      }
    ]);
    Review.find.mockReturnValueOnce(
      mockQuery([
        {
          _id: 'rev1',
          rating: 5,
          comment: 'Quiet street and accurate listing.',
          reviewer: { name: 'Bilal Ahmed', email: 'secret@example.com' },
          property: { _id: 'p1', title: 'Gulberg Flat', location: 'Gulberg III' }
        }
      ])
    );

    const res = await request(app).get('/api/properties/home-stats');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);

    const pipeline = Property.aggregate.mock.calls[0][0];
    expect(pipeline[0]).toEqual({ $match: { status: { $ne: 'Rented' } } });
    expect(pipeline[1]).toHaveProperty('$facet');

    const { byType, byArea, budget, totals, verifiedCount, featuredListing, mapPreview, topReviews } = res.body.data;
    expect(totals).toEqual({ active: 14, avgRent: 72500, minRent: 22000, maxRent: 210000 });
    expect(budget).toEqual({ under30000: 3, under50000: 7, under80000: 10, under120000: 12 });
    expect(verifiedCount).toBe(4);
    expect(featuredListing).toMatchObject({ _id: 'feat1', title: 'Featured DHA House' });
    expect(mapPreview).toHaveLength(1);
    expect(topReviews).toHaveLength(1);
    expect(topReviews[0].reviewerFirstName).toBe('Bilal');
    expect(topReviews[0].reviewer).toBeUndefined();
    expect(byType).toHaveLength(6);
    expect(byType.find((t) => t.type === 'House')).toEqual({ type: 'House', count: 5, avgRent: 110000 });
    expect(byType.find((t) => t.type === 'Villa')).toEqual({ type: 'Villa', count: 0, avgRent: null });
    expect(byArea).toHaveLength(6);
    expect(byArea.find((a) => a.area === 'DHA')).toEqual({
      area: 'DHA',
      count: 4,
      avgRent: 120000,
      coverImage: 'https://example.com/dha.jpg'
    });
    expect(byArea.find((a) => a.area === 'Gulberg')).toEqual({
      area: 'Gulberg',
      count: 5,
      avgRent: 75000,
      coverImage: 'https://example.com/gulberg.jpg'
    });
    expect(byArea.find((a) => a.area === 'Johar Town')).toEqual({
      area: 'Johar Town',
      count: 0,
      avgRent: null,
      coverImage: null
    });

    // Second request within 60s should hit the in-memory cache
    const cachedRes = await request(app).get('/api/properties/home-stats');
    expect(cachedRes.statusCode).toBe(200);
    expect(Property.aggregate).toHaveBeenCalledTimes(1);
  });

  test('HOME-STATS: returns zeros and null averages when database has no active properties', async () => {
    Property.aggregate.mockResolvedValue([
      {
        totals: [],
        byType: [],
        budget: [],
        verified: [],
        featured: [],
        mapPreview: [],
        area_0: [],
        area_1: [],
        area_2: [],
        area_3: [],
        area_4: [],
        area_5: []
      }
    ]);
    Review.find.mockReturnValueOnce(mockQuery([]));

    const res = await request(app).get('/api/properties/home-stats');
    expect(res.statusCode).toBe(200);
    expect(res.body.data.totals).toEqual({ active: 0, avgRent: null, minRent: null, maxRent: null });
    expect(res.body.data.budget).toEqual({ under30000: 0, under50000: 0, under80000: 0, under120000: 0 });
    expect(res.body.data.verifiedCount).toBe(0);
    expect(res.body.data.featuredListing).toBeNull();
    expect(res.body.data.mapPreview).toEqual([]);
    expect(res.body.data.topReviews).toEqual([]);
    expect(res.body.data.byType.every((t) => t.count === 0 && t.avgRent === null)).toBe(true);
    expect(res.body.data.byArea.every((a) => a.count === 0 && a.avgRent === null && a.coverImage === null)).toBe(true);
  });

  test('GET /api/properties supports area alias (escaped), minPrice, maxPrice, bedrooms and sort options', async () => {
    const popularQuery = mockQuery([
      { _doc: { _id: 'p1', title: 'Popular House', location: 'DHA Lahore', price: 75000, viewsCount: 25 } }
    ]);
    Property.find.mockReturnValueOnce(popularQuery);
    Property.countDocuments.mockResolvedValueOnce(1);

    const res = await request(app).get(
      '/api/properties?area=DHA[Phase(5).*]&type=House&minPrice=30000&maxPrice=90000&bedrooms=2&sort=popular'
    );

    expect(res.statusCode).toBe(200);
    expect(Property.find).toHaveBeenCalledWith({
      location: { $regex: 'DHA\\[Phase\\(5\\)\\.\\*\\]', $options: 'i' },
      propertyType: 'House',
      price: { $lte: 90000, $gte: 30000 },
      bedrooms: { $gte: 2 }
    });
    expect(popularQuery.sort).toHaveBeenCalledWith({ viewsCount: -1, createdAt: -1 });

    const cheapQuery = mockQuery([]);
    Property.find.mockReturnValueOnce(cheapQuery);
    await request(app).get('/api/properties?sort=price_asc');
    expect(cheapQuery.sort).toHaveBeenCalledWith({ price: 1, createdAt: -1 });

    const newestQuery = mockQuery([]);
    Property.find.mockReturnValueOnce(newestQuery);
    await request(app).get('/api/properties?sort=newest');
    expect(newestQuery.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  test('AMENITIES & VERIFIED: filters by amenities ($all AND logic) and verified=true, rejects invalid amenity', async () => {
    const filteredQuery = mockQuery([
      {
        _doc: {
          _id: '507f1f77bcf86cd799439021',
          title: 'Verified Home',
          location: 'Gulberg, Lahore',
          price: 80000,
          amenities: ['Parking', 'AC'],
          verified: true
        }
      }
    ]);
    Property.find.mockReturnValueOnce(filteredQuery);
    Property.countDocuments.mockResolvedValueOnce(1);

    const res = await request(app).get('/api/properties?amenities=Parking,AC&verified=true');
    expect(res.statusCode).toBe(200);
    expect(Property.find).toHaveBeenCalledWith({
      amenities: { $all: ['Parking', 'AC'] },
      verified: true
    });

    const badRes = await request(app).get('/api/properties?amenities=Parking,Helipad');
    expect(badRes.statusCode).toBe(400);
    expect(badRes.body.success).toBe(false);
  });

  test('AMENITIES & VERIFIED: createProperty accepts valid amenities, rejects invalid amenities, and strips verified fields', async () => {
    Property.create.mockImplementation(async (payload) => ({ _id: 'p-am', ...payload }));
    const token = generateToken(OWNER_ID, 'owner');

    const okRes = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Furnished Flat',
        description: 'Nice flat',
        price: 60000,
        location: 'DHA Lahore',
        amenities: ['Parking', 'Furnished', 'Parking'],
        verified: true,
        verifiedBy: OWNER_ID
      });

    expect(okRes.statusCode).toBe(201);
    const createdArg = Property.create.mock.calls[0][0];
    expect(createdArg.amenities).toEqual(['Parking', 'Furnished']);
    expect(createdArg.verified).toBeUndefined();
    expect(createdArg.verifiedBy).toBeUndefined();

    const invalidRes = await request(app)
      .post('/api/properties')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Bad Amenity Flat',
        description: 'Desc',
        price: 50000,
        location: 'Gulberg',
        amenities: ['PrivatePool']
      });

    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.body.success).toBe(false);
  });

  test('COMPARE: validates IDs, deduplicates duplicates, blocks >3 IDs, and returns ordered public fields', async () => {
    const id1 = '507f1f77bcf86cd799439031';
    const id2 = '507f1f77bcf86cd799439032';
    const id3 = '507f1f77bcf86cd799439033';
    const id4 = '507f1f77bcf86cd799439034';

    const emptyRes = await request(app).get('/api/properties/compare');
    expect(emptyRes.statusCode).toBe(400);

    const invalidRes = await request(app).get(`/api/properties/compare?ids=${id1},not-valid-id`);
    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.body.message).toMatch(/Invalid property ID/i);

    const tooManyRes = await request(app).get(`/api/properties/compare?ids=${id1},${id2},${id3},${id4}`);
    expect(tooManyRes.statusCode).toBe(400);
    expect(tooManyRes.body.message).toMatch(/at most 3/i);

    // Duplicate IDs deduplicated cleanly (2 unique IDs passed as 3 items)
    const compareQuery = mockQuery([
      {
        _id: id2,
        _doc: {
          _id: id2,
          title: 'Second',
          price: 40000,
          location: 'Gulberg',
          amenities: ['Gas'],
          verified: false,
          owner: { name: 'Owner B' }
        }
      },
      {
        _id: id1,
        _doc: {
          _id: id1,
          title: 'First',
          price: 60000,
          location: 'DHA',
          amenities: ['Parking', 'AC'],
          verified: true,
          owner: { name: 'Owner A' }
        }
      }
    ]);
    Property.find.mockReturnValueOnce(compareQuery);

    const dedupRes = await request(app).get(`/api/properties/compare?ids=${id1},${id2},${id1}`);
    expect(dedupRes.statusCode).toBe(200);
    expect(dedupRes.body.success).toBe(true);
    expect(dedupRes.body.count).toBe(2);
    expect(dedupRes.body.data.properties.map((p) => p._id)).toEqual([id1, id2]);
    expect(Property.find).toHaveBeenCalledWith({ _id: { $in: [id1, id2] } });
    expect(compareQuery.select).toHaveBeenCalledWith(expect.not.stringMatching(/verificationLog/));
    expect(compareQuery.populate).toHaveBeenCalledWith('owner', 'name');
  });

  test('LANDMARK GEO: rejects invalid lat/lng/radius with 400 and returns geoWithin results + unmappedCount', async () => {
    const badCoordRes = await request(app).get('/api/properties?lat=999&lng=74.4&radius=3');
    expect(badCoordRes.statusCode).toBe(400);

    const partialCoordRes = await request(app).get('/api/properties?lat=31.47');
    expect(partialCoordRes.statusCode).toBe(400);

    const badRadiusRes = await request(app).get('/api/properties?lat=31.4701&lng=74.4094&radius=99');
    expect(badRadiusRes.statusCode).toBe(400);

    const geoQuery = mockQuery([
      {
        geo: { type: 'Point', coordinates: [74.415, 31.472] },
        _doc: {
          _id: '507f1f77bcf86cd799439051',
          title: 'Near LUMS Home',
          location: 'DHA Phase 5',
          price: 90000,
          geo: { type: 'Point', coordinates: [74.415, 31.472] }
        }
      }
    ]);
    Property.find.mockReturnValueOnce(geoQuery);
    Property.countDocuments
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(4);

    const okGeoRes = await request(app).get('/api/properties?lat=31.4701&lng=74.4094&radius=3');
    expect(okGeoRes.statusCode).toBe(200);
    expect(okGeoRes.body.data.properties[0].distanceKm).toBeGreaterThanOrEqual(0);
    expect(okGeoRes.body.data.geoMeta).toEqual({
      lat: 31.4701,
      lng: 74.4094,
      radiusKm: 3,
      unmappedCount: 4
    });
  });
});
