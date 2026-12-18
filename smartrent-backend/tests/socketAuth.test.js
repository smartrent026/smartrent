jest.mock('../models/User');
jest.mock('../models/Conversation');

const User = require('../models/User');
const Conversation = require('../models/Conversation');
const { authenticateSocket, registerSocketHandlers } = require('../app');
const { generateToken } = require('./helpers/authHelper');

const TENANT_ID = '507f1f77bcf86cd799439033';
const LANDLORD_ID = '507f1f77bcf86cd799439044';
const OUTSIDER_ID = '507f1f77bcf86cd799439099';
const CONV_ID = '507f1f77bcf86cd799439055';

describe('Socket.io Authentication & Room Authorization (SEC-02)', () => {
  afterEach(() => jest.clearAllMocks());

  test('rejects socket connection without a JWT token', async () => {
    const socket = { handshake: { auth: {}, headers: {} } };
    const next = jest.fn();

    await authenticateSocket(socket, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    expect(socket.userId).toBeUndefined();
  });

  test('rejects socket connection with an invalid JWT token', async () => {
    const socket = { handshake: { auth: { token: 'invalid.jwt.token' }, headers: {} } };
    const next = jest.fn();

    await authenticateSocket(socket, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  test('attaches socket.userId from verified JWT token', async () => {
    User.findById.mockResolvedValue({ _id: TENANT_ID, role: 'renter' });
    const token = generateToken(TENANT_ID, 'renter');
    const socket = { handshake: { auth: { token }, headers: {} } };
    const next = jest.fn();

    await authenticateSocket(socket, next);

    expect(next).toHaveBeenCalledWith();
    expect(socket.userId).toBe(TENANT_ID);
  });

  test('joinUser ignores client-supplied ID and only joins authenticated userId', async () => {
    const handlers = {};
    const fakeSocket = {
      userId: TENANT_ID,
      rooms: new Set(),
      join: jest.fn(),
      on: (evt, fn) => { handlers[evt] = fn; }
    };

    registerSocketHandlers(fakeSocket);
    fakeSocket.join.mockClear();

    handlers.joinUser(OUTSIDER_ID);

    expect(fakeSocket.join).toHaveBeenCalledTimes(1);
    expect(fakeSocket.join).toHaveBeenCalledWith(TENANT_ID);
    expect(fakeSocket.join).not.toHaveBeenCalledWith(OUTSIDER_ID);
  });

  test('joinConversation blocks non-participants from joining conversation room', async () => {
    Conversation.findById.mockResolvedValue({
      _id: CONV_ID,
      tenant: TENANT_ID,
      landlord: LANDLORD_ID
    });
    const handlers = {};
    const fakeSocket = {
      userId: OUTSIDER_ID,
      rooms: new Set(),
      join: jest.fn(),
      on: (evt, fn) => { handlers[evt] = fn; }
    };

    registerSocketHandlers(fakeSocket);
    fakeSocket.join.mockClear();

    await handlers.joinConversation(CONV_ID);
    expect(fakeSocket.join).not.toHaveBeenCalled();
  });

  test('joinConversation allows conversation participants', async () => {
    Conversation.findById.mockResolvedValue({
      _id: CONV_ID,
      tenant: TENANT_ID,
      landlord: LANDLORD_ID
    });
    const handlers = {};
    const fakeSocket = {
      userId: LANDLORD_ID,
      rooms: new Set(),
      join: jest.fn(),
      on: (evt, fn) => { handlers[evt] = fn; }
    };

    registerSocketHandlers(fakeSocket);
    fakeSocket.join.mockClear();

    await handlers.joinConversation(CONV_ID);
    expect(fakeSocket.join).toHaveBeenCalledWith(CONV_ID);
  });
});

