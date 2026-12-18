const express = require('express');
const router = express.Router();
const visitController = require('../controllers/visitController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');
const { visitWriteRateLimiter } = require('../middlewares/rateLimiter');

router.get('/slots', visitController.getTakenSlots);

router
  .route('/')
  .get(protect, visitController.getVisits)
  .post(protect, restrictTo('renter'), visitWriteRateLimiter, visitController.createVisit);

router.patch('/:id', protect, visitWriteRateLimiter, visitController.updateVisit);

module.exports = router;
