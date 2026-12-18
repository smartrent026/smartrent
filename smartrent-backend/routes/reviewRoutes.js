const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/reviewController');
const { protect } = require('../middlewares/authMiddleware');
const { reviewWriteRateLimiter } = require('../middlewares/rateLimiter');

router.get('/eligibility', protect, reviewController.checkEligibility);

router.post('/', protect, reviewWriteRateLimiter, reviewController.createReview);

router
  .route('/:id')
  .patch(protect, reviewWriteRateLimiter, reviewController.updateReview)
  .delete(protect, reviewWriteRateLimiter, reviewController.deleteReview);

router
  .route('/:id/reply')
  .post(protect, reviewWriteRateLimiter, reviewController.replyToReview)
  .patch(protect, reviewWriteRateLimiter, reviewController.replyToReview);

module.exports = router;
