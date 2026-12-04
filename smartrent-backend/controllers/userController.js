const User = require('../models/User');

exports.getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    res.status(200).json({
      success: true,
      data: { user }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { name, address, profileImage, preferences } = req.body;

    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (name) user.name = name;
    if (address !== undefined) user.address = address;
    if (profileImage !== undefined) user.profileImage = profileImage;
    if (preferences) user.preferences = { ...user.preferences, ...preferences };

    await user.save();
    user.password = undefined;

    res.status(200).json({
      success: true,
      data: { user }
    });
  } catch (error) {
    next(error);
  }
};

exports.switchRole = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin role cannot be switched from profile'
      });
    }

    const requestedRole = req.body?.role;
    const targetRole = requestedRole || (user.role === 'owner' ? 'renter' : 'owner');

    if (!['renter', 'owner'].includes(targetRole)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role. You can only switch between renter and owner.'
      });
    }

    user.role = targetRole;
    await user.save();
    user.password = undefined;

    res.status(200).json({
      success: true,
      message: `Role switched to ${targetRole}`,
      data: { user }
    });
  } catch (error) {
    next(error);
  }
};