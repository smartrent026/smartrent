require('dotenv').config();
const mongoose = require('mongoose');
const Property = require('../models/Property');

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const DELAY_MS = 1100; // Respect Nominatim's 1 request/second rate limit

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function geocodeAddress(query) {
  const url = `${NOMINATIM_URL}?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'SmartRentAI-Backfill/1.0 (contact@smartrent.ai)',
      'Accept-Language': 'en'
    }
  });

  if (!res.ok) {
    throw new Error(`Nominatim HTTP ${res.status}`);
  }

  const results = await res.json();
  if (!Array.isArray(results) || results.length === 0) {
    return null;
  }

  const lat = parseFloat(results[0].lat);
  const lng = parseFloat(results[0].lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return { lat, lng, displayName: results[0].display_name };
}

async function run() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set in environment.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.');

  const properties = await Property.find({
    $or: [
      { geo: { $exists: false } },
      { 'geo.coordinates': { $exists: false } },
      { 'geo.coordinates': { $size: 0 } }
    ]
  }).select('_id title location');

  console.log(`Found ${properties.length} properties without geo coordinates.`);

  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < properties.length; i++) {
    const prop = properties[i];
    const prefix = `[${i + 1}/${properties.length}]`;

    if (!prop.location || !prop.location.trim()) {
      console.log(`${prefix} Skipping "${prop.title}" (empty location)`);
      skipped++;
      continue;
    }

    try {
      const result = await geocodeAddress(prop.location.trim());
      if (result) {
        await Property.updateOne(
          { _id: prop._id },
          {
            $set: {
              geo: {
                type: 'Point',
                coordinates: [result.lng, result.lat]
              }
            }
          }
        );
        console.log(`${prefix} Updated "${prop.location}" -> [${result.lng}, ${result.lat}]`);
        updated++;
      } else {
        console.log(`${prefix} No match for "${prop.location}"`);
        skipped++;
      }
    } catch (err) {
      console.error(`${prefix} Error geocoding "${prop.location}": ${err.message}`);
      failed++;
    }

    if (i < properties.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  console.log(`\nDone. Updated: ${updated}, Skipped: ${skipped}, Failed: ${failed}`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

