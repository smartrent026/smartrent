const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit').rateLimit || require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const config = require('./config/index');
const User = require('./models/User');
const Conversation = require('./models/Conversation');
const errorHandler = require('./middlewares/errorHandler');

// Route Imports
const authRoutes = require('./routes/authRoutes');
const propertyRoutes = require('./routes/propertyRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const userRoutes = require('./routes/userRoutes');
const recommendationRoutes = require('./routes/recommendationRoutes');
const rentPredictionRoutes = require('./routes/rentPredictionRoutes');
const chatRoutes = require('./routes/chatRoutes');
const messageRoutes = require('./routes/messageRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const savedPropertyRoutes = require('./routes/savedPropertyRoutes');
const adminRoutes = require('./routes/adminRoutes');
const visitRoutes = require('./routes/visitRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const ownerRoutes = require('./routes/ownerRoutes');
const savedSearchRoutes = require('./routes/savedSearchRoutes');
const aiRoutes = require('./routes/aiRoutes');
const reportRoutes = require('./routes/reportRoutes');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

// Security Headers
app.use(helmet());

// Strict CORS allowlist from CLIENT_URL
const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true);
  const normalized = origin.replace(/\/+$/, '');
  if (config.allowedOrigins.includes(normalized)) {
    return callback(null, true);
  }
  const err = new Error('Not allowed by CORS');
  err.statusCode = 403;
  return callback(err, false);
};

app.use(cors({ origin: corsOriginCheck, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Express-5-safe NoSQL injection sanitization (in-place on body, params, query)
app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') mongoSanitize.sanitize(req.body);
  if (req.params && typeof req.params === 'object') mongoSanitize.sanitize(req.params);
  if (req.query && typeof req.query === 'object') mongoSanitize.sanitize(req.query);
  next();
});

// General API Rate Limiter (100 req / 15 min per IP; skipped in test env)
const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes.'
  }
});
app.use('/api', apiRateLimiter);

// Prevent aggressive HTTP caching on API endpoints so client always sees immediate fresh data
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('Surrogate-Control', 'no-store');
  next();
});

// Socket.io Setup for Real-time Messaging & Notifications
const io = new Server(server, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  }
});

const authenticateSocket = async (socket, next) => {
  try {
    let token = socket.handshake?.auth?.token;
    if (!token && socket.handshake?.headers?.authorization?.startsWith('Bearer ')) {
      token = socket.handshake.headers.authorization.split(' ')[1];
    }
    if (!token) {
      return next(new Error('Authentication error: No token provided'));
    }

    const decoded = jwt.verify(token, config.jwt.secret);
    const currentUser = await User.findById(decoded.id);
    if (!currentUser) {
      return next(new Error('Authentication error: User not found'));
    }

    socket.user = currentUser;
    socket.userId = currentUser._id.toString();
    return next();
  } catch (err) {
    return next(new Error('Authentication error: Invalid token'));
  }
};

io.use(authenticateSocket);

const registerSocketHandlers = (socket) => {
  if (socket.userId) {
    socket.join(socket.userId);
  }

  // Always join only the authenticated user's own room (ignore client-sent userId)
  socket.on('joinUser', () => {
    if (socket.userId) {
      socket.join(socket.userId);
    }
  });

  socket.on('joinConversation', async (conversationId) => {
    try {
      if (!conversationId || !socket.userId) return;
      const conversation = await Conversation.findById(conversationId);
      if (!conversation) return;
      const uid = socket.userId;
      if (
        conversation.tenant?.toString() === uid ||
        conversation.landlord?.toString() === uid
      ) {
        socket.join(conversationId);
      }
    } catch (err) {
      console.warn('joinConversation authorization error:', err.message);
    }
  });

  socket.on('sendMessage', (data) => {
    const convId = data?.conversationId;
    if (convId && socket.rooms?.has(convId)) {
      io.to(convId).emit('receiveMessage', data);
    }
  });
};

io.on('connection', registerSocketHandlers);

// Pass Socket.io instance to request object (Controllers can use req.io)
app.use((req, res, next) => {
  req.io = io;
  next();
});

// Mounting API Routes
app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/users', userRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/rent-prediction', rentPredictionRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/messaging', messageRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/saved-properties', savedPropertyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/visits', visitRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/saved-searches', savedSearchRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/reports', reportRoutes);

// Health & Root Routes
app.get('/health', (req, res) => {
  const readyState = mongoose.connection.readyState;
  const healthy = readyState === 1;
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? 'ok' : 'degraded',
    dbState: readyState
  });
});

app.get('/', (req, res) => {
  res.send('SmartRent AI API is running');
});

// Global Error Handling Middleware (Must be after all routes)
app.use(errorHandler);

module.exports = { app, server, io, authenticateSocket, registerSocketHandlers };
