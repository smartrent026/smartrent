const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const {
  authRateLimiter,
  loginAndForgotRateLimiter,
  registerAndResendRateLimiter,
  otpVerifyRateLimiter
} = require('../middlewares/rateLimiter');

// Authentication Routes
router.post('/register', registerAndResendRateLimiter, authController.register);
router.post('/login', loginAndForgotRateLimiter, authController.login);
router.post('/google', authRateLimiter, authController.googleAuth);
router.post('/resend-otp', registerAndResendRateLimiter, authController.resendOTP);
router.post('/verify-email', otpVerifyRateLimiter, authController.verifyEmail);
router.post('/forgot-password', loginAndForgotRateLimiter, authController.forgotPassword);
router.post('/reset-password', otpVerifyRateLimiter, authController.resetPassword);
router.post('/reset-password/:token', otpVerifyRateLimiter, authController.resetPassword);

module.exports = router;
