// R11, R12: receiving a photo, and the files in UPLOAD_DIR.
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { ApiError } from './errors.js';

const MAX_BYTES = 256 * 1024;
// The whole form is held in memory while it is read: room for several files, no more.
const MAX_FORM_BYTES = 16 * MAX_BYTES;
const URL_PREFIX = '/uploads/';

const TYPES = [
  { extension: '.png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: '.jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
];

const refused = (message) => new ApiError('VALIDATION', { photo: message });

// R11: the file name is ignored, so a file may come with an empty one, or with
// none (what fetch and FormData send for the name ''). The parser reads such a
// part as a text field, which does not keep its bytes, and Multer drops a file
// whose name ends up empty, before its size limit applies. So each of these
// files gets a placeholder name. No name from the client is ever used.

// A part with a filename or a Content-Type is a file; a plain text field has
// neither. Gives each file part without a filename, or with filename="", the
// placeholder. The body is handled as latin1, which keeps every byte as it is.
function nameUnnamedFiles(body, boundary) {
  const delimiter = `--${boundary}`;
  const parts = body.toString('latin1').split(delimiter).map((part) => {
    const end = part.indexOf('\r\n\r\n');
    if (!part.startsWith('\r\n') || end === -1) return part;
    const headers = part.slice(0, end);
    const isTyped = /^content-type:/im.test(headers);
    const named = headers.replace(/^content-disposition:.*$/im, (line) => {
      const withoutEmpty = line.replace(/;\s*filename=""/i, '');
      const isFile = isTyped || withoutEmpty !== line;
      return isFile && !/;\s*filename\*?=/i.test(withoutEmpty) ? `${withoutEmpty}; filename="unnamed"` : line;
    });
    return named + part.slice(end);
  });
  return Buffer.from(parts.join(delimiter), 'latin1');
}

// Gives Multer's parser the request body, with every file named.
function feedParser(req, busboy) {
  // A name such as ".." is reduced to an empty one by the parser.
  busboy.prependListener('file', (field, stream, info) => {
    info.filename ||= 'unnamed';
  });

  // The parser has already refused a form without a boundary.
  const [, quoted, plain] = /boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(req.headers['content-type']);
  const chunks = [];
  let size = 0;
  const collect = (chunk) => {
    size += chunk.length;
    if (size <= MAX_FORM_BYTES) {
      chunks.push(chunk);
      return;
    }
    req.off('data', collect);
    chunks.length = 0;
    busboy.destroy(new ApiError('TOO_LARGE'));
  };
  req.on('data', collect);
  req.on('end', () => {
    if (size <= MAX_FORM_BYTES) busboy.end(nameUnnamedFiles(Buffer.concat(chunks), quoted ?? plain));
  });
}

// any() and not single('photo'): a file over the limit must be 413 even when it
// is in another field or is not the only file. The files are counted afterwards.
// They stay in memory, so a refused upload never reaches UPLOAD_DIR.
const parseForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 10, fields: 20 },
  streamHandler: feedParser,
}).any();

export function receivePhoto(req, res, next) {
  parseForm(req, res, (err) => {
    if (!err) next();
    else if (err.code === 'LIMIT_FILE_SIZE' || err.code === 'TOO_LARGE') next(new ApiError('TOO_LARGE'));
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
