const mongoose = require('mongoose');
const Report = require('../models/Report');
const Property = require('../models/Property');

const REPORT_REASONS =
  Array.isArray(Report.REPORT_REASONS) && Report.REPORT_REASONS.length > 0
    ? Report.REPORT_REASONS
    : [
        'Inaccurate Information',
        'Suspected Fraud / Scam',
        'Already Rented',
        'Inappropriate Content',
        'Duplicate Listing',
        'Other'
      ];

exports.createListingReport = async (req, res, next) => {
  try {
    const propertyId = req.body.propertyId || req.body.property;
    const { reason, note = '' } = req.body || {};

    if (!propertyId || !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res.status(400).json({ success: false, message: 'Valid property ID is required' });
    }

    if (!reason || !REPORT_REASONS.includes(reason)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid report reason'
      });
    }

    if (typeof note !== 'string') {
      return res.status(400).json({ success: false, message: 'Report note must be text' });
    }
    const cleanNote = note.replace(/<[^>]*>/g, '').trim();
    if (note.trim().length > 500 || cleanNote.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Report note cannot exceed 500 characters'
      });
    }

    const property = await Property.findById(propertyId).select('owner title');
    if (!property) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const ownerId = property.owner?._id?.toString() || property.owner?.toString();
    if (ownerId && ownerId === req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Owners cannot report their own property'
      });
    }

    const existing = await Report.findOne({
      reportType: 'Listing Report',
      property: propertyId,
      reporter: req.user._id
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'You have already reported this property'
      });
    }

    const report = await Report.create({
      reportType: 'Listing Report',
      property: propertyId,
      reporter: req.user._id,
      generatedBy: req.user._id,
      reason,
      note: cleanNote,
      status: 'open'
    });

    res.status(201).json({
      success: true,
      data: {
        report: {
          _id: report._id,
          property: report.property,
          reason: report.reason,
          status: report.status,
          createdAt: report.createdAt
        }
      },
      message: 'Listing reported. Our moderation team will review it shortly.'
    });
  } catch (error) {
    next(error);
  }
};

