const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

/**
 * Validates that a password is a non-empty string within bcrypt's 72-byte limit
 * to prevent oversized input / buffer overflow / DoS attacks.
 */
function validatePasswordLength(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, message: 'Password is required.' };
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    return {
      valid: false,
      message: `Password must not exceed ${MAX_PASSWORD_BYTES} characters/bytes.`
    };
  }

  return { valid: true };
}

/**
 * Enforces strong password policy:
 * - 8 to 72 characters/bytes
 * - At least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 symbol
 */
function validateStrongPassword(password) {
  const lengthCheck = validatePasswordLength(password);
  if (!lengthCheck.valid) return lengthCheck;

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    };
  }

  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include uppercase, lowercase, a number, and a symbol.'
    };
  }

  return { valid: true };
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_BYTES,
  validatePasswordLength,
  validateStrongPassword
};

