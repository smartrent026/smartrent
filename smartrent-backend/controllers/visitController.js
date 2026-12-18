const mongoose = require('mongoose');
const Visit = require('../models/Visit');
const Property = require('../models/Property');
const config = require('../config/index');
const { notifyUser, generateEmailTemplate, escapeHtml } = require('../utils/notifyUser');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const DAY_MS = 24 * 60 * 60 * 1000;

const VISIT_TIME_SLOTS =
  Array.isArray(Visit.VISIT_TIME_SLOTS) && Visit.VISIT_TIME_SLOTS.length > 0
    ? Visit.VISIT_TIME_SLOTS
    : [
        '09:00-10:00',
        '10:00-11:00',
        '11:00-12:00',
        '12:00-13:00',
        '14:00-15:00',
        '15:00-16:00',
        '16:00-17:00',
        '17:00-18:00'
      ];

const VISIT_TYPES =
  Array.isArray(Visit.VISIT_TYPES) && Visit.VISIT_TYPES.length > 0
    ? Visit.VISIT_TYPES
    : ['in-person', 'video'];

const VISIT_STATUSES =
  Array.isArray(Visit.VISIT_STATUSES) && Visit.VISIT_STATUSES.length > 0
    ? Visit.VISIT_STATUSES
    : ['pending', 'confirmed', 'rescheduled', 'declined', 'cancelled', 'completed'];

function parseNormalizedUtcDate(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      return null;
    }
    return dt;
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
}

function getTodayStartUtcMs() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function isValidFutureVisitDate(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return false;
  const todayStart = getTodayStartUtcMs();
  const dateMs = dateObj.getTime();
  return dateMs > todayStart && dateMs <= todayStart + 30 * DAY_MS;
}

function formatUtcDateLabel(dateVal) {
  const dt = dateVal instanceof Date ? dateVal : new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function sanitizeNote(raw, maxLen = 500) {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    const err = new Error('Note must be text');
    err.statusCode = 400;
    throw err;
  }
  const stripped = raw.replace(/<[^>]*>/g, '').trim();
  if (raw.trim().length > maxLen || stripped.length > maxLen) {
    const err = new Error(`Note cannot exceed ${maxLen} characters`);
    err.statusCode = 400;
    throw err;
  }
  return stripped;
}

function pickPublicUser(userVal) {
  if (!userVal) return null;
  if (typeof userVal === 'object' && userVal._id) {
    return {
      _id: userVal._id,
      name: userVal.name || 'SmartRent User'
    };
  }
  return userVal;
}

function formatVisitForResponse(doc) {
  if (!doc) return null;
  const plain =
    typeof doc.toObject === 'function'
      ? doc.toObject()
      : doc._doc
      ? { ...doc._doc }
      : { ...doc };

  return {
    ...plain,
    renter: pickPublicUser(plain.renter),
    owner: pickPublicUser(plain.owner)
  };
}

// Public: return already-confirmed time slots for a property's owner on a given date
exports.getTakenSlots = async (req, res, next) => {
  try {
    const propertyId = req.query.property || req.query.propertyId;
    const rawDate = req.query.date;

    if (!propertyId || !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Valid property ID is required' });
    }

    const dayDate = parseNormalizedUtcDate(rawDate);
    if (!dayDate) {
      return res.status(400).json({ success: false, message: 'Valid date (YYYY-MM-DD) is required' });
    }

    const property = await Property.findById(propertyId).select('owner');
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const confirmedVisits = await Visit.find({
      owner: property.owner,
      date: dayDate,
      status: 'confirmed'
    }).select('timeSlot');

    const takenSlots = Array.from(
      new Set((confirmedVisits || []).map((v) => v.timeSlot).filter(Boolean))
    );

    res.status(200).json({
      success: true,
      data: {
        date: formatUtcDateLabel(dayDate),
        allowedSlots: VISIT_TIME_SLOTS,
        takenSlots
      }
    });
  } catch (error) {
    next(error);
  }
};

// Renter: schedule a new property visit
exports.createVisit = async (req, res, next) => {
  try {
    const propertyId = req.body.propertyId || req.body.property;
    const { date, timeSlot, type = 'in-person', note } = req.body;

    if (!propertyId || !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Valid property ID is required' });
    }

    const visitDate = parseNormalizedUtcDate(date);
    if (!visitDate || !isValidFutureVisitDate(visitDate)) {
      return res.status(400).json({
        success: false,
        message: 'Visit date must be in the future and within the next 30 days'
      });
    }

    if (!timeSlot || !VISIT_TIME_SLOTS.includes(timeSlot)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid visit time slot selected'
      });
    }

    if (!VISIT_TYPES.includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'Visit type must be in-person or video'
      });
    }

    const cleanNote = sanitizeNote(note, 500);

    const property = await Property.findById(propertyId).populate('owner', 'name email');
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const ownerId = property.owner?._id?.toString() || property.owner?.toString();
    if (!ownerId) {
      return res.status(400).json({ success: false, message: 'Property owner could not be resolved' });
    }

    if (ownerId === req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Owners cannot schedule a visit for their own property'
      });
    }

    const slotConflict = await Visit.findOne({
      owner: ownerId,
      date: visitDate,
      timeSlot,
      status: 'confirmed'
    });
    if (slotConflict) {
      return res.status(409).json({
        success: false,
        message: 'This time slot is already confirmed for another visit with the owner'
      });
    }

    const duplicatePending = await Visit.findOne({
      property: propertyId,
      renter: req.user._id,
      status: 'pending'
    });
    if (duplicatePending) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending visit request for this property'
      });
    }

    const visit = await Visit.create({
      property: propertyId,
      renter: req.user._id,
      owner: ownerId,
      date: visitDate,
      timeSlot,
      type,
      status: 'pending',
      note: cleanNote
    });

    const dateLabel = formatUtcDateLabel(visitDate);
    const safeTitle = escapeHtml(property.title);
    const safeLocation = escapeHtml(property.location);
    const safeRenterName = escapeHtml(req.user.name);
    const safeType = escapeHtml(type === 'video' ? 'Video Tour' : 'In-person Visit');
    const safeSlot = escapeHtml(timeSlot);
    const safeNoteHtml = cleanNote ? `<p style="margin: 8px 0 0;">📝 <strong>Note:</strong> ${escapeHtml(cleanNote)}</p>` : '';

    if (property.owner) {
      const ownerEmailHtml = generateEmailTemplate({
        title: 'New Visit Request Received',
        contentHtml: `
          <p>Hello <strong>${escapeHtml(property.owner.name)}</strong>,</p>
          <p>A renter has requested a property visit:</p>
          <div class="info-box">
            <p style="margin: 0 0 8px; color: #ffffff; font-weight: bold; font-size: 15px;">${safeTitle}</p>
            <p style="margin: 0 0 6px;">📍 <strong>Location:</strong> ${safeLocation}</p>
            <p style="margin: 0 0 6px;">👤 <strong>Renter:</strong> ${safeRenterName}</p>
            <p style="margin: 0 0 6px;">📅 <strong>Date:</strong> ${escapeHtml(dateLabel)} (${safeSlot})</p>
            <p style="margin: 0;">🏠 <strong>Format:</strong> ${safeType}</p>
            ${safeNoteHtml}
          </div>
          <p>Open your Visits dashboard to confirm, decline, or propose another time.</p>
        `,
        actionUrl: `${config.clientUrl}/visits`,
        actionText: 'Manage Visit Requests'
      });

      await notifyUser({
        userId: property.owner._id || ownerId,
        userEmail: property.owner.email,
        userName: property.owner.name,
        text: `New ${type} visit request from ${req.user.name} for "${property.title}" on ${dateLabel} (${timeSlot})`,
        type: 'booking',
        io: req.io,
        emailSubject: `📅 New Visit Request: "${property.title}"`,
        emailHtml: ownerEmailHtml
      });
    }

    const responseVisit = formatVisitForResponse(visit);
    responseVisit.property = {
      _id: property._id,
      title: property.title,
      location: property.location,
      images: property.images,
      price: property.price,
      propertyType: property.propertyType
    };
    responseVisit.renter = { _id: req.user._id, name: req.user.name };
    if (property.owner && typeof property.owner === 'object') {
      responseVisit.owner = { _id: property.owner._id, name: property.owner.name };
    }

    res.status(201).json({
      success: true,
      data: { visit: responseVisit }
    });
  } catch (error) {
    next(error);
  }
};

// Participant: list own visits (as renter or owner), paginated
exports.getVisits = async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 12, maxLimit: 50 });
    const query = {
      $or: [{ renter: req.user._id }, { owner: req.user._id }]
    };

    if (req.query.status) {
      if (!VISIT_STATUSES.includes(req.query.status)) {
        return res.status(400).json({ success: false, message: 'Invalid visit status filter' });
      }
      query.status = req.query.status;
    }

    const docs = await Visit.find(query)
      .sort({ date: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('property', 'title location images price propertyType')
      .populate('renter', 'name')
      .populate('owner', 'name');

    const counted = await Visit.countDocuments(query);
    const visits = (docs || []).map(formatVisitForResponse);
    const total = Number.isFinite(counted) ? counted : visits.length;

    res.status(200).json({
      success: true,
      count: visits.length,
      data: {
        visits,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

// Participant: owner confirms/declines/reschedules/completes; renter accepts proposal or cancels
exports.updateVisit = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid visit ID' });
    }

    const visit = await Visit.findById(id)
      .populate('property', 'title location images price propertyType')
      .populate('renter', 'name email')
      .populate('owner', 'name email');

    if (!visit) {
      return res.status(404).json({ success: false, message: 'Visit not found' });
    }

    const uid = req.user._id.toString();
    const ownerId = visit.owner?._id?.toString() || visit.owner?.toString();
    const renterId = visit.renter?._id?.toString() || visit.renter?.toString();
    const isOwner = ownerId === uid;
    const isRenter = renterId === uid;

    if (!isOwner && !isRenter) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to access or update this visit'
      });
    }

    const { action, date, timeSlot, note } = req.body;
    const cleanNote = note !== undefined ? sanitizeNote(note, 500) : '';

    let notificationText = '';
    let emailTitle = '';
    let emailBodyIntro = '';

    if (action === 'confirm') {
      if (!isOwner) {
        return res.status(403).json({ success: false, message: 'Only the property owner can confirm a visit' });
      }
      if (visit.status !== 'pending') {
        return res.status(400).json({ success: false, message: 'Only pending visits can be confirmed' });
      }
      const conflict = await Visit.findOne({
        _id: { $ne: visit._id },
        owner: ownerId,
        date: visit.date,
        timeSlot: visit.timeSlot,
        status: 'confirmed'
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'You already have another confirmed visit in this time slot'
        });
      }
      visit.status = 'confirmed';
      visit.rescheduleProposal = null;
      emailTitle = 'Visit Confirmed';
      emailBodyIntro = 'Good news! Your property visit has been confirmed by the owner.';
      notificationText = `Your visit for "${visit.property?.title || 'property'}" on ${formatUtcDateLabel(visit.date)} (${visit.timeSlot}) has been confirmed.`;
    } else if (action === 'decline') {
      if (!isOwner) {
        return res.status(403).json({ success: false, message: 'Only the property owner can decline a visit' });
      }
      if (!['pending', 'rescheduled'].includes(visit.status)) {
        return res.status(400).json({ success: false, message: 'This visit can no longer be declined' });
      }
      visit.status = 'declined';
      emailTitle = 'Visit Declined';
      emailBodyIntro = 'The property owner declined this visit request. You can pick another available slot.';
      notificationText = `Your visit request for "${visit.property?.title || 'property'}" on ${formatUtcDateLabel(visit.date)} was declined.`;
    } else if (action === 'reschedule') {
      if (!isOwner) {
        return res.status(403).json({ success: false, message: 'Only the property owner can propose a new visit time' });
      }
      if (!['pending', 'confirmed'].includes(visit.status)) {
        return res.status(400).json({ success: false, message: 'Cannot reschedule a visit in its current state' });
      }
      const proposedDate = parseNormalizedUtcDate(date);
      if (!proposedDate || !isValidFutureVisitDate(proposedDate)) {
        return res.status(400).json({
          success: false,
          message: 'Proposed date must be in the future and within the next 30 days'
        });
      }
      if (!timeSlot || !VISIT_TIME_SLOTS.includes(timeSlot)) {
        return res.status(400).json({ success: false, message: 'Invalid proposed time slot' });
      }
      const conflict = await Visit.findOne({
        _id: { $ne: visit._id },
        owner: ownerId,
        date: proposedDate,
        timeSlot,
        status: 'confirmed'
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'Proposed time slot is already confirmed for another visit'
        });
      }
      visit.status = 'rescheduled';
      visit.rescheduleProposal = {
        date: proposedDate,
        timeSlot,
        note: cleanNote,
        proposedBy: req.user._id,
        proposedAt: new Date()
      };
      emailTitle = 'New Visit Time Proposed';
      emailBodyIntro = `The owner proposed a new visit time: ${formatUtcDateLabel(proposedDate)} (${timeSlot}).`;
      notificationText = `Owner proposed a new visit time for "${visit.property?.title || 'property'}": ${formatUtcDateLabel(proposedDate)} (${timeSlot}).`;
    } else if (action === 'complete') {
      if (!isOwner) {
        return res.status(403).json({ success: false, message: 'Only the property owner can mark a visit completed' });
      }
      if (visit.status !== 'confirmed') {
        return res.status(400).json({ success: false, message: 'Only confirmed visits can be marked completed' });
      }
      visit.status = 'completed';
      emailTitle = 'Visit Completed';
      emailBodyIntro = 'Your property visit has been marked as completed.';
      notificationText = `Your visit for "${visit.property?.title || 'property'}" has been marked completed.`;
    } else if (action === 'accept_reschedule') {
      if (!isRenter) {
        return res.status(403).json({ success: false, message: 'Only the renter can accept a proposed time' });
      }
      if (
        visit.status !== 'rescheduled' ||
        !visit.rescheduleProposal?.date ||
        !visit.rescheduleProposal?.timeSlot
      ) {
        return res.status(400).json({ success: false, message: 'No reschedule proposal available to accept' });
      }
      const proposedDate = parseNormalizedUtcDate(visit.rescheduleProposal.date);
      const proposedSlot = visit.rescheduleProposal.timeSlot;
      const conflict = await Visit.findOne({
        _id: { $ne: visit._id },
        owner: ownerId,
        date: proposedDate,
        timeSlot: proposedSlot,
        status: 'confirmed'
      });
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'That proposed time slot was just booked. Please schedule a new visit.'
        });
      }
      visit.date = proposedDate;
      visit.timeSlot = proposedSlot;
      visit.status = 'confirmed';
      visit.rescheduleProposal = null;
      emailTitle = 'Rescheduled Visit Accepted';
      emailBodyIntro = `The renter accepted your proposed visit time (${formatUtcDateLabel(proposedDate)} at ${proposedSlot}).`;
      notificationText = `${visit.renter?.name || 'Renter'} accepted the new visit time for "${visit.property?.title || 'property'}": ${formatUtcDateLabel(proposedDate)} (${proposedSlot}).`;
    } else if (action === 'cancel') {
      if (!isRenter) {
        return res.status(403).json({ success: false, message: 'Only the renter can cancel this visit' });
      }
      if (!['pending', 'confirmed', 'rescheduled'].includes(visit.status)) {
        return res.status(400).json({ success: false, message: 'This visit cannot be cancelled' });
      }
      visit.status = 'cancelled';
      emailTitle = 'Visit Cancelled';
      emailBodyIntro = 'The renter has cancelled this scheduled property visit.';
      notificationText = `${visit.renter?.name || 'Renter'} cancelled the visit for "${visit.property?.title || 'property'}" (${formatUtcDateLabel(visit.date)}, ${visit.timeSlot}).`;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Invalid action. Use confirm, decline, reschedule, complete, accept_reschedule, or cancel'
      });
    }

    await visit.save();

    const recipient = isOwner ? visit.renter : visit.owner;
    const recipientId = recipient?._id || (isOwner ? renterId : ownerId);
    const propTitle = visit.property?.title || 'Rental property';
    const propLocation = visit.property?.location || '';

    if (recipientId) {
      const emailHtml = generateEmailTemplate({
        title: emailTitle,
        contentHtml: `
          <p>Hello <strong>${escapeHtml(recipient?.name || 'User')}</strong>,</p>
          <p>${escapeHtml(emailBodyIntro)}</p>
          <div class="info-box">
            <p style="margin: 0 0 8px; color: #ffffff; font-weight: bold; font-size: 15px;">${escapeHtml(propTitle)}</p>
            ${propLocation ? `<p style="margin: 0 0 6px;">📍 <strong>Location:</strong> ${escapeHtml(propLocation)}</p>` : ''}
            <p style="margin: 0 0 6px;">📅 <strong>Date:</strong> ${escapeHtml(formatUtcDateLabel(visit.date))} (${escapeHtml(visit.timeSlot)})</p>
            <p style="margin: 0;">📌 <strong>Status:</strong> ${escapeHtml(visit.status)}</p>
          </div>
          <p>View full details in your Visits dashboard.</p>
        `,
        actionUrl: `${config.clientUrl}/visits`,
        actionText: 'Open Visits Dashboard'
      });

      await notifyUser({
        userId: recipientId,
        userEmail: recipient?.email,
        userName: recipient?.name,
        text: notificationText,
        type: 'booking',
        io: req.io,
        emailSubject: `📅 SmartRent Visit Update: ${emailTitle}`,
        emailHtml
      });
    }

    res.status(200).json({
      success: true,
      data: { visit: formatVisitForResponse(visit) }
    });
  } catch (error) {
    next(error);
  }
};
