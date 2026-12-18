const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: {
      type: String,
      required: function () {
        return this.authProvider !== 'google';
      }
    },
    googleId: { type: String, sparse: true },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local'
    },
    role: {
      type: String,
      enum: ['renter', 'owner', 'admin'],
      default: 'renter'
    },
    address: { type: String },
    profileImage: { type: String },
    preferences: {
      preferredLocation: String,
      preferredType: String,
      maxBudget: Number,
      bedrooms: Number
    },
    resetPasswordToken: String,
    resetPasswordExpire: Date,
    resetPasswordAttempts: { type: Number, default: 0 },
    resetPasswordLockUntil: Date,
    isVerified: { type: Boolean, default: false },
    isSuspended: { type: Boolean, default: false },
    verificationCode: String,
    verificationCodeExpire: Date,
    verificationAttempts: { type: Number, default: 0 },
    verificationLockUntil: Date
  },
  { timestamps: true }
);

// Fixed pre-save hook (async/await standard format)
userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

module.exports = mongoose.model('User', userSchema);