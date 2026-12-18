const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const rawClientUrls = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((u) => u.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([
    ...rawClientUrls,
    ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:5173'] : [])
  ])
);

const config = {
  port: process.env.PORT || 5000,
  env: process.env.NODE_ENV || 'development',
  clientUrl: rawClientUrls[0] || 'http://localhost:5173',
  allowedOrigins,
  db: {
    uri: process.env.MONGO_URI,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: '90d',
  }
};

if (!config.db.uri) {
  console.error("FATAL ERROR: MONGO_URI is not defined.");
  process.exit(1);
}

if (!config.jwt.secret) {
  console.error("FATAL ERROR: JWT_SECRET is not defined.");
  process.exit(1);
}

module.exports = config;
