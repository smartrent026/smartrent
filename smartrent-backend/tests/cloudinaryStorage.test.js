const { PassThrough } = require('stream');
const upload = require('../config/cloudinary');

const { CloudinaryV2Storage } = upload;

describe('CloudinaryV2Storage (DEP-01)', () => {
  test('pipes file stream to cloudinary.uploader.upload_stream and resolves file metadata', (done) => {
    const fakeStream = new PassThrough();
    const mockCloudinary = {
      uploader: {
        upload_stream: jest.fn((params, cb) => {
          const dest = new PassThrough();
          const chunks = [];
          dest.on('data', (chunk) => chunks.push(chunk));
          dest.on('finish', () => {
            expect(Buffer.concat(chunks).toString()).toBe('fake-image-bytes');
            cb(null, {
              secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/smartrent_properties/abc.jpg',
              bytes: 1234,
              public_id: 'smartrent_properties/abc'
            });
          });
          return dest;
        }),
        destroy: jest.fn()
      }
    };

    const storage = new CloudinaryV2Storage({
      cloudinary: mockCloudinary,
      params: { folder: 'smartrent_properties' }
    });

    storage._handleFile({}, { stream: fakeStream }, (err, info) => {
      try {
        expect(err).toBeNull();
        expect(mockCloudinary.uploader.upload_stream).toHaveBeenCalledWith(
          { folder: 'smartrent_properties' },
          expect.any(Function)
        );
        expect(info).toEqual({
          path: 'https://res.cloudinary.com/demo/image/upload/v1/smartrent_properties/abc.jpg',
          size: 1234,
          filename: 'smartrent_properties/abc'
        });
        done();
      } catch (assertionErr) {
        done(assertionErr);
      }
    });

    fakeStream.end('fake-image-bytes');
  });

  test('forwards upload_stream errors to Multer callback instead of succeeding silently', (done) => {
    const fakeStream = new PassThrough();
    const uploadError = new Error('Cloudinary upload failed');
    const mockCloudinary = {
      uploader: {
        upload_stream: jest.fn((params, cb) => {
          const dest = new PassThrough();
          dest.on('finish', () => cb(uploadError));
          return dest;
        }),
        destroy: jest.fn()
      }
    };

    const storage = new CloudinaryV2Storage({ cloudinary: mockCloudinary, params: {} });

    storage._handleFile({}, { stream: fakeStream }, (err, info) => {
      try {
        expect(err).toBe(uploadError);
        expect(info).toBeUndefined();
        done();
      } catch (assertionErr) {
        done(assertionErr);
      }
    });

    fakeStream.end('bad-bytes');
  });

  test('_removeFile calls cloudinary.uploader.destroy with filename', (done) => {
    const mockCloudinary = {
      uploader: {
        upload_stream: jest.fn(),
        destroy: jest.fn((publicId, cb) => cb(null, { result: 'ok' }))
      }
    };

    const storage = new CloudinaryV2Storage({ cloudinary: mockCloudinary });
    storage._removeFile({}, { filename: 'smartrent_properties/abc' }, (err) => {
      try {
        expect(err).toBeNull();
        expect(mockCloudinary.uploader.destroy).toHaveBeenCalledWith(
          'smartrent_properties/abc',
          expect.any(Function)
        );
        done();
      } catch (assertionErr) {
        done(assertionErr);
      }
    });
  });
});

