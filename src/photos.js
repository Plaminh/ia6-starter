// R11, R12: receiving a photo, and the files in UPLOAD_DIR.
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { ApiError } from './errors.js';

const MAX_BYTES = 256 * 1024;
const URL_PREFIX = '/uploads/';

const TYPES = [
  { extension: '.png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: '.jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
];

const refused = (message) => new ApiError('VALIDATION', { photo: message });

// any() and not single('photo'): a file over the limit must be 413 even when it
// is in another field or is not the only file. The files are counted afterwards.
// They stay in memory, so a refused upload never reaches UPLOAD_DIR.
const parseForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 10, fields: 20 },
}).any();

export function receivePhoto(req, res, next) {
  parseForm(req, res, (err) => {
    if (!err) next();
    else if (err.code === 'LIMIT_FILE_SIZE') next(new ApiError('TOO_LARGE'));
    // Nothing is written yet, so every other error is a form that cannot be accepted.
    else next(refused('Send exactly one file, in the field "photo".'));
  });
}

// The one file of the request, with the extension its first bytes call for.
export function acceptedPhoto(files = []) {
  if (files.length !== 1 || files[0].fieldname !== 'photo') {
    throw refused('Send exactly one file, in the field "photo".');
  }
  const { buffer } = files[0];
  const type = TYPES.find(({ signature }) => buffer.subarray(0, signature.length).equals(signature));
  if (!type) throw refused('The file must be a PNG or a JPEG.');
  return { buffer, extension: type.extension };
}

export function createPhotoStore(uploadDir) {
  const root = path.resolve(uploadDir);
  mkdirSync(root, { recursive: true });
  const fileOf = (photo) => path.join(root, photo.slice(URL_PREFIX.length));

  return {
    root,
    // Stores the bytes under a new name and answers the photo's path.
    save({ buffer, extension }) {
      const name = `${randomUUID()}${extension}`;
      writeFileSync(path.join(root, name), buffer, { flag: 'wx' });
      return `${URL_PREFIX}${name}`;
    },
    remove(photo) {
      if (photo) rmSync(fileOf(photo), { force: true });
    },
  };
}
