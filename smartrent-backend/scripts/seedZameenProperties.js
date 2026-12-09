require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;

const User = require('../models/User');
const Property = require('../models/Property');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const ROOT_DIR = path.resolve(__dirname, '../..');
const CSV_PATH = path.join(ROOT_DIR, 'zameen_rentals_lahore_300_with_images.csv');
const PART_DIRS = [
  'zameen_images_part1',
  'zameen_images_part2',
  'zameen_images_part3',
  'zameen_images_part4',
  'zameen_images_part5'
].map((d) => path.join(ROOT_DIR, d));

const MAX_IMAGES_PER_PROPERTY = 5;
const PROPERTY_CONCURRENCY = 5;

const OWNER_PLAN = [
  { name: 'Lahore Prime Estates', email: 'lahore.prime@smartrent.pk', count: 5 },
  { name: 'Gulberg Residencia', email: 'gulberg.residencia@smartrent.pk', count: 10 },
  { name: 'Bahria Luxury Homes', email: 'bahria.luxury@smartrent.pk', count: 15 },
  { name: 'DHA Smart Living', email: 'dha.living@smartrent.pk', count: 20 },
  { name: 'Askari Property Hub', email: 'askari.hub@smartrent.pk', count: 25 },
  { name: 'Model Town Associates', email: 'modeltown.assoc@smartrent.pk', count: 30 },
  { name: 'Johar Town Rentals', email: 'johartown.rentals@smartrent.pk', count: 35 },
  { name: 'Zameen Urban Developments', email: 'urban.dev@smartrent.pk', count: 40 },
  { name: 'Al-Kabir Property Consultants', email: 'alkabir.consult@smartrent.pk', count: 55 },
  { name: 'Royal Heritage Builders', email: 'royal.heritage@smartrent.pk', count: 65 }
];

const LAHORE_AREA_COORDS = [
  { match: /askari\s*11/i, lat: 31.4839, lng: 74.4326 },
  { match: /askari\s*10/i, lat: 31.5236, lng: 74.4024 },
  { match: /askari/i, lat: 31.5050, lng: 74.3900 },
  { match: /bahria/i, lat: 31.3662, lng: 74.1846 },
  { match: /gulberg|zameen\s*aurum|quadrangle|zafar\s*ali/i, lat: 31.5105, lng: 74.3461 },
  { match: /dha|defence/i, lat: 31.4697, lng: 74.4050 },
  { match: /johar\s*town/i, lat: 31.4697, lng: 74.2728 },
  { match: /model\s*town/i, lat: 31.4833, lng: 74.3258 },
  { match: /valencia/i, lat: 31.4017, lng: 74.2547 },
  { match: /wapda\s*town/i, lat: 31.4317, lng: 74.2650 },
  { match: /lake\s*city/i, lat: 31.3614, lng: 74.2347 },
  { match: /cavalry/i, lat: 31.5015, lng: 74.3649 },
  { match: /garden\s*town/i, lat: 31.5011, lng: 74.3228 },
  { match: /faisal\s*town/i, lat: 31.4774, lng: 74.3054 },
  { match: /iqbal\s*town/i, lat: 31.5122, lng: 74.2845 },
  { match: /paragon/i, lat: 31.5076, lng: 74.4426 },
  { match: /canal/i, lat: 31.4950, lng: 74.3100 }
];

function getGeoForLocation(location, seedNum) {
  const base = LAHORE_AREA_COORDS.find((a) => a.match.test(location)) || {
    lat: 31.5204,
    lng: 74.3587
  };
  const jitterLat = (((seedNum * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.008;
  const jitterLng = (((seedNum * 7919 + 12347) % 233280) / 233280 - 0.5) * 0.008;
  return {
    type: 'Point',
    coordinates: [
      Number((base.lng + jitterLng).toFixed(6)),
      Number((base.lat + jitterLat).toFixed(6))
    ]
  };
}

function parseCSV(str) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (inQuotes) {
      if (c === '"' && str[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\r' && str[i + 1] === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function findImageFiles(propertyId) {
  const folderName = `property_${propertyId}`;
  for (const dir of PART_DIRS) {
    const fullDir = path.join(dir, folderName);
    if (fs.existsSync(fullDir)) {
      const files = fs
        .readdirSync(fullDir)
        .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
        .sort((a, b) => {
          const numA = parseInt(a.split('_')[0], 10) || 999;
          const numB = parseInt(b.split('_')[0], 10) || 999;
          return numA - numB;
        });
      return files.slice(0, MAX_IMAGES_PER_PROPERTY).map((f) => path.join(fullDir, f));
    }
  }
  return [];
}

async function uploadToCloudinary(filePath, publicId) {
  const result = await cloudinary.uploader.upload(filePath, {
    folder: 'smartrent_properties',
    public_id: publicId,
    overwrite: false,
    unique_filename: false,
    resource_type: 'image',
    transformation: [{ width: 1000, height: 700, crop: 'limit' }]
  });
  return result.secure_url;
}

async function ensureOwners() {
  const owners = [];
  for (const plan of OWNER_PLAN) {
    let user = await User.findOne({ email: plan.email });
    if (!user) {
      user = await User.create({
        name: plan.name,
        email: plan.email,
        password: 'password123',
        role: 'owner',
        isVerified: true,
        address: 'Lahore, Pakistan'
      });
    }
    owners.push({ ...plan, userId: user._id });
  }
  return owners;
}

function buildDescription(row) {
  const parts = [row.description?.trim() || row.title.trim()];
  const meta = [];
  if (row.area_sqft) meta.push(`Area: ${row.area_sqft} sq. ft.`);
  if (row.year_built) meta.push(`Year Built: ${row.year_built}`);
  if (row.amenities) {
    const topAmenities = row.amenities
      .split(';')
      .map((a) => a.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (topAmenities.length) meta.push(`Amenities: ${topAmenities.join(', ')}`);
  }
  if (meta.length) {
    parts.push(meta.join(' | '));
  }
  return parts.join('\n\n');
}

async function processRow(row, ownerId, index) {
  const title = row.title.trim();
  const location = row.location.trim();
  const price = Number(String(row.rent).replace(/[^0-9.]/g, '')) || 50000;

  const existing = await Property.findOne({ owner: ownerId, title, location, price }).select('_id');
  if (existing) {
    return { status: 'skipped', id: existing._id };
  }

  const localImages = findImageFiles(row.property_id);
  const imageUrls = [];
  for (let i = 0; i < localImages.length; i++) {
    const publicId = `zameen_${row.property_id}_${i + 1}`;
    const url = await uploadToCloudinary(localImages[i], publicId);
    imageUrls.push(url);
  }

  const bedrooms = Math.max(1, parseInt(row.bedrooms, 10) || 1);
  const bathrooms = Math.max(1, parseInt(row.bathrooms, 10) || 1);
  const propertyType = /studio/i.test(title) ? 'Studio' : 'Apartment';

  const created = await Property.create({
    owner: ownerId,
    title,
    description: buildDescription(row),
    price,
    location,
    geo: getGeoForLocation(location, Number(row.property_id) || index + 1),
    bedrooms,
    bathrooms,
    propertyType,
    images: imageUrls,
    status: 'Available'
  });

  return { status: 'created', id: created._id, images: imageUrls.length };
}

async function run() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set in .env');
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.');

  const csvText = fs.readFileSync(CSV_PATH, 'utf8');
  const rows = parseCSV(csvText);
  const headers = rows[0];
  const data = rows
    .slice(1)
    .filter((r) => r.length === headers.length)
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));

  console.log(`Parsed ${data.length} listings from CSV.`);

  const owners = await ensureOwners();
  const assignments = [];
  let cursor = 0;
  for (const owner of owners) {
    for (let i = 0; i < owner.count && cursor < data.length; i++) {
      assignments.push({ row: data[cursor], ownerId: owner.userId, ownerName: owner.name, index: cursor });
      cursor++;
    }
  }

  console.log(`Assigned ${assignments.length} listings across ${owners.length} owners.`);

  let createdCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < assignments.length; i += PROPERTY_CONCURRENCY) {
    const batch = assignments.slice(i, i + PROPERTY_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((item) => processRow(item.row, item.ownerId, item.index))
    );

    for (const res of results) {
      if (res.status === 'fulfilled') {
        if (res.value.status === 'created') createdCount++;
        else skippedCount++;
      } else {
        failedCount++;
        console.error('Row failed:', res.reason?.message || res.reason);
      }
    }

    const done = Math.min(i + PROPERTY_CONCURRENCY, assignments.length);
    if (done % 25 === 0 || done === assignments.length) {
      console.log(`Progress: ${done}/${assignments.length} (created: ${createdCount}, skipped: ${skippedCount}, failed: ${failedCount})`);
    }
  }

  console.log(`\nFinished! Created: ${createdCount}, Skipped: ${skippedCount}, Failed: ${failedCount}`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

