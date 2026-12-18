const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const sendEmail = require('../utils/sendEmail');
const { validatePasswordLength, validateStrongPassword } = require('../utils/passwordValidator');
const config = require('../config/index');

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCK_MS = 15 * 60 * 1000;

function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

// --- LOGIN SERVICE ---
exports.loginUser = async (email, password) => {
  const lengthCheck = validatePasswordLength(password);
  if (!lengthCheck.valid) {
    const error = new Error(lengthCheck.message);
    error.statusCode = 400;
    throw error;
  }

  const cleanEmail = email ? email.toLowerCase().trim() : '';

  const user = await User.findOne({ email: cleanEmail });
  if (!user) {
    const error = new Error('Invalid email or password');
    error.statusCode = 400;
    throw error;
  }

  if (user.isSuspended) {
    const error = new Error('Your account has been suspended by an administrator.');
    error.statusCode = 403;
    throw error;
  }

  if (!user.isVerified) {
    const error = new Error('Please verify your email before logging in. If you just registered, check your email for the OTP.');
    error.statusCode = 403;
    error.needsVerification = true;
    error.email = user.email;
    throw error;
  }

  if (!user.password) {
    const error = new Error('This account uses Google Sign-In. Please click "Continue with Google".');
    error.statusCode = 400;
    throw error;
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    const error = new Error('Invalid email or password');
    error.statusCode = 400;
    throw error;
  }

  const token = jwt.sign(
    { id: user._id, role: user.role },
    config.jwt.secret,
    { expiresIn: '7d' }
  );

  return {
    token,
    user: { _id: user._id, name: user.name, email: user.email, role: user.role }
  };
};

// --- REGISTER SERVICE ---
exports.registerUser = async (name, email, password, role) => {
  if (role !== undefined && !['renter', 'owner'].includes(role)) {
    const error = new Error('Invalid role. Only renter or owner is allowed.');
    error.statusCode = 400;
    throw error;
  }
  const safeRole = role === 'owner' ? 'owner' : 'renter';

  const passwordCheck = validateStrongPassword(password);
  if (!passwordCheck.valid) {
    const error = new Error(passwordCheck.message);
    error.statusCode = 400;
    throw error;
  }

  const cleanEmail = email ? email.toLowerCase().trim() : '';

  const existingUser = await User.findOne({ email: cleanEmail });
  if (existingUser && existingUser.isVerified) {
    const error = new Error('User with this email already exists');
    error.statusCode = 400;
    throw error;
  }

  const otp = generateOtp();
  const otpHash = hashOtp(otp);
  const otpExpire = Date.now() + OTP_EXPIRY_MS;

  let user;
  if (existingUser && !existingUser.isVerified) {
    existingUser.name = name;
    existingUser.password = password;
    existingUser.role = safeRole;
    existingUser.verificationCode = otpHash;
    existingUser.verificationCodeExpire = otpExpire;
    existingUser.verificationAttempts = 0;
    existingUser.verificationLockUntil = undefined;
    user = await existingUser.save();
  } else {
    user = await User.create({
      name,
      email: cleanEmail,
      password,
      role: safeRole,
      isVerified: false,
      verificationCode: otpHash,
      verificationCodeExpire: otpExpire,
      verificationAttempts: 0
    });
  }

  sendEmail({
    email: user.email,
    subject: 'SmartRent Email Verification OTP',
    message: `Your verification code is ${otp}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #4f46e5; margin-top: 0; font-size: 22px;">SmartRent.AI Verification</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.5;">Welcome to SmartRent! Please enter the 6-digit code below to verify your email address:</p>
        <div style="text-align: center; margin: 28px 0;">
          <span style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 12px 28px; background: #eef2ff; color: #4338ca; border-radius: 8px; border: 1px dashed #6366f1;">${otp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.4;">This code is valid for 10 minutes. If you did not create an account with SmartRent, you can safely ignore this email.</p>
      </div>
    `
  }).catch((error) => {
    console.warn(`[OTP Email Warning] Could not send email immediately to ${user.email}:`, error.message);
  });

  return {
    message: 'OTP sent successfully. Please check your email.',
    email: user.email
  };
};

// --- RESEND OTP SERVICE ---
exports.resendOTP = async (email) => {
  const cleanEmail = email ? email.toLowerCase().trim() : '';
  const user = await User.findOne({ email: cleanEmail });

  if (!user || user.isVerified) {
    return {
      message: 'If an unverified account exists with this email, a new verification code has been sent.',
      email: cleanEmail
    };
  }

  const otp = generateOtp();
  user.verificationCode = hashOtp(otp);
  user.verificationCodeExpire = Date.now() + OTP_EXPIRY_MS;
  user.verificationAttempts = 0;
  user.verificationLockUntil = undefined;
  await user.save();

  sendEmail({
    email: user.email,
    subject: 'SmartRent Verification OTP (Resend)',
    message: `Your new verification code is ${otp}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #4f46e5; margin-top: 0; font-size: 22px;">SmartRent.AI Verification</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.5;">Here is your requested new verification code:</p>
        <div style="text-align: center; margin: 28px 0;">
          <span style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 12px 28px; background: #eef2ff; color: #4338ca; border-radius: 8px; border: 1px dashed #6366f1;">${otp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.4;">This code is valid for 10 minutes.</p>
      </div>
    `
  }).catch((error) => {
    console.warn(`[OTP Resend Email Warning] Could not send email immediately to ${user.email}:`, error.message);
  });

  return {
    message: 'If an unverified account exists with this email, a new verification code has been sent.',
    email: user.email
  };
};

// --- VERIFY EMAIL SERVICE ---
exports.verifyEmail = async (email, otp) => {
  const cleanEmail = email ? email.toLowerCase().trim() : '';
  const cleanOtp = otp ? otp.toString().trim() : '';

  const user = await User.findOne({ email: cleanEmail });
  if (!user) {
    const error = new Error('Invalid or expired OTP. Please check the code or request a new one.');
    error.statusCode = 400;
    throw error;
  }

  if (user.isVerified) {
    const error = new Error('This account is already verified. Please log in.');
    error.statusCode = 400;
    throw error;
  }

  if (user.verificationLockUntil && new Date(user.verificationLockUntil).getTime() > Date.now()) {
    const error = new Error('Too many failed OTP attempts. Please try again in 15 minutes or request a new OTP.');
    error.statusCode = 429;
    throw error;
  }

  const incomingHash = hashOtp(cleanOtp);
  const isExpired = !user.verificationCodeExpire || Number(user.verificationCodeExpire) <= Date.now();
  const isMatch = Boolean(user.verificationCode && user.verificationCode === incomingHash);

  if (!isMatch || isExpired) {
    user.verificationAttempts = (user.verificationAttempts || 0) + 1;
    if (user.verificationAttempts >= MAX_OTP_ATTEMPTS) {
      user.verificationLockUntil = new Date(Date.now() + OTP_LOCK_MS);
    }
    await user.save();

    if (user.verificationAttempts >= MAX_OTP_ATTEMPTS) {
      const error = new Error('Too many failed OTP attempts. Account verification locked for 15 minutes.');
      error.statusCode = 429;
      throw error;
    }

    const error = new Error('Invalid or expired OTP. Please check the code or request a new one.');
    error.statusCode = 400;
    throw error;
  }

  user.isVerified = true;
  user.verificationCode = undefined;
  user.verificationCodeExpire = undefined;
  user.verificationAttempts = 0;
  user.verificationLockUntil = undefined;
  await user.save();

  const token = jwt.sign(
    { id: user._id, role: user.role },
    config.jwt.secret,
    { expiresIn: '7d' }
  );

  return {
    token,
    user: { _id: user._id, name: user.name, email: user.email, role: user.role }
  };
};

// --- GOOGLE LOGIN SERVICE ---
exports.googleLogin = async ({ credential, accessToken }) => {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  if (!googleClientId) {
    const error = new Error('Google OAuth is not configured on the server');
    error.statusCode = 500;
    throw error;
  }

  let profile = null;

  if (credential) {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!res.ok) {
      const error = new Error('Invalid Google ID token');
      error.statusCode = 401;
      throw error;
    }
    const data = await res.json();
    if (data.aud !== googleClientId && data.azp !== googleClientId) {
      const error = new Error('Google token audience mismatch');
      error.statusCode = 401;
      throw error;
    }
    if (!data.email || (data.email_verified !== true && data.email_verified !== 'true')) {
      const error = new Error('Google account email is not verified');
      error.statusCode = 400;
      throw error;
    }
    profile = {
      googleId: data.sub,
      email: data.email,
      name: data.name,
      picture: data.picture
    };
  } else if (accessToken) {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!tokenInfoRes.ok) {
      const error = new Error('Invalid Google access token');
      error.statusCode = 401;
      throw error;
    }
    const tokenInfo = await tokenInfoRes.json();
    if (tokenInfo.aud !== googleClientId && tokenInfo.azp !== googleClientId) {
      const error = new Error('Google token audience mismatch');
      error.statusCode = 401;
      throw error;
    }

    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) {
      const error = new Error('Invalid Google access token');
      error.statusCode = 401;
      throw error;
    }
    const data = await res.json();
    if (!data.email || data.email_verified === false) {
      const error = new Error('Google account email is not verified');
      error.statusCode = 400;
      throw error;
    }
    profile = {
      googleId: data.sub,
      email: data.email,
      name: data.name,
      picture: data.picture
    };
  }

  if (!profile || !profile.email) {
    const error = new Error('Could not retrieve Google account info');
    error.statusCode = 400;
    throw error;
  }

  const cleanEmail = profile.email.toLowerCase().trim();
  let user = await User.findOne({ email: cleanEmail });

  if (user) {
    if (user.isSuspended) {
      const error = new Error('Your account has been suspended by an administrator.');
      error.statusCode = 403;
      throw error;
    }
    let changed = false;
    if (!user.googleId && profile.googleId) {
      user.googleId = profile.googleId;
      changed = true;
    }
    if (user.isSuspended) {
    const error = new Error('Your account has been suspended by an administrator.');
    error.statusCode = 403;
    throw error;
  }

  if (!user.isVerified) {
      user.isVerified = true;
      changed = true;
    }
    if (!user.profileImage && profile.picture) {
      user.profileImage = profile.picture;
      changed = true;
    }
    if (changed) await user.save();
  } else {
    user = await User.create({
      name: profile.name || cleanEmail.split('@')[0],
      email: cleanEmail,
      googleId: profile.googleId,
      authProvider: 'google',
      profileImage: profile.picture || undefined,
      role: 'renter',
      isVerified: true
    });
  }

  const token = jwt.sign(
    { id: user._id, role: user.role },
    config.jwt.secret,
    { expiresIn: '7d' }
  );

  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      profileImage: user.profileImage
    }
  };
};

// --- FORGOT PASSWORD SERVICE ---
exports.forgotPassword = async (email) => {
  const cleanEmail = email ? email.toLowerCase().trim() : '';
  const user = await User.findOne({ email: cleanEmail });

  if (!user) {
    return {
      message: 'If an account exists with this email, a verification code has been sent.',
      email: cleanEmail
    };
  }

  const otp = generateOtp();
  user.resetPasswordToken = hashOtp(otp);
  user.resetPasswordExpire = Date.now() + OTP_EXPIRY_MS;
  user.resetPasswordAttempts = 0;
  user.resetPasswordLockUntil = undefined;
  await user.save();

  sendEmail({
    email: user.email,
    subject: 'SmartRent Password Reset OTP',
    message: `Your password reset code is ${otp}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <h2 style="color: #4f46e5; margin-top: 0; font-size: 22px;">SmartRent.AI Password Reset</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.5;">You requested to reset your password. Use the 6-digit code below to set a new password:</p>
        <div style="text-align: center; margin: 28px 0;">
          <span style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 12px 28px; background: #eef2ff; color: #4338ca; border-radius: 8px; border: 1px dashed #6366f1;">${otp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.4;">This code is valid for 10 minutes. If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    `
  }).catch((err) => {
    console.warn(`[Forgot Password Email Warning] Could not send email immediately to ${user.email}:`, err.message);
  });

  return {
    message: 'If an account exists with this email, a verification code has been sent.',
    email: user.email
  };
};

// --- RESET PASSWORD WITH OTP SERVICE ---
exports.resetPasswordWithOtp = async (email, otp, newPassword) => {
  const passwordCheck = validateStrongPassword(newPassword);
  if (!passwordCheck.valid) {
    const error = new Error(passwordCheck.message);
    error.statusCode = 400;
    throw error;
  }

  const cleanEmail = email ? email.toLowerCase().trim() : '';
  const cleanOtp = otp ? otp.toString().trim() : '';

  const user = await User.findOne({ email: cleanEmail });
  if (!user) {
    const error = new Error('Invalid or expired verification code. Please check the code or request a new one.');
    error.statusCode = 400;
    throw error;
  }

  if (user.resetPasswordLockUntil && new Date(user.resetPasswordLockUntil).getTime() > Date.now()) {
    const error = new Error('Too many failed verification attempts. Please try again in 15 minutes or request a new code.');
    error.statusCode = 429;
    throw error;
  }

  const incomingHash = hashOtp(cleanOtp);
  const isExpired = !user.resetPasswordExpire || Number(user.resetPasswordExpire) <= Date.now();
  const isMatch = Boolean(user.resetPasswordToken && user.resetPasswordToken === incomingHash);

  if (!isMatch || isExpired) {
    user.resetPasswordAttempts = (user.resetPasswordAttempts || 0) + 1;
    if (user.resetPasswordAttempts >= MAX_OTP_ATTEMPTS) {
      user.resetPasswordLockUntil = new Date(Date.now() + OTP_LOCK_MS);
    }
    await user.save();

    if (user.resetPasswordAttempts >= MAX_OTP_ATTEMPTS) {
      const error = new Error('Too many failed verification attempts. Reset locked for 15 minutes.');
      error.statusCode = 429;
      throw error;
    }

    const error = new Error('Invalid or expired verification code. Please check the code or request a new one.');
    error.statusCode = 400;
    throw error;
  }

  user.password = newPassword;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  user.resetPasswordAttempts = 0;
  user.resetPasswordLockUntil = undefined;
  await user.save();

  return {
    message: 'Password updated successfully. You can now log in with your new password.'
  };
};

// --- RESET PASSWORD (LEGACY TOKEN) SERVICE ---
exports.resetPassword = async (resetToken, newPassword) => {
  const passwordCheck = validateStrongPassword(newPassword);
  if (!passwordCheck.valid) {
    const error = new Error(passwordCheck.message);
    error.statusCode = 400;
    throw error;
  }

  const user = await User.findOne({
    resetPasswordToken: hashOtp(resetToken),
    resetPasswordExpire: { $gt: Date.now() }
  });

  if (!user) {
    const error = new Error('Invalid or expired token');
    error.statusCode = 400;
    throw error;
  }

  user.password = newPassword;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  user.resetPasswordAttempts = 0;
  user.resetPasswordLockUntil = undefined;
  await user.save();

  return { message: 'Password updated successfully' };
};
