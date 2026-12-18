/**
 * Offline / DB train-test evaluation script for the SmartRent rent prediction engine.
 * Usage: npm run eval:rent
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Property = require('../models/Property');
const {
  predictFromListings,
  computeRegressionMetrics
} = require('../services/rentPredictionService');

async function run() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.log('MONGO_URI is not set. Set MONGO_URI to evaluate against real MongoDB listings.');
    process.exit(0);
  }

  await mongoose.connect(uri);
  const listings = await Property.find({
    status: { $ne: 'Rented' },
    isHidden: { $ne: true },
    price: { $gt: 0 }
  })
    .select('price location propertyType bedrooms bathrooms amenities status isHidden')
    .lean();

  if (listings.length < 10) {
    console.log(`Only ${listings.length} listings found; need at least 10 for a meaningful 80/20 split.`);
    await mongoose.disconnect();
    process.exit(0);
  }

  // Deterministic 80/20 split
  const sorted = [...listings].sort((a, b) => String(a._id).localeCompare(String(b._id)));
  const splitIdx = Math.floor(sorted.length * 0.8);
  const train = sorted.slice(0, splitIdx);
  const test = sorted.slice(splitIdx);

  const actuals = [];
  const predictions = [];
  let skipped = 0;

  for (const row of test) {
    const res = predictFromListings(
      {
        location: row.location,
        bedrooms: row.bedrooms,
        bathrooms: row.bathrooms,
        propertyType: row.propertyType,
        amenities: row.amenities
      },
      train
    );

    if (res.estimate === null) {
      skipped += 1;
      continue;
    }

    actuals.push(Number(row.price));
    predictions.push(res.estimate);
  }

  const metrics = computeRegressionMetrics(actuals, predictions);
  console.log('SmartRent Rent Prediction Evaluation (80/20 split)');
  console.log(`Total listings: ${listings.length} | Train: ${train.length} | Test: ${test.length} | Evaluated: ${metrics.count} | Skipped (low data): ${skipped}`);
  console.log(`MAE:  ${metrics.mae} PKR`);
  console.log(`RMSE: ${metrics.rmse} PKR`);
  console.log(`R2:   ${metrics.r2}`);

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Evaluation failed:', err.message);
  process.exit(1);
});
