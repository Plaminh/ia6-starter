// R6: the desk key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_KEY, fixture } from './helpers.js';
import {
  MAX_BYTES, PNG_SIGNATURE, addPhoto, assertError, assertJson, assertServed, bytesOf,
  getItem, itemUrl, listItems, sendPhoto, valid, withApi,
} from './support.js';

const BAD_KEYS = [
  null, '', 'wrong', TEST_KEY.toUpperCase(), TEST_KEY.slice(0, -1), `${TEST_KEY}x`,
  `x${TEST_KEY}`, `Bearer ${TEST_KEY}`,
];

test('R6 POST without the exact key: 401, nothing added', async () => {
  await withApi(async (api) => {
    assertJson(await api.post('/api/items', valid()), 201);
    const before = await listItems(api);
    for (const key of BAD_KEYS) {
      assertError(await api.post('/api/items', valid(), { key }), 'UNAUTHORIZED');
    }
    assert.deepEqual(await listItems(api), before);
  });
});

test('R6 PATCH without the exact key: 401, nothing changed', async () => {
  await withApi(async (api) => {
    assertJson(await api.patch(itemUrl('i1'), { title: 'Changed by the desk' }), 200);
    const before = await listItems(api);
    for (const key of BAD_KEYS) {
      assertError(await api.patch(itemUrl('i1'), { title: 'Changed by a stranger' }, { key }), 'UNAUTHORIZED');
    }
    assert.deepEqual(await listItems(api), before);
  });
});

test('R6 DELETE without the exact key: 401, nothing removed', async () => {
  await withApi(async (api) => {
    assert.equal((await api.del(itemUrl('i3'))).status, 204);
    const before = await listItems(api);
    for (const key of BAD_KEYS) {
      assertError(await api.del(itemUrl('i1'), { key }), 'UNAUTHORIZED');
    }
    assert.deepEqual(await listItems(api), before);
  });
});

test('R6 photo upload without the exact key: 401, no file stored, the old photo stays', async () => {
  await withApi(async (api) => {
    const png = fixture('key-tag.png');
    const { photo } = await addPhoto(api, 'i1', png);
    const files = api.stored();
    for (const key of BAD_KEYS) {
      assertError(await sendPhoto(api, 'i1', fixture('bottle.jpg'), { key }), 'UNAUTHORIZED');
      assertError(await sendPhoto(api, 'i2', fixture('bottle.jpg'), { key }), 'UNAUTHORIZED');
    }
    assert.deepEqual(api.stored(), files);
    assert.equal((await getItem(api, 'i1')).photo, photo);
    assert.equal((await getItem(api, 'i2')).photo, null);
    await assertServed(api, photo, png, 'image/png');
  });
});

test('R6 the key is checked first: unknown id or invalid body without it is still 401', async () => {
  await withApi(async (api) => {
    assertError(await api.patch(itemUrl('nope'), { title: 'A fine title' }), 'NOT_FOUND');
    for (const key of [null, 'wrong']) {
      assertError(await api.post('/api/items', {}, { key }), 'UNAUTHORIZED');
      assertError(await api.post('/api/items', { title: 1, category: 'keys' }, { key }), 'UNAUTHORIZED');
      assertError(await api.patch(itemUrl('i1'), { status: 'lost' }, { key }), 'UNAUTHORIZED');
      assertError(await api.patch(itemUrl('nope'), { title: 'x' }, { key }), 'UNAUTHORIZED');
      assertError(await api.del(itemUrl('nope'), { key }), 'UNAUTHORIZED');
    }
  });
});

test('R6 the key is checked first: unknown id or invalid file without it is still 401', async () => {
  await withApi(async (api) => {
    await addPhoto(api, 'i1', fixture('key-tag.png'));
    const files = api.stored();
    const bad = [fixture('not-a-photo.html'), bytesOf(PNG_SIGNATURE, MAX_BYTES + 1)];
    for (const key of [null, 'wrong']) {
      for (const bytes of bad) {
        assertError(await sendPhoto(api, 'i1', bytes, { key }), 'UNAUTHORIZED');
        assertError(await sendPhoto(api, 'nope', bytes, { key }), 'UNAUTHORIZED');
      }
      assertError(await api.upload('/api/items/i1/photo', null, { key }), 'UNAUTHORIZED');
      assertError(await sendPhoto(api, 'nope', fixture('key-tag.png'), { key }), 'UNAUTHORIZED');
    }
    assert.deepEqual(api.stored(), files);
  });
});

test('R6 the GET requests need no key', async () => {
  await withApi(async (api) => {
    const { photo } = await addPhoto(api, 'i1', fixture('key-tag.png'));
    for (const key of [null, 'wrong']) {
      assertJson(await api.get('/api/health', { key }), 200);
      assertJson(await api.get('/api/items', { key }), 200);
      assertJson(await api.get('/api/items?status=waiting', { key }), 200);
      assertJson(await api.get(itemUrl('i1'), { key }), 200);
      assert.equal((await api.get(photo, { key })).status, 200);
    }
  });
});
