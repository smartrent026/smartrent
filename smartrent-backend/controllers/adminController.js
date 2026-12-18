const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const Report = require('../models/Report');
const config = require('../config/index');
const { escapeHtml } = require('../utils/notifyUser');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

exports.getAdminStats = async (req, res, next) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalProperties = await Property.countDocuments();
    const totalBookings = await Booking.countDocuments();

    const bookings = (await Booking.find({ status: 'approved' })) || [];
    const totalRevenue = bookings.reduce((acc, curr) => acc + (curr.totalPrice || 0), 0);

    res.status(200).json({
      success: true,
      data: {
        totalUsers,
        totalProperties,
        totalBookings,
        totalRevenue
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.getAllUsers = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const users = await User.find()
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    const counted = await User.countDocuments();
    const total = Number.isFinite(counted) ? counted : users.length;

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.generateReport = async (req, res, next) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalProperties = await Property.countDocuments();
    const totalBookings = await Booking.countDocuments();

    const approvedBookings = (await Booking.find({ status: 'approved' })) || [];
    const totalRevenue = approvedBookings.reduce((acc, curr) => acc + (curr.totalPrice || 0), 0);

    const report = await Report.create({
      generatedBy: req.user._id,
      reportType: 'System Analytics',
      metrics: { totalUsers, totalProperties, totalBookings, totalRevenue }
    });

    res.status(201).json({ success: true, data: { report } });
  } catch (error) {
    next(error);
  }
};

// --- DELETE USER ---
exports.deleteUser = async (req, res, next) => {
  try {
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Admins cannot delete their own account' });
    }

    const target = await User.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (target.role === 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        return res.status(400).json({ success: false, message: 'Cannot delete the last remaining admin' });
      }
    }

    await User.findByIdAndDelete(req.params.id);

    const ownedProps = (await Property.find({ owner: req.params.id }).select('_id')) || [];
    const ownedPropIds = ownedProps.map((p) => p._id);
    await Property.deleteMany({ owner: req.params.id });
    if (ownedPropIds.length > 0) {
      await Booking.deleteMany({ property: { $in: ownedPropIds } });
      await SavedProperty.deleteMany({ property: { $in: ownedPropIds } });
    }
    await Booking.deleteMany({ renter: req.params.id });
    await SavedProperty.deleteMany({ tenant: req.params.id });

    res.status(200).json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// --- GET ALL PROPERTIES ---
exports.getAllProperties = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 500 });
    const properties = await Property.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('owner', 'name email');
    const counted = await Property.countDocuments();
    const total = Number.isFinite(counted) ? counted : properties.length;

    res.status(200).json({
      success: true,
      data: {
        properties,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- DELETE PROPERTY ---
exports.deleteProperty = async (req, res, next) => {
  try {
    const property = await Property.findByIdAndDelete(req.params.id);
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }
    await Booking.deleteMany({ property: req.params.id });
    await SavedProperty.deleteMany({ property: req.params.id });

    res.status(200).json({ success: true, message: 'Property deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// --- GET ALL BOOKINGS ---
exports.getAllBookings = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const bookings = await Booking.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('property', 'title location')
      .populate('renter', 'name email');
    const counted = await Booking.countDocuments();
    const total = Number.isFinite(counted) ? counted : bookings.length;

    res.status(200).json({
      success: true,
      data: {
        bookings,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- DELETE BOOKING ---
exports.deleteBooking = async (req, res, next) => {
  try {
    const booking = await Booking.findByIdAndDelete(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }
    res.status(200).json({ success: true, message: 'Booking deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// --- UPDATE USER ROLE ---
exports.updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['renter', 'owner', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role. Must be renter, owner, or admin' });
    }

    if (req.params.id === req.user._id.toString() && role !== 'admin') {
      return res.status(400).json({ success: false, message: 'Admins cannot demote their own account' });
    }

    const existingUser = await User.findById(req.params.id);
    if (!existingUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (existingUser.role === 'admin' && role !== 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        return res.status(400).json({ success: false, message: 'Cannot demote the last remaining admin' });
      }
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true, runValidators: true }
    ).select('-password');

    const { notifyUser, generateEmailTemplate } = require('../utils/notifyUser');
    const safeName = escapeHtml(user.name);
    const safeRole = escapeHtml(role);

    const roleEmailHtml = generateEmailTemplate({
      title: 'Account Role Updated',
      contentHtml: `
        <p>Hello <strong>${safeName}</strong>,</p>
        <p>An administrator has updated your SmartRent account permissions.</p>
        <div class="info-box">
          <p style="margin: 0; color: #6366f1; font-weight: 800; font-size: 16px; text-transform: uppercase;">
            New Role: ${safeRole}
          </p>
        </div>
        <p>You can now access all features associated with the <strong>${safeRole}</strong> role.</p>
      `,
      actionUrl: `${config.clientUrl}/profile`,
      actionText: 'View My Profile'
    });

    await notifyUser({
      userId: user._id,
      userEmail: user.email,
      userName: user.name,
      text: `Your account role has been updated to "${role}".`,
      type: 'system',
      io: req.io,
      emailSubject: `🛡️ SmartRent Account Role Updated to ${role.toUpperCase()}`,
      emailHtml: roleEmailHtml
    });

    res.status(200).json({
      success: true,
      data: { user },
      message: `User role updated to ${role} successfully`
    });
  } catch (error) {
    next(error);
  }
};
