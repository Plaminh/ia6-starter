// The Express app of the lost-and-found desk.
// What the API must do: brief-ia6.md, rules R1–R13.
import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { ApiError, errorHandler } from './errors.js';
import { createItemStore } from './items.js';
import { acceptedPhoto, createPhotoStore, receivePhoto } from './photos.js';
import { changedFields, newItemFields, statusFilter } from './validate.js';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest();

// R6: X-Desk-Key must be exactly the desk key.
function deskKeyCheck(deskKey) {
  const expected = sha256(Buffer.from(deskKey, 'utf8'));
  return (req, res, next) => {
    const sent = req.get('X-Desk-Key');
    // Node reads header bytes as latin1: turn them back into the bytes that were sent.
    const ok = sent !== undefined && timingSafeEqual(sha256(Buffer.from(sent, 'latin1')), expected);
    next(ok ? undefined : new ApiError('UNAUTHORIZED'));
  };
}

export function createApp({ deskKey, uploadDir }) {
  const items = createItemStore();
  const photos = createPhotoStore(uploadDir);
  const requireKey = deskKeyCheck(deskKey);

  const app = express();
  // Only the paths of the brief exist (R13). Set before the first route.
  app.set('case sensitive routing', true);
  app.set('strict routing', true);

  // R13: the body is read before the key is checked, so that invalid JSON is
  // INVALID_JSON with or without the key. strict: false, because a string or a
  // number is valid JSON too.
  app.use(express.json({ strict: false }));
  // Any other problem with the body waits until the key has been checked (R6).
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      next(new ApiError('INVALID_JSON'));
      return;
    }
    req.bodyError = err;
    next();
  });
  const requireBody = (req, res, next) => next(req.bodyError);

  // Answers 404 before the body or the file is checked (R9, R12).
  const requireItem = (req, res, next) => {
    items.get(req.params.id);
    next();
  };

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/items', (req, res) => {
    res.json({ items: items.list(statusFilter(req.query.status)) });
  });

  app.get('/api/items/:id', (req, res) => {
    res.json(items.get(req.params.id));
  });

  app.post('/api/items', requireKey, requireBody, (req, res) => {
    res.status(201).json(items.add(newItemFields(req.body)));
  });

  app.patch('/api/items/:id', requireKey, requireItem, requireBody, (req, res) => {
    const item = items.get(req.params.id);
    res.json(Object.assign(item, changedFields(req.body)));
  });

  app.delete('/api/items/:id', requireKey, (req, res) => {
    const item = items.get(req.params.id);
    photos.remove(item.photo);
    items.remove(item);
    res.status(204).end();
  });

  app.post('/api/items/:id/photo', requireKey, requireItem, receivePhoto, (req, res) => {
    // Looked up again: the item may have been removed while the file was arriving.
    const item = items.get(req.params.id);
    const previous = item.photo;
    item.photo = photos.save(acceptedPhoto(req.files));
    photos.remove(previous);
    res.json(item);
  });

  // Only the photo an item has now is served.
  app.get('/uploads/:name', (req, res, next) => {
    const { name } = req.params;
    if (!items.findByPhoto(`/uploads/${name}`)) throw new ApiError('NOT_FOUND');
    // sendFile takes Content-Type from the extension, which follows the bytes (R11).
    res.sendFile(name, { root: photos.root, headers: { 'X-Content-Type-Options': 'nosniff' } }, (err) => {
      if (err) next(err);
    });
  });

  app.use((req, res, next) => next(new ApiError('NOT_FOUND')));
  app.use(errorHandler);

  return app;
}
