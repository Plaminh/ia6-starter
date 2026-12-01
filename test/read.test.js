// R3, R4, R5: what an item is, the list, one item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_ITEMS, CATEGORIES } from '../src/data.js';
import {
  FIELDS, addItem, assertError, assertJson, getItem, itemUrl, listIds, listItems, valid, withApi,
} from './support.js';

const ISO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|\+00:00)$/;

test('R3 every item, seeded or added, has exactly the seven fields with their types', async () => {
  await withApi(async (api) => {
    const added = await addItem(api);
    const items = await listItems(api);
    assert.equal(items.length, 4);
    for (const item of [...items, added, await getItem(api, added.id), await getItem(api, 'i1')]) {
      assert.deepEqual(Object.keys(item).sort(), FIELDS, JSON.stringify(item));
      for (const name of ['id', 'title', 'place']) assert.equal(typeof item[name], 'string', name);
      assert.ok(CATEGORIES.includes(item.category), item.category);
      assert.ok(['waiting', 'returned'].includes(item.status), item.status);
      assert.equal(item.photo, null);
      assert.match(item.createdAt, ISO_UTC);
    }
  });
});

test('R3 createdAt of a new item is the time it was added, in ISO 8601 UTC', async () => {
  await withApi(async (api) => {
    const before = Date.now();
    const item = await addItem(api);
    const after = Date.now();
    assert.match(item.createdAt, ISO_UTC);
    const at = Date.parse(item.createdAt);
    assert.ok(at >= before - 2000 && at <= after + 2000, `createdAt ${item.createdAt} is not now`);
  });
});

test('R4 GET /api/items lists the seed items as i3, i2, i1, unchanged', async () => {
  await withApi(async (api) => {
    assert.deepEqual(await listItems(api), [...SEED_ITEMS].reverse());
  });
});

test('R4 the item added last comes first, even when items are added in the same instant', async () => {
  await withApi(async (api) => {
    const ids = [];
    for (const title of ['Mango keyring', 'Zebra scarf', 'Apple charger', 'Kite bag', 'Beige wallet']) {
      ids.push((await addItem(api, { title })).id);
    }
    assert.deepEqual(await listIds(api), [...ids.reverse(), 'i3', 'i2', 'i1']);
  });
});

test('R4 ?status keeps only that status, in the same order', async () => {
  await withApi(async (api) => {
    const first = await addItem(api, { title: 'First added' });
    const second = await addItem(api, { title: 'Second added' });
    assertJson(await api.patch(itemUrl(first.id), { status: 'returned' }), 200);
    assert.deepEqual(await listIds(api, '?status=waiting'), [second.id, 'i3', 'i1']);
    assert.deepEqual(await listIds(api, '?status=returned'), [first.id, 'i2']);
    assert.deepEqual(await listIds(api), [second.id, first.id, 'i3', 'i2', 'i1']);
  });
});

test('R4 changing an item does not move it in the list', async () => {
  await withApi(async (api) => {
    assertJson(await api.patch(itemUrl('i1'), { title: 'Black phone, found again', status: 'returned' }), 200);
    assert.deepEqual(await listIds(api), ['i3', 'i2', 'i1']);
    assert.deepEqual(await listIds(api, '?status=returned'), ['i2', 'i1']);
  });
});

test('R4 any other status, the empty one included: 400 with fields.status', async () => {
  await withApi(async (api) => {
    assert.deepEqual(await listIds(api, '?status=waiting'), ['i3', 'i1']);
    for (const value of ['', 'lost', 'Waiting', 'RETURNED', 'all', 'wait', 'waiting,returned']) {
      const res = await api.get(`/api/items?status=${encodeURIComponent(value)}`, { key: null });
      assertError(res, 'VALIDATION', ['status']);
    }
  });
});

test('R4 other query parameters are ignored', async () => {
  await withApi(async (api) => {
    assert.deepEqual(await listIds(api, '?sort=asc&limit=1&page=2&title=zzz'), ['i3', 'i2', 'i1']);
    assert.deepEqual(await listIds(api, '?status=returned&limit=0&q=zzz'), ['i2']);
  });
});

test('R5 GET /api/items/:id answers 200 with the item itself', async () => {
  await withApi(async (api) => {
    for (const seed of SEED_ITEMS) assert.deepEqual(await getItem(api, seed.id), seed);
    const added = await addItem(api, valid({ title: 'Red lunch box' }));
    assert.deepEqual(await getItem(api, added.id), added);
  });
});

test('R5 an id that does not exist, or no longer exists: 404 NOT_FOUND', async () => {
  await withApi(async (api) => {
    await getItem(api, 'i1');
    for (const id of ['nope', 'i999', 'constructor', '__proto__', 'toString', '0']) {
      assertError(await api.get(itemUrl(id), { key: null }), 'NOT_FOUND');
    }
    assert.equal((await api.del(itemUrl('i1'))).status, 204);
    assertError(await api.get(itemUrl('i1'), { key: null }), 'NOT_FOUND');
  });
});
