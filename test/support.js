// Shared checks for the test files. It asks only for what brief-ia6.md says.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { startApi } from './helpers.js';

export const MAX_BYTES = 262144;
export const FIELDS = ['category', 'createdAt', 'id', 'photo', 'place', 'status', 'title'];
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const STATUS_OF = {
  VALIDATION: 400,
  INVALID_JSON: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  TOO_LARGE: 413,
  INTERNAL: 500,
};

// A freshly started server for one test, always stopped afterwards.
export async function withApi(run, options) {
  const api = await startApi(options);
  try {
    await run(api);
  } finally {
    await api.stop();
  }
}

// A file of exactly `size` bytes that begins with `signature`.
export function bytesOf(signature, size = signature.length + 32, filler = 0) {
  const bytes = Buffer.alloc(size, filler);
  Buffer.from(signature).copy(bytes);
  return bytes;
}

export function assertJson(res, status) {
  assert.equal(res.status, status, `expected ${status}, got ${res.status}: ${res.text}`);
  assert.match(res.type, /^application\/json\b/i, `Content-Type is "${res.type}": ${res.text}`);
}

// R2: the one error shape. `fields` lists the names error.fields must have, exactly.
export function assertError(res, code, fields) {
  assertJson(res, STATUS_OF[code]);
  assert.deepEqual(Object.keys(res.body ?? {}), ['error'], res.text);
  const { error } = res.body;
  assert.equal(error.code, code, res.text);
  assert.equal(typeof error.message, 'string', res.text);
  assert.ok(error.message.length > 0, `empty message: ${res.text}`);
  const keys = code === 'VALIDATION' ? ['code', 'fields', 'message'] : ['code', 'message'];
  assert.deepEqual(Object.keys(error).sort(), keys, res.text);
  if (code !== 'VALIDATION') return;
  if (fields) assert.deepEqual(Object.keys(error.fields).sort(), [...fields].sort(), res.text);
  for (const [name, message] of Object.entries(error.fields)) {
    assert.equal(typeof message, 'string', `fields.${name} is not a string: ${res.text}`);
    assert.ok(message.length > 0, `fields.${name} is empty: ${res.text}`);
  }
}

// R12 names fields.photo; a form with a second field may say something about that one too.
export function assertPhotoRefused(res) {
  assertError(res, 'VALIDATION');
  assert.ok(Object.hasOwn(res.body.error.fields, 'photo'), `no fields.photo: ${res.text}`);
}

export function valid(extra = {}) {
  return { title: 'Grey umbrella', place: 'Hall E', category: 'other', ...extra };
}

export async function addItem(api, extra) {
  const res = await api.post('/api/items', valid(extra));
  assertJson(res, 201);
  return res.body;
}

export const itemUrl = (id) => `/api/items/${encodeURIComponent(id)}`;

export async function getItem(api, id) {
  const res = await api.get(itemUrl(id), { key: null });
  assertJson(res, 200);
  return res.body;
}

export async function listItems(api, query = '') {
  const res = await api.get(`/api/items${query}`, { key: null });
  assertJson(res, 200);
  assert.deepEqual(Object.keys(res.body), ['items'], res.text);
  return res.body.items;
}

export const listIds = async (api, query) => (await listItems(api, query)).map((item) => item.id);

export function sendPhoto(api, id, bytes, { filename = 'tag.png', type = 'image/png', ...options } = {}) {
  return api.upload(`${itemUrl(id)}/photo`, { bytes, filename, type }, options);
}

export async function addPhoto(api, id, bytes, options) {
  const res = await sendPhoto(api, id, bytes, options);
  assertJson(res, 200);
  assert.match(String(res.body.photo), /^\/uploads\/[^/\\]+\.(png|jpg)$/, res.text);
  return res.body;
}

// Which of these files in `dir` have exactly these bytes.
export function filesWith(dir, names, bytes) {
  return names.filter((name) => {
    const file = path.join(dir, name);
    return statSync(file).isFile() && readFileSync(file).equals(bytes);
  });
}

export async function assertServed(api, url, bytes, mime) {
  const res = await api.get(url, { key: null });
  assert.equal(res.status, 200, `GET ${url}: ${res.status}`);
  assert.match(res.type, new RegExp(`^${mime}\\s*(;|$)`, 'i'), `Content-Type is "${res.type}"`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(res.bytes.equals(bytes), `GET ${url} does not answer the bytes that were sent`);
}

export async function assertGone(api, url) {
  const res = await api.get(url, { key: null });
  assert.equal(res.status, 404, `GET ${url}: expected 404, got ${res.status}`);
}
