const Property = require('../models/Property');
const chatController = require('./chatController');

const ALLOWED_TYPES = ['Apartment', 'Villa', 'House', 'Studio', 'Upper Portion', 'Lower Portion'];
const ALLOWED_LANGUAGES = ['en', 'ur'];
const AMENITY_ENUM =
  Array.isArray(Property.AMENITY_ENUM) && Property.AMENITY_ENUM.length > 0
    ? Property.AMENITY_ENUM
    : [
        'Parking',
        'Furnished',
        'UPS/Generator',
        'Gas',
        'AC',
        'Security',
        'Lift',
        'Balcony',
        'Garden'
      ];
const AMENITY_SET = new Set(AMENITY_ENUM);

function sanitizePlain(raw, maxLen = 120) {
  if (raw === undefined || raw === null) return '';
  return String(raw).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function truncateWords(text, maxWords = 120) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return words.slice(0, maxWords).join(' ');
}

function countWords(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

function buildFallbackDescription({ type, area, beds, baths, size, amenities, language }) {
  const bedLabel = `${beds} ${beds === 1 ? 'bedroom' : 'bedrooms'}`;
  const bathLabel = `${baths} ${baths === 1 ? 'bathroom' : 'bathrooms'}`;
  const sizePartEn = size ? ` covering ${size}` : '';
  const amenitiesPartEn =
    amenities.length > 0 ? ` Available features include ${amenities.join(', ')}.` : '';

  if (language === 'ur') {
    const sizePartUr = size ? `، رقبہ ${size}` : '';
    const amenitiesPartUr =
      amenities.length > 0 ? ` دستیاب سہولیات: ${amenities.join('، ')}۔` : '';
    return truncateWords(
      `${area} میں کرایہ کے لیے ${type} دستیاب ہے جس میں ${beds} بیڈرومز اور ${baths} باتھ رومز شامل ہیں${sizePartUr}۔${amenitiesPartUr} مزید معلومات اور وزٹ کے لیے مالک سے رابطہ کریں۔`,
      120
    );
  }

  return truncateWords(
    `Well-maintained ${type.toLowerCase()} available for rent in ${area}${sizePartEn}, featuring ${bedLabel} and ${bathLabel}.${amenitiesPartEn} Contact the owner through SmartRent.AI to schedule a visit or confirm rental terms.`,
    120
  );
}

exports.generateListingDescription = async (req, res, next) => {
  try {
    const { type, area, beds, baths, size, amenities, language = 'en' } = req.body || {};

    const cleanArea = sanitizePlain(area, 120);
    if (!cleanArea) {
      return res.status(400).json({
        success: false,
        message: 'Area / location is required to generate a description'
      });
    }

    const cleanType = type ? sanitizePlain(type, 40) : 'Apartment';
    if (!ALLOWED_TYPES.includes(cleanType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid property type'
      });
    }

    if (!ALLOWED_LANGUAGES.includes(language)) {
      return res.status(400).json({
        success: false,
        message: 'Language must be en or ur'
      });
    }

    const parsedBeds = beds !== undefined && beds !== '' ? Number(beds) : 1;
    const parsedBaths = baths !== undefined && baths !== '' ? Number(baths) : 1;
    if (!Number.isInteger(parsedBeds) || parsedBeds < 1 || parsedBeds > 20) {
      return res.status(400).json({
        success: false,
        message: 'Bedrooms must be an integer between 1 and 20'
      });
    }
    if (!Number.isInteger(parsedBaths) || parsedBaths < 1 || parsedBaths > 20) {
      return res.status(400).json({
        success: false,
        message: 'Bathrooms must be an integer between 1 and 20'
      });
    }

    const cleanSize = sanitizePlain(size, 50);
    let cleanAmenities = [];
    if (Array.isArray(amenities)) {
      cleanAmenities = amenities
        .map((a) => String(a).trim())
        .filter((a, idx, arr) => AMENITY_SET.has(a) && arr.indexOf(a) === idx);
    }

    const facts = {
      type: cleanType,
      area: cleanArea,
      beds: parsedBeds,
      baths: parsedBaths,
      size: cleanSize,
      amenities: cleanAmenities,
      language
    };

    const langInstruction =
      language === 'ur'
        ? 'Write naturally in Urdu (Arabic/Nastaliq script).'
        : 'Write in clear, concise English.';

    const factLines = [
      `Property Type: ${cleanType}`,
      `Area: ${cleanArea}`,
      `Bedrooms: ${parsedBeds}`,
      `Bathrooms: ${parsedBaths}`,
      ...(cleanSize ? [`Size: ${cleanSize}`] : []),
      ...(cleanAmenities.length > 0 ? [`Amenities: ${cleanAmenities.join(', ')}`] : [])
    ].join('\n');

    const systemPrompt =
      'You are a careful real-estate listing assistant. Output ONLY the property description text (no headings, no bullet lists, no quotes). Maximum 120 words. Mention ONLY facts provided by the user; do NOT invent prices, deposits, landmarks, floor numbers, contact details, or amenities.';
    const prompt = `${langInstruction}\nFacts:\n${factLines}\n\nWrite an accurate rental description in at most 120 words.`;

    let description = '';
    let source = 'ai';

    try {
      const raw = await chatController.callLLM({
        systemPrompt,
        prompt,
        jsonMode: false,
        maxTokens: 320
      });
      const sanitized = sanitizePlain(raw, 1500);
      if (!sanitized) {
        throw new Error('Empty LLM response');
      }
      description = truncateWords(sanitized, 120);
    } catch {
      source = 'fallback';
      description = buildFallbackDescription(facts);
    }

    res.status(200).json({
      success: true,
      data: {
        description,
        source,
        wordCount: countWords(description)
      }
    });
  } catch (error) {
    next(error);
  }
};

