const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const config = require('../config/index');
const { escapeHtml } = require('../utils/notifyUser');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const SAFE_PROPERTY_SELECT = 'title location price images propertyType status';

function isConversationParticipant(conversation, userId) {
  const uid = userId.toString();
  return (
    conversation.tenant.toString() === uid ||
    conversation.landlord.toString() === uid
  );
}

exports.createConversation = async (req, res, next) => {
  try {
    const { landlordId, propertyId } = req.body || {};
    let validPropertyId = null;
    if (propertyId !== undefined && propertyId !== null && propertyId !== '') {
      if (!mongoose.Types.ObjectId.isValid(propertyId)) {
        return res.status(400).json({ success: false, message: 'Invalid property ID' });
      }
      validPropertyId = propertyId;
    }

    let conversation = await Conversation.findOne({
      tenant: req.user._id,
      landlord: landlordId
    })
      .populate('property', SAFE_PROPERTY_SELECT);

    if (!conversation) {
      conversation = await Conversation.create({
        tenant: req.user._id,
        landlord: landlordId,
        ...(validPropertyId ? { property: validPropertyId } : {})
      });
      if (validPropertyId && typeof conversation.populate === 'function') {
        await conversation.populate('property', SAFE_PROPERTY_SELECT);
      }
    } else if (validPropertyId && !conversation.property) {
      conversation.property = validPropertyId;
      if (typeof conversation.save === 'function') await conversation.save();
      if (typeof conversation.populate === 'function') {
        await conversation.populate('property', SAFE_PROPERTY_SELECT);
      }
    }

    res.status(200).json({ success: true, data: { conversation } });
  } catch (error) {
    next(error);
  }
};

exports.getConversations = async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      $or: [{ tenant: req.user._id }, { landlord: req.user._id }]
    })
      .populate('tenant landlord', 'name profileImage')
      .populate('property', SAFE_PROPERTY_SELECT)
      .sort({ updatedAt: -1 });

    const uid = req.user._id.toString();
    let totalUnread = 0;
    const formatted = (conversations || []).map((c) => {
      const plain =
        typeof c.toObject === 'function' ? c.toObject() : c._doc ? { ...c._doc } : { ...c };
      const tenantId = plain.tenant?._id?.toString() || plain.tenant?.toString();
      const unreadCount =
        tenantId === uid
          ? Number(plain.unreadCountTenant || 0)
          : Number(plain.unreadCountLandlord || 0);
      totalUnread += unreadCount;
      return { ...plain, unreadCount };
    });

    res.status(200).json({
      success: true,
      data: { conversations: formatted, totalUnread }
    });
  } catch (error) {
    next(error);
  }
};

exports.getUnreadCount = async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      $or: [{ tenant: req.user._id }, { landlord: req.user._id }]
    }).select('tenant landlord unreadCountTenant unreadCountLandlord');

    const uid = req.user._id.toString();
    let unreadCount = 0;
    for (const c of conversations || []) {
      const tenantId = c.tenant?._id?.toString() || c.tenant?.toString();
      unreadCount +=
        tenantId === uid
          ? Number(c.unreadCountTenant || 0)
          : Number(c.unreadCountLandlord || 0);
    }

    res.status(200).json({
      success: true,
      data: { unreadCount }
    });
  } catch (error) {
    next(error);
  }
};

exports.sendMessage = async (req, res, next) => {
  try {
    const { conversationId, messageText } = req.body;

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isConversationParticipant(conversation, req.user._id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to access this conversation' });
    }

    const message = await Message.create({
      conversation: conversationId,
      sender: req.user._id,
      messageText
    });

    const isTenant = conversation.tenant.toString() === req.user._id.toString();
    const updateData = { $set: { lastMessage: messageText } };
    if (isTenant) {
      updateData.$inc = { unreadCountLandlord: 1 };
    } else {
      updateData.$inc = { unreadCountTenant: 1 };
    }
    await Conversation.findByIdAndUpdate(conversationId, updateData);

    const recipientId = isTenant ? conversation.landlord : conversation.tenant;
    const User = require('../models/User');
    const { notifyUser, generateEmailTemplate } = require('../utils/notifyUser');

    const recipient = await User.findById(recipientId);
    if (recipient) {
      const preview = messageText.length > 35 ? messageText.substring(0, 35) + '...' : messageText;
      const safeSenderName = escapeHtml(req.user.name);
      const safeRecipientName = escapeHtml(recipient.name);
      const safeMessageText = escapeHtml(messageText);

      const msgEmailHtml = generateEmailTemplate({
        title: `New Message from ${req.user.name}`,
        contentHtml: `
          <p>Hello <strong>${safeRecipientName}</strong>,</p>
          <p>You received a new message from <strong>${safeSenderName}</strong> regarding your property inquiry:</p>
          <div class="info-box">
            <p style="margin: 0; color: #ffffff; font-style: italic;">"${safeMessageText}"</p>
          </div>
          <p>Reply directly on SmartRent to keep the conversation going.</p>
        `,
        actionUrl: `${config.clientUrl}/messages`,
        actionText: 'Open Chat & Reply'
      });

      await notifyUser({
        userId: recipient._id,
        userEmail: recipient.email,
        userName: recipient.name,
        text: `New message from ${req.user.name}: "${preview}"`,
        type: 'message',
        io: req.io,
        emailSubject: `💬 New Message from ${req.user.name} on SmartRent`,
        emailHtml: msgEmailHtml
      });
    }

    if (req.io) {
      req.io.to(conversationId).emit('receiveMessage', message);
      if (recipientId) {
        req.io.to(recipientId.toString()).emit('unreadUpdated', {
          conversationId,
          delta: 1
        });
      }
    }

    res.status(201).json({ success: true, data: { message } });
  } catch (error) {
    next(error);
  }
};

exports.getMessages = async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.conversationId);
    if (!conversation) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isConversationParticipant(conversation, req.user._id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to access this conversation' });
    }

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
    const filter = { conversation: req.params.conversationId };

    const messages = await Message.find(filter)
      .populate('sender', 'name')
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(limit);

    const counted = await Message.countDocuments(filter);
    const total = Number.isFinite(counted) ? counted : messages.length;

    // Reset unread count & set readAt on incoming messages when opened by recipient
    const now = new Date();
    if (typeof Message.updateMany === 'function') {
      await Message.updateMany(
        {
          conversation: req.params.conversationId,
          sender: { $ne: req.user._id },
          readAt: null
        },
        { $set: { readAt: now } }
      );
    }

    const isTenant = conversation.tenant.toString() === req.user._id.toString();
    const updateData = {};
    if (isTenant) {
      updateData.unreadCountTenant = 0;
    } else {
      updateData.unreadCountLandlord = 0;
    }
    await Conversation.findByIdAndUpdate(req.params.conversationId, updateData);

    if (req.io) {
      req.io.to(req.params.conversationId).emit('messagesRead', {
        conversationId: req.params.conversationId,
        readBy: req.user._id,
        readAt: now
      });
      req.io.to(req.user._id.toString()).emit('unreadUpdated', {
        conversationId: req.params.conversationId,
        reset: true
      });
    }

    res.status(200).json({
      success: true,
      data: {
        messages,
        pagination: buildPaginationMeta({ page, limit, total })
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.markConversationRead = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    if (!isConversationParticipant(conversation, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to access this conversation'
      });
    }

    const now = new Date();
    if (typeof Message.updateMany === 'function') {
      await Message.updateMany(
        {
          conversation: conversationId,
          sender: { $ne: req.user._id },
          readAt: null
        },
        { $set: { readAt: now } }
      );
    }

    const isTenant = conversation.tenant.toString() === req.user._id.toString();
    const updateData = isTenant ? { unreadCountTenant: 0 } : { unreadCountLandlord: 0 };
    await Conversation.findByIdAndUpdate(conversationId, updateData);

    if (req.io) {
      req.io.to(conversationId).emit('messagesRead', {
        conversationId,
        readBy: req.user._id,
        readAt: now
      });
      req.io.to(req.user._id.toString()).emit('unreadUpdated', {
        conversationId,
        reset: true
      });
    }

    res.status(200).json({ success: true, data: { readAt: now } });
  } catch (error) {
    next(error);
  }
};
