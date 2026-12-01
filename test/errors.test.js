// R2, R13: one error shape; malformed JSON, unknown paths, errors inside the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { fixture } from './helpers.js';
import {
  MAX_BYTES, PNG_SIGNATURE, addItem, assertError, assertJson, bytesOf, listItems, sendPhoto, valid, withApi,
} from './support.js';

const BROKEN = ['{"title": "Grey umbrella",', '{title: "x"}', "{'title':'x'}", '{"a":1,}', 'not json', '{'];

test('R2 every success under /api except the 204 is JSON', async () => {
  await withApi(async (api) => {
    assertJson(await api.get('/api/health'), 200);
    assertJson(await api.get('/api/items'), 200);
    assertJson(await api.get('/api/items/i1'), 200);
    assertJson(await api.post('/api/items', valid()), 201);
    assertJson(await api.patch('/api/items/i1', { status: 'returned' }), 200);
    assertJson(await sendPhoto(api, 'i1', fixture('key-tag.png')), 200);
  });
});

test('R2 VALIDATION, UNAUTHORIZED, NOT_FOUND and TOO_LARGE share one shape; fields only with VALIDATION', async () => {
  await withApi(async (api) => {
    await addItem(api);
    assertError(await api.post('/api/items', valid({ title: 'ab' })), 'VALIDATION', ['title']);
    assertError(await api.post('/api/items', valid(), { key: null }), 'UNAUTHORIZED');
    assertError(await api.get('/api/items/nope'), 'NOT_FOUND');
    assertError(await sendPhoto(api, 'i1', bytesOf(PNG_SIGNATURE, MAX_BYTES + 1)), 'TOO_LARGE');
  });
});

test('R13 a body that is not valid JSON: 400 INVALID_JSON, nothing added or changed', async () => {
  await withApi(async (api) => {
    await addItem(api);
    const before = await listItems(api);
    for (const text of BROKEN) {
      assertError(await api.post('/api/items', text), 'INVALID_JSON');
      assertError(await api.patch('/api/items/i1', text), 'INVALID_JSON');
    }
    assert.deepEqual(await listItems(api), before);
  });
});

test('R13 invalid JSON is INVALID_JSON with or without the key, on every path', async () => {
  await withApi(async (api) => {
    await addItem(api);
    const requests = [
      ['POST', '/api/items'], ['PATCH', '/api/items/i1'], ['PATCH', '/api/items/nope'],
      ['DELETE', '/api/items/i1'], ['POST', '/api/items/i1/photo'], ['POST', '/api/nope'],
    ];
    for (const key of [null, 'wrong', undefined]) {
      for (const [method, url] of requests) {
        const options = key === undefined ? { json: '{"broken":' } : { json: '{"broken":', key };
        assertError(await api.send(method, url, options), 'INVALID_JSON');
      }
    }
    assert.equal((await listItems(api)).length, 4);
  });
});

test('R13 any other path under /api: 404 NOT_FOUND in the error shape, with or without the key', async () => {
  await withApi(async (api) => {
    assertJson(await api.get('/api/items'), 200);
    for (const url of ['/api/nope', '/api/item', '/api/items/i1/nope', '/api/health/more', '/api/a/b/c']) {
      assertError(await api.get(url, { key: null }), 'NOT_FOUND');
      assertError(await api.get(url), 'NOT_FOUND');
    }
    assertError(await api.post('/api/nope', { a: 1 }), 'NOT_FOUND');
    assertError(await api.post('/api/nope', { a: 1 }, { key: null }), 'NOT_FOUND');
    assertError(await api.del('/api/nope'), 'NOT_FOUND');
  });
});

test('R13 an error inside the server: 500 INTERNAL in the error shape, not an HTML page', async () => {
  await withApi(async (api) => {
    assertJson(await sendPhoto(api, 'i1', fixture('key-tag.png')), 200);
    // The upload folder becomes a plain file: the server can no longer write a photo into it.
    rmSync(api.uploadDir, { recursive: true, force: true });
    writeFileSync(api.uploadDir, 'not a folder');
    assertError(await sendPhoto(api, 'i2', fixture('bottle.jpg')), 'INTERNAL');
    assertJson(await api.get('/api/health'), 200);
  });
});
