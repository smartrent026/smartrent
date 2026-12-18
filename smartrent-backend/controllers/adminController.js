const mongoose = require('mongoose');
const User = require('../models/User');
const Property = require('../models/Property');
const Booking = require('../models/Booking');
const SavedProperty = require('../models/SavedProperty');
const Report = require('../models/Report');
const Visit = require('../models/Visit');
const Review = require('../models/Review');
const AuditLog = require('../models/AuditLog');
const config = require('../config/index');
const { escapeHtml } = require('../utils/notifyUser');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { clearHomeStatsCache } = require('./propertyController');
const { getAiMetrics } = require('../utils/aiLogger');

const LAHORE_AREAS = ['DHA', 'Gulberg', 'Bahria Town', 'Johar Town', 'Askari 10', 'Askari 11'];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function writeAuditLog({ action, adminId, targetType, targetId, targetLabel, details }) {
  try {
    if (!AuditLog || typeof AuditLog.create !== 'function') return;
    const isMocked = Boolean(AuditLog.create._isMockFunction || AuditLog.create.mock);
    if (!isMocked && mongoose.connection?.readyState !== 1) return;
    await AuditLog.create({
      action,
      admin: adminId,
      targetType,
      targetId,
      targetLabel: targetLabel ? String(targetLabel).slice(0, 200) : '',
      details: details ? String(details).slice(0, 500) : ''
    });
  } catch {
    // Non-blocking audit write so moderation actions never fail on log write
  }
}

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

    await writeAuditLog({
      action: 'delete_user',
      adminId: req.user._id,
      targetType: 'user',
      targetId: target._id,
      targetLabel: target.name || target.email,
      details: `Deleted ${target.role} account`
    });

    res.status(200).json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// --- GET ALL PROPERTIES ---
exports.getAllProperties = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 500 });
    const filter = {};
    if (req.query.verified === 'true') filter.verified = true;
    else if (req.query.verified === 'false') filter.verified = { $ne: true };

    const properties = await Property.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('owner', 'name email');
    const counted = await Property.countDocuments(filter);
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

// --- VERIFY / UNVERIFY PROPERTY ---
exports.verifyProperty = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid property ID' });
    }

    const property = await Property.findById(req.params.id);
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    if (req.body.verified !== undefined && typeof req.body.verified !== 'boolean') {
      return res.status(400).json({ success: false, message: 'verified must be a boolean value' });
    }

    const nextVerified =
      typeof req.body.verified === 'boolean' ? req.body.verified : !property.verified;

    property.verified = nextVerified;
    property.verifiedAt = nextVerified ? new Date() : null;
    property.verifiedBy = nextVerified ? req.user._id : null;
    if (!Array.isArray(property.verificationLog)) {
      property.verificationLog = [];
    }
    property.verificationLog.push({
      action: nextVerified ? 'verified' : 'unverified',
      by: req.user._id,
      at: new Date()
    });

    await property.save();
    clearHomeStatsCache();

    await writeAuditLog({
      action: nextVerified ? 'verify_property' : 'unverify_property',
      adminId: req.user._id,
      targetType: 'property',
      targetId: property._id,
      targetLabel: property.title,
      details: nextVerified ? 'Marked listing as verified' : 'Removed verification badge'
    });

    res.status(200).json({
      success: true,
      message: nextVerified ? 'Property marked as verified' : 'Property verification removed',
      data: { property }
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

    await writeAuditLog({
      action: 'delete_property',
      adminId: req.user._id,
      targetType: 'property',
      targetId: property._id,
      targetLabel: property.title,
      details: `Deleted property in ${property.location || 'Lahore'}`
    });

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
    await writeAuditLog({
      action: 'delete_booking',
      adminId: req.user._id,
      targetType: 'booking',
      targetId: booking._id,
      targetLabel: `Booking ${booking._id}`,
      details: 'Deleted booking record'
    });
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

    await writeAuditLog({
      action: 'role_change',
      adminId: req.user._id,
      targetType: 'user',
      targetId: user._id,
      targetLabel: user.name || user.email,
      details: `Changed role from ${existingUser.role} to ${role}`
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

// --- GET LISTING REPORTS ---
exports.getListingReports = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 30, maxLimit: 100 });
    const filter = { reportType: 'Listing Report' };
    if (req.query.status && ['open', 'reviewed', 'dismissed', 'action_taken'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const reports = await Report.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'property',
        select: 'title location status isHidden owner',
        populate: { path: 'owner', select: 'name' }
      })
      .populate('reporter', 'name');

    const counted = await Report.countDocuments(filter);
    const total = Number.isFinite(counted) ? counted : reports.length;

    res.status(200).json({
      success: true,
      data: {
        reports,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- UPDATE / ACT ON LISTING REPORT ---
exports.updateListingReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid report ID' });
    }

    const report = await Report.findById(id).populate({
      path: 'property',
      select: 'title location status isHidden owner',
      populate: { path: 'owner', select: 'name email' }
    });

    if (!report || report.reportType !== 'Listing Report') {
      return res.status(404).json({ success: false, message: 'Listing report not found' });
    }

    const { action, status } = req.body || {};
    const validActions = ['hide_listing', 'dismiss', 'notify_owner'];

    if (action && !validActions.includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid moderation action' });
    }
    if (!action && !['open', 'reviewed', 'dismissed', 'action_taken'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Provide a valid action or status' });
    }

    if (action === 'hide_listing') {
      if (report.property?._id) {
        await Property.findByIdAndUpdate(report.property._id, {
          isHidden: true,
          status: 'Rented'
        });
        clearHomeStatsCache();
      }
      report.status = 'action_taken';
      report.adminAction = 'Listing hidden from public search';
    } else if (action === 'dismiss') {
      report.status = 'dismissed';
      report.adminAction = 'Dismissed after review';
    } else if (action === 'notify_owner') {
      const ownerObj = report.property?.owner;
      if (ownerObj?._id) {
        const { notifyUser, generateEmailTemplate } = require('../utils/notifyUser');
        const safeOwnerName = escapeHtml(ownerObj.name || 'Owner');
        const safePropTitle = escapeHtml(report.property?.title || 'your property');
        const safeReason = escapeHtml(report.reason || 'Listing review');
        const emailHtml = generateEmailTemplate({
          title: 'Action Required: Listing Report Review',
          contentHtml: `
            <p>Hello <strong>${safeOwnerName}</strong>,</p>
            <p>Our moderation team received a report regarding <strong>${safePropTitle}</strong> (${safeReason}).</p>
            <p>Please review your listing details, photos, and availability status to keep information accurate for renters.</p>
          `,
          actionUrl: `${config.clientUrl}/edit-property/${report.property._id}`,
          actionText: 'Review & Update Listing'
        });

        await notifyUser({
          userId: ownerObj._id,
          userEmail: ownerObj.email,
          userName: ownerObj.name,
          text: `Admin notice: please review "${report.property?.title || 'your listing'}" (${report.reason}).`,
          type: 'system',
          io: req.io,
          emailSubject: `⚠️ SmartRent Listing Review Notice: "${report.property?.title || 'Listing'}"`,
          emailHtml
        });
      }
      report.status = 'reviewed';
      report.adminAction = 'Owner notified to review listing';
    } else {
      report.status = status;
    }

    report.reviewedBy = req.user._id;
    report.reviewedAt = new Date();
    await report.save();

    await writeAuditLog({
      action: action === 'hide_listing' ? 'hide_property' : 'report_action',
      adminId: req.user._id,
      targetType: action === 'hide_listing' ? 'property' : 'report',
      targetId: action === 'hide_listing' ? report.property?._id || report._id : report._id,
      targetLabel: report.property?.title || 'Listing report',
      details: report.adminAction || `Report status set to ${report.status}`
    });

    const plainReport =
      typeof report.toObject === 'function' ? report.toObject() : { ...(report._doc || report) };
    if (plainReport.property?.owner?.email) {
      plainReport.property.owner = {
        _id: plainReport.property.owner._id,
        name: plainReport.property.owner.name
      };
    }

    res.status(200).json({
      success: true,
      data: { report: plainReport },
      message: 'Report updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

// --- SUSPEND / REACTIVATE USER ---
exports.toggleUserSuspend = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Admins cannot suspend their own account' });
    }

    const target = await User.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const nextSuspended =
      typeof req.body?.isSuspended === 'boolean' ? req.body.isSuspended : !target.isSuspended;

    if (target.role === 'admin' && nextSuspended) {
      const activeAdmins = await User.countDocuments({ role: 'admin', isSuspended: { $ne: true } });
      if (activeAdmins <= 1) {
        return res.status(400).json({ success: false, message: 'Cannot suspend the last active admin' });
      }
    }

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { isSuspended: nextSuspended },
      { new: true }
    ).select('-password');

    await writeAuditLog({
      action: nextSuspended ? 'suspend_user' : 'reactivate_user',
      adminId: req.user._id,
      targetType: 'user',
      targetId: target._id,
      targetLabel: target.name || target.email,
      details: nextSuspended ? 'Account suspended' : 'Account reactivated'
    });

    res.status(200).json({
      success: true,
      data: { user: updated },
      message: nextSuspended ? 'User account suspended' : 'User account reactivated'
    });
  } catch (error) {
    next(error);
  }
};

// --- ADMIN ANALYTICS (CHARTS) ---
exports.getAdminAnalytics = async (req, res, next) => {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const areaFacets = {};
    LAHORE_AREAS.forEach((area, idx) => {
      areaFacets[`area_${idx}`] = [
        { $match: { location: { $regex: escapeRegex(area), $options: 'i' } } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            avgRent: { $avg: '$price' }
          }
        }
      ];
    });

    const [
      propAgg,
      userRoleAgg,
      bookingStatusAgg,
      signupAgg
    ] = await Promise.all([
      Property.aggregate([
        {
          $facet: {
            ...areaFacets,
            verification: [
              {
                $group: {
                  _id: { $cond: [{ $eq: ['$verified', true] }, 'verified', 'unverified'] },
                  count: { $sum: 1 }
                }
              }
            ]
          }
        }
      ]),
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      User.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ])
    ]);

    const facet = propAgg?.[0] || {};
    const byArea = LAHORE_AREAS.map((area, idx) => {
      const row = facet[`area_${idx}`]?.[0];
      const count = row?.count || 0;
      return {
        area,
        count,
        avgRent: count > 0 && Number.isFinite(row.avgRent) ? Math.round(row.avgRent) : 0
      };
    });

    const verMap = new Map((facet.verification || []).map((r) => [r._id, r.count]));
    const propertiesVerification = {
      verified: verMap.get('verified') || 0,
      unverified: verMap.get('unverified') || 0
    };

    const roleMap = new Map((userRoleAgg || []).map((r) => [r._id, r.count]));
    const usersByRole = {
      renter: roleMap.get('renter') || 0,
      owner: roleMap.get('owner') || 0,
      admin: roleMap.get('admin') || 0
    };

    const bookingMap = new Map((bookingStatusAgg || []).map((r) => [r._id, r.count]));
    const bookingsByStatus = {
      pending: bookingMap.get('pending') || 0,
      approved: bookingMap.get('approved') || 0,
      rejected: bookingMap.get('rejected') || 0
    };

    const signupMap = new Map((signupAgg || []).map((r) => [r._id, r.count]));
    const signupsLast30Days = [];
    for (let i = 0; i < 30; i += 1) {
      const d = new Date(thirtyDaysAgo);
      d.setDate(thirtyDaysAgo.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      signupsLast30Days.push({ date: key, count: signupMap.get(key) || 0 });
    }

    res.status(200).json({
      success: true,
      data: {
        byArea,
        usersByRole,
        propertiesVerification,
        bookingsByStatus,
        signupsLast30Days
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- ADMIN ACTIVITY FEED (LATEST ~30 EVENTS) ---
exports.getAdminActivity = async (req, res, next) => {
  try {
    const safeFind = async (promise) => {
      try {
        const resList = await promise;
        return Array.isArray(resList) ? resList : [];
      } catch {
        return [];
      }
    };

    const [auditLogs, recentUsers, recentProps, recentBookings, recentVisits] = await Promise.all([
      safeFind(AuditLog.find().sort({ createdAt: -1 }).limit(15).populate('admin', 'name').lean()),
      safeFind(User.find().sort({ createdAt: -1 }).limit(10).select('name role createdAt').lean()),
      safeFind(
        Property.find()
          .sort({ createdAt: -1 })
          .limit(10)
          .select('title location owner createdAt')
          .populate('owner', 'name')
          .lean()
      ),
      safeFind(
        Booking.find()
          .sort({ createdAt: -1 })
          .limit(10)
          .select('status property renter createdAt')
          .populate('property', 'title')
          .populate('renter', 'name')
          .lean()
      ),
      safeFind(
        Visit.find()
          .sort({ createdAt: -1 })
          .limit(10)
          .select('status type date timeSlot property renter createdAt')
          .populate('property', 'title')
          .populate('renter', 'name')
          .lean()
      )
    ]);

    const events = [];

    for (const log of auditLogs) {
      const adminName = log.admin?.name || 'Admin';
      const label = log.targetLabel || log.targetType;
      const actionMap = {
        verify_property: `${adminName} verified "${label}"`,
        unverify_property: `${adminName} removed verification from "${label}"`,
        hide_property: `${adminName} hid "${label}"`,
        delete_property: `${adminName} deleted property "${label}"`,
        role_change: `${adminName} updated role for ${label}`,
        suspend_user: `${adminName} suspended ${label}`,
        reactivate_user: `${adminName} reactivated ${label}`,
        delete_user: `${adminName} deleted user ${label}`,
        delete_booking: `${adminName} deleted a booking`,
        delete_review: `${adminName} removed a review`,
        report_action: `${adminName} updated report on "${label}"`
      };
      events.push({
        id: `audit-${log._id}`,
        kind: 'audit',
        text: actionMap[log.action] || `${adminName}: ${log.details || log.action}`,
        detail: log.details || '',
        createdAt: log.createdAt,
        link: log.targetType === 'property' && log.targetId && log.action !== 'delete_property'
          ? `/properties/${log.targetId}`
          : null,
        tab: log.targetType === 'user' ? 'users' : log.targetType === 'report' ? 'reports' : null
      });
    }

    for (const u of recentUsers) {
      events.push({
        id: `user-${u._id}`,
        kind: 'user',
        text: `${u.name || 'New user'} signed up as ${u.role || 'renter'}`,
        detail: '',
        createdAt: u.createdAt,
        link: null,
        tab: 'users'
      });
    }

    for (const p of recentProps) {
      events.push({
        id: `prop-${p._id}`,
        kind: 'property',
        text: `${p.owner?.name || 'An owner'} posted "${p.title || 'New listing'}"`,
        detail: p.location || '',
        createdAt: p.createdAt,
        link: `/properties/${p._id}`,
        tab: 'properties'
      });
    }

    for (const b of recentBookings) {
      events.push({
        id: `booking-${b._id}`,
        kind: 'booking',
        text: `${b.renter?.name || 'A renter'} booking for "${b.property?.title || 'a property'}" (${b.status})`,
        detail: '',
        createdAt: b.createdAt,
        link: b.property?._id ? `/properties/${b.property._id}` : null,
        tab: 'bookings'
      });
    }

    for (const v of recentVisits) {
      events.push({
        id: `visit-${v._id}`,
        kind: 'visit',
        text: `${v.renter?.name || 'A renter'} requested a ${v.type || 'in-person'} visit for "${v.property?.title || 'a property'}"`,
        detail: v.status || '',
        createdAt: v.createdAt,
        link: v.property?._id ? `/properties/${v.property._id}` : null,
        tab: 'visits'
      });
    }

    events.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    res.status(200).json({
      success: true,
      data: {
        events: events.slice(0, 30)
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- GET ALL VISITS (ADMIN) ---
exports.getAllVisits = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const filter = {};
    const allowedStatuses = ['pending', 'confirmed', 'rescheduled', 'declined', 'cancelled', 'completed'];
    if (req.query.status && allowedStatuses.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const visits = await Visit.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('property', 'title location')
      .populate('renter', 'name email')
      .populate('owner', 'name email');

    const counted = await Visit.countDocuments(filter);
    const total = Number.isFinite(counted) ? counted : visits.length;

    res.status(200).json({
      success: true,
      data: {
        visits,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- GET ALL REVIEWS (ADMIN) ---
exports.getAllReviews = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const filter = {};
    const ratingNum = Number(req.query.rating);
    if (Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5) {
      filter.rating = ratingNum;
    }

    const reviews = await Review.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('property', 'title location')
      .populate('reviewer', 'name email')
      .populate('owner', 'name');

    const counted = await Review.countDocuments(filter);
    const total = Number.isFinite(counted) ? counted : reviews.length;

    res.status(200).json({
      success: true,
      data: {
        reviews,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// --- SYSTEM & AI HEALTH (ADMIN) ---
exports.getSystemHealth = async (req, res, next) => {
  try {
    const stateMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
    const readyState = mongoose.connection?.readyState ?? 0;

    res.status(200).json({
      success: true,
      data: {
        dbState: stateMap[readyState] || 'unknown',
        dbOk: readyState === 1,
        uptimeSeconds: Math.round(process.uptime()),
        aiMetrics: getAiMetrics()
      }
    });
  } catch (error) {
    next(error);
  }
};
