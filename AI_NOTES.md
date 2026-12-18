# AI_NOTES.md — SmartRent.AI Design Choices (Viva Guide)

## 1. Rent Prediction

### Audit of the Previous Implementation
The original `rentPredictionController.js` was labeled *"Market-Calibrated ML Estimation"*, but in reality it was a **hybrid statistical-median + hardcoded rule-based formula**:
- When 3 or more comparable listings existed in MongoDB, it took the median price and applied hardcoded step multipliers (`*1.05`, `*1.08`, `*0.92`).
- When fewer than 3 comparables existed, it fell back to a hardcoded linear formula (`baseRate + bedFactor + bathFactor + areaFactor * typeMultiplier`).
- There was no outlier removal, no confidence interval (`low`/`high`), no `verdict`, no train/test evaluation, and it returned fabricated numbers when the database had too little data.

### New Implementation (`services/rentPredictionService.js`)
- **Zero heavy dependencies:** Pure Node.js statistical model that is fast, deterministic, and easy to explain.
- **Tiered Comparable Matching:** Matches real MongoDB listings (excluding `Rented` and `isHidden`) in decreasing specificity: `area + type + bedrooms` → `area + bedrooms` → `type + bedrooms` → `bedrooms`.
- **Outlier Removal (Tukey IQR):** When ≥4 comparables exist, drops values outside $[Q1 - 1.5 \times IQR,\ Q3 + 1.5 \times IQR]$ so typo or luxury outliers (e.g., 500k instead of 50k) do not skew predictions.
- **Size Regression Adjustment (OLS):** When both input and peers include `sqft`, fits a simple ordinary least squares line (`price = intercept + slope * sqft`) bounded to ±35% of the median to prevent noisy extrapolation.
- **Furnished Adjustment:** Applies a small adjustment when the requested furnished state differs from the peer group majority.
- **Transparent Output:** Returns `{ estimate, low, high, confidence, comparables, verdict, fallback, message }` while keeping `predictedRent` and `confidenceScore` for backward compatibility. `verdict` is `below` (<90%), `fair` (90–110%), or `above` (>110%) of the estimate.
- **Graceful Low-Data Fallback:** When fewer than 3 comparables exist, returns `estimate: null`, `fallback: true`, and a clear explanation message instead of inventing a price.
- **Evaluation (`npm run eval:rent`):** `scripts/evalRent.js` runs an 80/20 train/test split on real MongoDB listings and reports **MAE**, **RMSE**, and **R²**.

### Live Evaluation Results (`npm run eval:rent`)
Evaluated on `2026-12-18` against the live MongoDB Atlas dataset (80/20 deterministic split, `Status != 'Rented'`, `isHidden != true`, `price > 0`):
- **Dataset Split:** `323` total listings → `258` train / `65` test (`65` evaluated, `0` skipped for low data)
- **MAE:** `27,169 PKR`
- **RMSE:** `46,755 PKR`
- **R²:** `0.3246`
- **Interpretation:** On unseen listings across Lahore's wide rent spread (budget apartments to luxury houses/villas), the tiered comparable-median + Tukey IQR model explains ~32.5% of price variance without relying on fabricated formulas; adding `sqft`/plot size and sector-level tags in future listings would tighten RMSE further.

## 2. Hybrid Recommendations (`controllers/recommendationController.js`)
- **Hybrid Scoring:**
  - Preferred area match (25%)
  - Content similarity to saved properties (25%) using `propertyType`, area, `bedrooms`, and overlapping `amenities` (falls back to preferred type/bedrooms if nothing is saved yet)
  - Budget fit (25%)
  - Popularity (15%) based on normalized `viewsCount` and `bookingsCount`
- **Cold-Start Handling:** New users with no preferences and no saved properties receive a blend of **popular** (60%) and **newest** (40%) listings.
- **Exclusions & Privacy:** Always excludes `status: 'Rented'`, `isHidden: true`, and the user's own listings (`owner: { $ne: req.user._id }`). Only populates `owner` with `name` (never `email` or `phone`).
- **Real-Data Reasons:** Each result includes a short human-readable `reason` (and `matchReasons` array) built strictly from DB values—for example `"12% below the Gulberg median"`, `"Matches your 2-bed preference"`, or `"Similar to your saved properties"`.

## 3. Grounded Multilingual Chatbot (`controllers/chatController.js`)
- **Grounding:** Queries MongoDB with non-PII projections and excludes `Rented`/`isHidden` listings. The LLM is strictly instructed to mention only the provided database listings and never invent properties, prices, emails, or phone numbers.
- **Multilingual Support:** Supports English (`en`), Urdu script (`ur`), and Roman Urdu (`roman_urdu`), including a deterministic language-detection fallback when the LLM is unavailable.
- **Safety & Limits:**
  - **Message length cap:** 500 characters (`MAX_MESSAGE_LENGTH`).
  - **Conversation history cap:** Last 6 valid `user`/`assistant` turns (`MAX_HISTORY_TURNS`), truncated to 300 chars each.
  - **Timeout:** 15 seconds (`LLM_TIMEOUT_MS = 15000`) enforced on both Groq and OpenRouter calls; on timeout/error it falls back to deterministic DB-backed replies in the user's language.
  - **Prompt-injection resistance:** Pre-filters override/reveal patterns, wraps user input in `<user_message>...</user_message>` delimiters, and enforces a strict system prompt.
  - **PII scrubbing:** Redacts email addresses and phone numbers from outgoing LLM responses.

## 4. Offline Evaluation & Privacy-Safe Logging
- `tests/aiEvaluation.test.js` runs **20 rent prediction cases** and **20 chatbot queries** completely offline with the LLM mocked.
- `utils/aiLogger.js` records `calls`, `errors`, and `durationMs` per AI feature as structured JSON logs with **no personal data** (no email, phone, user ID, IP address, or message text).
