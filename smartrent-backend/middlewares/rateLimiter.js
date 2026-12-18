const getClientIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

/**
 * Creates a fixed-window in-memory rate limiter middleware.
 */
function createRateLimiter({
  windowMs = 60 * 1000,
  max = 15,
  message = 'Too many attempts. Please try again after 1 minute.',
  keyGenerator = getClientIp
} = {}) {
  const hits = new Map();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const key = keyGenerator(req);
    let entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message
      });
    }

    // Periodically prune expired keys to keep memory bounded
    if (hits.size > 1000) {
      for (const [k, v] of hits.entries()) {
        if (now > v.resetAt) hits.delete(k);
      }
    }

    next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

const loginAndForgotRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) =>
    `${getClientIp(req)}:${String(req.body?.email || '').trim().toLowerCase()}`,
  message: 'Too many login or password reset attempts. Please wait 15 minutes and try again.'
});

const registerAndResendRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: getClientIp,
  message: 'Too many registration or OTP resend requests. Please wait 15 minutes and try again.'
});

const otpVerifyRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: getClientIp,
  message: 'Too many verification attempts. Please wait 15 minutes and try again.'
});

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.'
});

const baseAuthReset = authRateLimiter.reset;
function resetAuthRateLimiters() {
  loginAndForgotRateLimiter.reset();
  registerAndResendRateLimiter.reset();
  otpVerifyRateLimiter.reset();
  baseAuthReset();
}
authRateLimiter.reset = resetAuthRateLimiters;

const chatRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many chat requests. Please wait a minute and try again.'
});

const rentPredictionRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many rent prediction requests. Please wait a minute and try again.'
});

const homeStatsRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many requests for home statistics. Please wait a minute and try again.'
});

const compareRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many comparison requests. Please wait a minute and try again.'
});

const adminWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many admin write requests. Please wait a minute and try again.'
});

const visitWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many visit requests. Please wait a minute and try again.'
});

const reviewWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many review requests. Please wait a minute and try again.'
});

const ownerWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many property status updates. Please wait a minute and try again.'
});

const savedSearchWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many saved search requests. Please wait a minute and try again.'
});

const aiDescriptionRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many AI description requests. Please wait a minute and try again.'
});

const reportWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many report submissions. Please wait a minute and try again.'
});

module.exports = {
  createRateLimiter,
  authRateLimiter,
  loginAndForgotRateLimiter,
  registerAndResendRateLimiter,
  otpVerifyRateLimiter,
  resetAuthRateLimiters,
  chatRateLimiter,
  rentPredictionRateLimiter,
  homeStatsRateLimiter,
  compareRateLimiter,
  adminWriteRateLimiter,
  visitWriteRateLimiter,
  reviewWriteRateLimiter,
  ownerWriteRateLimiter,
  savedSearchWriteRateLimiter,
  aiDescriptionRateLimiter,
  reportWriteRateLimiter
};

