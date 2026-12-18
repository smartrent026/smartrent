const express = require('express');
const router = express.Router();
const propertyController = require('../controllers/propertyController');
const reviewController = require('../controllers/reviewController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');
const { homeStatsRateLimiter, compareRateLimiter, ownerWriteRateLimiter } = require('../middlewares/rateLimiter');
const upload = require('../config/cloudinary'); // Multer/Cloudinary setup import kiya

router.get('/home-stats', homeStatsRateLimiter, propertyController.getHomeStats);
router.get('/compare', compareRateLimiter, propertyController.compareProperties);

router
  .route('/')
  .get(propertyController.getAllProperties)
  .post(
    protect, 
    restrictTo('owner', 'admin'), 
    upload.array('images', 5), // Create Property par image upload middleware
    propertyController.createProperty
  );

router.get('/:id/reviews', reviewController.getPropertyReviews);

router.patch(
  '/:id/status',
  protect,
  restrictTo('owner'),
  ownerWriteRateLimiter,
  propertyController.updatePropertyStatus
);

router
  .route('/:id')
  .get(propertyController.getPropertyById)
  .put(
    protect, 
    restrictTo('owner', 'admin'), 
    upload.array('images', 5), // Update Property par image upload middleware
    propertyController.updateProperty
  )
  .delete(
    protect, 
    restrictTo('owner', 'admin'), 
    propertyController.deleteProperty
  );

module.exports = router;