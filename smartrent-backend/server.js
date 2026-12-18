const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const mongoose = require('mongoose');
const { server, io } = require('./app');
const connectDB = require('./config/db');
const config = require('./config/index');
const { startAlertScheduler, stopAlertScheduler } = require('./services/alertService');

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`${signal} received. Closing HTTP server and MongoDB connection...`);
  stopAlertScheduler();

  server.close(async () => {
    try {
      await mongoose.connection.close();
      console.log('Graceful shutdown complete.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing MongoDB connection:', err.message);
      process.exit(1);
    }
  });

  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err?.stack || err);
  shutdown('unhandledRejection');
});

async function start() {
  await connectDB();
  const PORT = process.env.PORT || config.port || 5000;
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    startAlertScheduler(io);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
