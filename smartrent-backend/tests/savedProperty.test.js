const request = require('supertest');

jest.mock('../models/User');
jest.mock('../models/SavedProperty');

const User = require('../models/User');
const SavedProperty = require('../models/SavedProperty');
const { app } = require('../app');
const { generateToken } = require('./helpers/authHelper');
const mockQuery = require('./helpers/mockQuery');

const RENTER_ID = '507f1f77bcf86cd799439077';

describe('Saved Properties Privacy (PRIV-01)', () => {
  afterEach(() => jest.clearAllMocks());

  test('PRIV-01: getSavedProperties populates owner name only without email', async () => {
    User.findById.mockResolvedValue({ _id: RENTER_ID, role: 'renter' });
    const q = mockQuery([
      {
        _id: 's1',
        property: {
          _id: 'p1',
          title: 'Askari Flat',
          owner: { _id: 'o1', name: 'Pride Homes' }
        }
      }
    ]);
    SavedProperty.find.mockReturnValue(q);

    const token = generateToken(RENTER_ID, 'renter');
    const res = await request(app)
      .get('/api/saved-properties')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(q.populate).toHaveBeenCalledWith({
      path: 'property',
      populate: { path: 'owner', select: 'name' }
    });
  });
});

