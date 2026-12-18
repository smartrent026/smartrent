const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');
const { aiDescriptionRateLimiter } = require('../middlewares/rateLimiter');

router.post(
  '/listing-description',
  protect,
  restrictTo('owner', 'admin'),
  aiDescriptionRateLimiter,
  aiController.generateListingDescription
);

module.exports = router;

