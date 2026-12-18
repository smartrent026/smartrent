const express = require('express');
const router = express.Router();
const multer = require('multer');
const chatController = require('../controllers/chatController');
const { chatRateLimiter } = require('../middlewares/rateLimiter');

const MAX_VOICE_FILE_SIZE_MB = 5;

// Multer memory storage for in-memory audio buffer processing
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VOICE_FILE_SIZE_MB * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    req.uploadMaxSizeMB = MAX_VOICE_FILE_SIZE_MB;
    if (!file.mimetype || !file.mimetype.startsWith('audio/')) {
      const err = new Error('Only audio files are allowed for voice transcription');
      err.statusCode = 400;
      err.isMulterFileFilter = true;
      return cb(err, false);
    }
    cb(null, true);
  }
});

router.use(chatRateLimiter);
router.post('/', chatController.handleChatMessage);
router.post('/voice', upload.single('audio'), chatController.handleVoiceTranscribe);

module.exports = router;