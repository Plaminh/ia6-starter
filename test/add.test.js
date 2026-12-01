// R7, R8: adding an item, and its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../src/data.js';
import {
  FIELDS, addItem, assertError, assertJson, getItem, itemUrl, listItems, valid, withApi,
} from './support.js';

// Each case must be refused with exactly these fields, and add nothing.
async function assertRefused(api, cases) {
  const before = await listItems(api);
  for (const [body, fields] of cases) {
    assertError(await api.post('/api/items', body), 'VALIDATION', fields);
  }
  assert.deepEqual(await listItems(api), before);
}

test('R7 a valid body: 201 with the new item as the whole body, then in GET and first in the list', async () => {
  await withApi(async (api) => {
    const res = await api.post('/api/items', { title: 'Green raincoat', place: 'Canteen', category: 'other' });
    assertJson(res, 201);
    assert.deepEqual(Object.keys(res.body).sort(), FIELDS, res.text);
    const { id, createdAt, ...rest } = res.body;
    assert.deepEqual(rest, {
      title: 'Green raincoat', place: 'Canteen', category: 'other', status: 'waiting', photo: null,
    });
    assert.equal(typeof id, 'string');
    assert.equal(typeof createdAt, 'string');
    assert.deepEqual(await getItem(api, id), res.body);
    assert.deepEqual((await listItems(api))[0], res.body);
  });
});

test('R7 title and place are stored without the spaces at the start and the end', async () => {
  await withApi(async (api) => {
    const item = await addItem(api, { title: '   Green  rain coat   ', place: '  Hall  E  ' });
    assert.equal(item.title, 'Green  rain coat');
    assert.equal(item.place, 'Hall  E');
    assert.deepEqual(await getItem(api, item.id), item);
  });
});

test('R7 the shortest and longest lengths are accepted, counted after trimming', async () => {
  await withApi(async (api) => {
    const cases = [
      { title: 'abc' }, { title: 'a'.repeat(80) }, { title: `   ${'b'.repeat(80)}   ` },
      { place: 'x' }, { place: 'p'.repeat(60) }, { place: `   ${'q'.repeat(60)}   ` },
    ];
    for (const extra of cases) {
      const item = await addItem(api, extra);
      for (const [name, value] of Object.entries(extra)) assert.equal(item[name], value.trim());
    }
    assert.equal((await listItems(api)).length, 3 + cases.length);
  });
});

test('R7 each of the six categories is accepted', async () => {
  await withApi(async (api) => {
    for (const category of CATEGORIES) {
      assert.equal((await addItem(api, { category })).category, category);
    }
  });
});

test('R7 a title too short or too long after trimming: 400 with fields.title, nothing added', async () => {
  await withApi(async (api) => {
    await addItem(api);
    await assertRefused(api, ['ab', '  ab  ', 'a        ', '', '      ', 'a'.repeat(81)]
      .map((title) => [valid({ title }), ['title']]));
  });
});

test('R7 a place that is empty after trimming or too long: 400 with fields.place, nothing added', async () => {
  await withApi(async (api) => {
    await addItem(api);
    await assertRefused(api, ['', '     ', 'p'.repeat(61)].map((place) => [valid({ place }), ['place']]));
  });
});

test('R7 a category that is not one of the six, written exactly so: 400 with fields.category', async () => {
  await withApi(async (api) => {
    await addItem(api);
    await assertRefused(api, ['keys', 'Phone', 'CARD', ' phone', 'bag ', '', 'toString']
      .map((category) => [valid({ category }), ['category']]));
  });
});

test('R7 a field that is missing or not a string: 400 naming that field, nothing added', async () => {
  await withApi(async (api) => {
    await addItem(api);
    const cases = [];
    for (const name of ['title', 'place', 'category']) {
      const missing = valid();
      delete missing[name];
      cases.push([missing, [name]]);
      for (const value of [null, 12345, true, ['phone'], { value: 'phone' }]) {
        cases.push([valid({ [name]: value }), [name]]);
      }
    }
    await assertRefused(api, cases);
  });
});

test('R7 every invalid field is named, not only the first, and no valid one', async () => {
  await withApi(async (api) => {
    await addItem(api);
    await assertRefused(api, [
      [{}, ['title', 'place', 'category']],
      [{ title: 'ab', place: '', category: 'keys' }, ['title', 'place', 'category']],
      [valid({ title: 'ab', place: '' }), ['title', 'place']],
      [valid({ title: 7, category: 'keys' }), ['title', 'category']],
      [valid({ place: null, category: null }), ['place', 'category']],
    ]);
  });
});

test('R7 any other field of the body is ignored: not stored, not answered', async () => {
  await withApi(async (api) => {
    const before = Date.now();
    const item = await addItem(api, {
      id: 'i1', status: 'returned', photo: '/uploads/mine.png', createdAt: '2000-01-01T00:00:00.000Z',
      owner: 'someone', isAdmin: true,
    });
    assert.deepEqual(Object.keys(item).sort(), FIELDS);
    assert.notEqual(item.id, 'i1');
    assert.equal(item.status, 'waiting');
    assert.equal(item.photo, null);
    assert.ok(Date.parse(item.createdAt) >= before - 2000, item.createdAt);
    assert.deepEqual(await getItem(api, item.id), item);
    assert.equal((await getItem(api, 'i1')).title, 'Black phone, cracked screen');
  });
});

test('R8 every new id is a string no other item has', async () => {
  await withApi(async (api) => {
    const ids = ['i1', 'i2', 'i3'];
    for (let n = 0; n < 8; n += 1) {
      const { id } = await addItem(api);
      assert.equal(typeof id, 'string');
      assert.ok(id.length > 0);
      assert.ok(!ids.includes(id), `id ${id} is given twice`);
      ids.push(id);
    }
  });
});

test('R8 an id is never given again after its item is removed', async () => {
  await withApi(async (api) => {
    const seen = new Set(['i1', 'i2', 'i3']);
    const addNew = async () => {
      const { id } = await addItem(api);
      assert.ok(!seen.has(id), `id ${id} was already given`);
      seen.add(id);
      return id;
    };
    const remove = async (id) => assert.equal((await api.del(itemUrl(id))).status, 204);

    // The newest item removed, then another added, several times over.
    for (let n = 0; n < 3; n += 1) await remove(await addNew());
    // A seed item removed while newer ones stay.
    const a = await addNew();
    await addNew();
    await remove('i1');
    await addNew();
    await remove(a);
    await addNew();
    // Every item removed.
    for (const item of await listItems(api)) await remove(item.id);
    await addNew();
    await addNew();
  });
});
