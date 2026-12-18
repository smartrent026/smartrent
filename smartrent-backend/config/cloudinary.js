const cloudinary = require('cloudinary').v2;
const multer = require('multer');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

class CloudinaryV2Storage {
  constructor(opts = {}) {
    this.cloudinary = opts.cloudinary || cloudinary;
    this.params = opts.params || {};
  }

  _handleFile(req, file, cb) {
    const uploadStream = this.cloudinary.uploader.upload_stream(
      this.params,
      (err, result) => {
        if (err) return cb(err);
        cb(null, {
          path: result.secure_url,
          size: result.bytes,
          filename: result.public_id
        });
      }
    );
    file.stream.pipe(uploadStream);
  }

  _removeFile(req, file, cb) {
    if (!file?.filename) return cb(null);
    this.cloudinary.uploader.destroy(file.filename, cb);
  }
}

const storage = new CloudinaryV2Storage({
  cloudinary,
  params: {
    folder: 'smartrent_properties',
    allowed_formats: ['jpg', 'png', 'jpeg', 'webp'],
    transformation: [{ width: 1000, height: 700, crop: 'limit' }]
  }
});

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_FILE_SIZE_MB = 5;

const upload = multer({
  storage,
  limits: { fileSize: MAX_IMAGE_FILE_SIZE_MB * 1024 * 1024 }, // 5MB limit per file
  fileFilter: (req, file, cb) => {
    req.uploadMaxSizeMB = MAX_IMAGE_FILE_SIZE_MB;
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      const err = new Error('Only JPEG, PNG, and WebP images are allowed');
      err.statusCode = 400;
      err.isMulterFileFilter = true;
      return cb(err, false);
    }
    cb(null, true);
  }
});

upload.CloudinaryV2Storage = CloudinaryV2Storage;
module.exports = upload;