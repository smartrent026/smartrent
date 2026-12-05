/**
 * Creates a fixed-window in-memory rate limiter middleware.
 */
function createRateLimiter({
  windowMs = 60 * 1000,
  max = 15,
  message = 'Too many attempts. Please try again after 1 minute.'
} = {}) {
  const hits = new Map();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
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

const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many authentication attempts. Please wait 1 minute and try again.'
});

module.exports = {
  createRateLimiter,
  authRateLimiter
};

