const multer = require('multer');

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);
  let message = err.message || 'Internal Server Error';

  if (err.name === 'MulterError' || err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      const limitMb = req.uploadMaxSizeMB || 5;
      message = `File too large. Maximum allowed size is ${limitMb} MB.`;
    } else {
      statusCode = 400;
      message = err.message || 'Invalid file upload';
    }
  } else if (err.isMulterFileFilter) {
    statusCode = 400;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    const messages = Object.values(err.errors).map(val => val.message);
    message = messages.join('. ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'resource'} ID`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const dupField = err.keyValue ? Object.keys(err.keyValue).join(', ') : 'field';
    message = `Duplicate value for ${dupField}`;
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Session expired. Please log in again.';
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid session token. Please log in again.';
  }

  if (statusCode >= 500) {
    console.error(err.stack);
  }

  res.status(statusCode).json({
    success: false,
    message: message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : null
  });
};

module.exports = errorHandler;