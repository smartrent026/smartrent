const SavedSearch = require('../models/SavedSearch');
const SavedProperty = require('../models/SavedProperty');
const Property = require('../models/Property');
const config = require('../config/index');
const sendEmail = require('../utils/sendEmail');
const { notifyUser, generateEmailTemplate, escapeHtml } = require('../utils/notifyUser');

// Default polling interval: 15 minutes (single-instance safe via in-process lock)
const ALERT_INTERVAL_MS = 15 * 60 * 1000;
let schedulerTimer = null;
let alertJobRunning = false;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSavedSearchPropertyQuery(filters = {}, sinceDate = new Date(0), userId = null) {
  const query = {
    status: { $ne: 'Rented' },
    createdAt: { $gt: sinceDate }
  };

  if (userId) {
    query.owner = { $ne: userId };
  }

  const loc = typeof filters.location === 'string' ? filters.location.trim() : '';
  if (loc) {
    query.location = { $regex: escapeRegex(loc), $options: 'i' };
  }

  const propType = typeof filters.type === 'string' ? filters.type.trim() : '';
  if (propType) {
    query.propertyType = propType;
  }

  const minP = Number(filters.minPrice);
  const maxP = Number(filters.maxPrice);
  if ((Number.isFinite(minP) && minP > 0) || (Number.isFinite(maxP) && maxP > 0)) {
    query.price = {};
    if (Number.isFinite(minP) && minP > 0) query.price.$gte = minP;
    if (Number.isFinite(maxP) && maxP > 0) query.price.$lte = maxP;
  }

  const beds = Number(filters.bedrooms);
  if (Number.isFinite(beds) && beds > 0) {
    query.bedrooms = { $gte: beds };
  }

  if (Array.isArray(filters.amenities) && filters.amenities.length > 0) {
    query.amenities = { $all: filters.amenities };
  }

  if (filters.verified === true) {
    query.verified = true;
  }

  return query;
}

/**
 * Matches newly created properties against active saved searches since each search's
 * lastCheckedAt timestamp. Batches all matches per user into a single email per run.
 * Safe for single-instance deployment (guards against overlapping runs).
 */
async function runSavedSearchAlerts(io = null) {
  if (alertJobRunning) {
    return { skipped: true, searchesChecked: 0, usersNotified: 0, emailsSent: 0, totalMatches: 0 };
  }
  alertJobRunning = true;
  const runNow = new Date();

  try {
    const activeSearches = await SavedSearch.find({ active: true })
      .select('+unsubscribeToken')
      .populate('user', 'name email');

    if (!Array.isArray(activeSearches) || activeSearches.length === 0) {
      return { searchesChecked: 0, usersNotified: 0, emailsSent: 0, totalMatches: 0 };
    }

    const userBatches = new Map();
    const checkedSearchIds = [];
    let totalMatches = 0;

    for (const search of activeSearches) {
      checkedSearchIds.push(search._id);
      const userObj = search.user;
      const userId = userObj?._id?.toString() || userObj?.toString();
      if (!userId) continue;

      const since = search.lastCheckedAt || search.createdAt || new Date(Date.now() - ALERT_INTERVAL_MS);
      const query = buildSavedSearchPropertyQuery(search.filters || {}, since, userId);

      const matches = await Property.find(query)
        .select('title location price propertyType bedrooms')
        .sort({ createdAt: -1 })
        .limit(15);

      if (!Array.isArray(matches) || matches.length === 0) continue;
      totalMatches += matches.length;

      if (search.notifyInApp !== false) {
        const previewTitle = matches[0]?.title || 'New listing';
        await notifyUser({
          userId,
          userName: userObj?.name,
          text: `${matches.length} new ${matches.length === 1 ? 'listing matches' : 'listings match'} your saved search "${search.name}" (e.g. ${previewTitle}).`,
          type: 'recommendation',
          io
        });
      }

      if (search.notifyEmail !== false && userObj?.email) {
        if (!userBatches.has(userId)) {
          userBatches.set(userId, {
            user: userObj,
            unsubscribeToken: search.unsubscribeToken || '',
            items: new Map(),
            searchNames: new Set()
          });
        }
        const batch = userBatches.get(userId);
        batch.searchNames.add(search.name);
        if (!batch.unsubscribeToken && search.unsubscribeToken) {
          batch.unsubscribeToken = search.unsubscribeToken;
        }
        for (const prop of matches) {
          batch.items.set(String(prop._id), prop);
        }
      }
    }

    if (checkedSearchIds.length > 0 && typeof SavedSearch.updateMany === 'function') {
      await SavedSearch.updateMany(
        { _id: { $in: checkedSearchIds } },
        { $set: { lastCheckedAt: runNow } }
      );
    }

    let emailsSent = 0;
    for (const batch of userBatches.values()) {
      const matchedList = Array.from(batch.items.values()).slice(0, 10);
      if (matchedList.length === 0) continue;

      const listHtml = matchedList
        .map((p) => {
          const propUrl = `${config.clientUrl}/properties/${p._id}`;
          return `
            <div style="padding: 10px 0; border-bottom: 1px solid #334155;">
              <p style="margin: 0 0 4px; color: #ffffff; font-weight: 700;">${escapeHtml(p.title)}</p>
              <p style="margin: 0 0 4px; font-size: 13px;">${escapeHtml(p.location)} · ${escapeHtml(p.propertyType || 'Rental')} · PKR ${Number(p.price || 0).toLocaleString()}/mo</p>
              <a href="${escapeHtml(propUrl)}" style="color: #93c5fd; font-size: 12px;">View listing</a>
            </div>
          `;
        })
        .join('');

      const unsubHtml = batch.unsubscribeToken
        ? `<p style="margin-top: 16px; font-size: 12px;">Want to stop saved search emails? <a href="${escapeHtml(`${config.clientUrl}/saved-searches?unsubscribe=${batch.unsubscribeToken}`)}" style="color: #93c5fd;">Unsubscribe from email alerts</a></p>`
        : '';

      const emailHtml = generateEmailTemplate({
        title: `${matchedList.length} New Matching Rental${matchedList.length === 1 ? '' : 's'} Found`,
        contentHtml: `
          <p>Hello <strong>${escapeHtml(batch.user.name || 'User')}</strong>,</p>
          <p>New listings on SmartRent.AI match your saved searches (${escapeHtml(Array.from(batch.searchNames).join(', '))}):</p>
          <div class="info-box">${listHtml}</div>
          ${unsubHtml}
        `,
        actionUrl: `${config.clientUrl}/saved-searches`,
        actionText: 'Manage Saved Searches'
      });

      await sendEmail({
        email: batch.user.email,
        subject: `🔔 ${matchedList.length} New Rental Match${matchedList.length === 1 ? '' : 'es'} on SmartRent.AI`,
        html: emailHtml
      });
      emailsSent += 1;
    }

    return {
      searchesChecked: activeSearches.length,
      usersNotified: userBatches.size,
      emailsSent,
      totalMatches
    };
  } finally {
    alertJobRunning = false;
  }
}

async function notifyPriceDrops(property, oldPrice, newPrice, io = null) {
  const prevNum = Number(oldPrice);
  const nextNum = Number(newPrice);
  if (!property?._id || !Number.isFinite(prevNum) || !Number.isFinite(nextNum) || nextNum >= prevNum) {
    return 0;
  }

  const savedEntries = await SavedProperty.find({ property: property._id }).populate(
    'tenant',
    'name email'
  );
  if (!Array.isArray(savedEntries) || savedEntries.length === 0) return 0;

  const ownerId = property.owner?._id?.toString() || property.owner?.toString();
  const safeTitle = escapeHtml(property.title || 'Saved Property');
  const safeLocation = escapeHtml(property.location || '');
  const propUrl = `${config.clientUrl}/properties/${property._id}`;
  const diffFormatted = (prevNum - nextNum).toLocaleString();
  let notified = 0;

  for (const entry of savedEntries) {
    const tenantObj = entry.tenant;
    const tenantId = tenantObj?._id?.toString() || tenantObj?.toString();
    if (!tenantId || (ownerId && tenantId === ownerId)) continue;

    const emailHtml = generateEmailTemplate({
      title: 'Price Drop Alert on Saved Property',
      contentHtml: `
        <p>Hello <strong>${escapeHtml(tenantObj?.name || 'Renter')}</strong>,</p>
        <p>A property you saved just lowered its monthly rent by <strong>PKR ${escapeHtml(diffFormatted)}</strong>:</p>
        <div class="info-box">
          <p style="margin: 0 0 6px; color: #ffffff; font-weight: bold;">${safeTitle}</p>
          ${safeLocation ? `<p style="margin: 0 0 6px;">📍 ${safeLocation}</p>` : ''}
          <p style="margin: 0;">Now <strong>PKR ${escapeHtml(nextNum.toLocaleString())}/mo</strong> (was PKR ${escapeHtml(prevNum.toLocaleString())}/mo)</p>
        </div>
      `,
      actionUrl: propUrl,
      actionText: 'View Updated Listing'
    });

    await notifyUser({
      userId: tenantId,
      userEmail: tenantObj?.email,
      userName: tenantObj?.name,
      text: `Price drop on "${property.title}": now PKR ${nextNum.toLocaleString()}/mo (down PKR ${diffFormatted}).`,
      type: 'recommendation',
      io,
      emailSubject: `💸 Price Drop: "${property.title}" now PKR ${nextNum.toLocaleString()}/mo`,
      emailHtml
    });
    notified += 1;
  }

  return notified;
}

function startAlertScheduler(io = null) {
  if (schedulerTimer) return schedulerTimer;
  schedulerTimer = setInterval(() => {
    runSavedSearchAlerts(io).catch((err) => {
      console.error('[AlertScheduler] Error:', err.message);
    });
  }, ALERT_INTERVAL_MS);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  return schedulerTimer;
}

function stopAlertScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  buildSavedSearchPropertyQuery,
  runSavedSearchAlerts,
  notifyPriceDrops,
  startAlertScheduler,
  stopAlertScheduler
};

