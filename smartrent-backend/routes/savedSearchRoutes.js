const express = require('express');
const router = express.Router();
const savedSearchController = require('../controllers/savedSearchController');
const { protect } = require('../middlewares/authMiddleware');
const { savedSearchWriteRateLimiter } = require('../middlewares/rateLimiter');

router.get('/unsubscribe/:token', savedSearchController.unsubscribeEmailAlerts);

router.use(protect);

router
  .route('/')
  .get(savedSearchController.getSavedSearches)
  .post(savedSearchWriteRateLimiter, savedSearchController.createSavedSearch);

router
  .route('/:id')
  .patch(savedSearchWriteRateLimiter, savedSearchController.updateSavedSearch)
  .delete(savedSearchWriteRateLimiter, savedSearchController.deleteSavedSearch);

module.exports = router;

