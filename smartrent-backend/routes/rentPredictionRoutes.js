const express = require('express');
const router = express.Router();
const rentPredictionController = require('../controllers/rentPredictionController');
const { rentPredictionRateLimiter } = require('../middlewares/rateLimiter');

router.post('/', rentPredictionRateLimiter, rentPredictionController.predictRent);

module.exports = router;