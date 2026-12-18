const express = require('express');
const router = express.Router();
const ownerController = require('../controllers/ownerController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');

router.get('/analytics', protect, restrictTo('owner'), ownerController.getOwnerAnalytics);

module.exports = router;

