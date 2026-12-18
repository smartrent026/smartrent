const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');
const { adminWriteRateLimiter } = require('../middlewares/rateLimiter');

router.use(protect, restrictTo('admin'));

router.get('/stats', adminController.getAdminStats);
router.get('/analytics', adminController.getAdminAnalytics);
router.get('/activity', adminController.getAdminActivity);
router.get('/system-health', adminController.getSystemHealth);
router.get('/users', adminController.getAllUsers);
router.patch('/users/:id/role', adminWriteRateLimiter, adminController.updateUserRole);
router.put('/users/:id/role', adminWriteRateLimiter, adminController.updateUserRole);
router.patch('/users/:id/suspend', adminWriteRateLimiter, adminController.toggleUserSuspend);
router.delete('/users/:id', adminWriteRateLimiter, adminController.deleteUser);
router.get('/properties', adminController.getAllProperties);
router.patch('/properties/:id/verify', adminWriteRateLimiter, adminController.verifyProperty);
router.delete('/properties/:id', adminWriteRateLimiter, adminController.deleteProperty);
router.get('/bookings', adminController.getAllBookings);
router.delete('/bookings/:id', adminController.deleteBooking);
router.get('/visits', adminController.getAllVisits);
router.get('/reviews', adminController.getAllReviews);
router.get('/reports', adminController.getListingReports);
router.patch('/reports/:id', adminWriteRateLimiter, adminController.updateListingReport);
router.post('/reports', adminController.generateReport);

module.exports = router;