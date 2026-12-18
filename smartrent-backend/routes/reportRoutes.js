const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { protect } = require('../middlewares/authMiddleware');
const { reportWriteRateLimiter } = require('../middlewares/rateLimiter');

router.post('/', protect, reportWriteRateLimiter, reportController.createListingReport);

module.exports = router;

