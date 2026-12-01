// R9, R10: changing and removing an item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.js';
import { CATEGORIES, SEED_ITEMS } from '../src/data.js';
import {
  addItem, addPhoto, assertError, assertGone, assertJson, assertServed, filesWith, getItem,
  itemUrl, listIds, listItems, withApi,
} from './support.js';

async function change(api, id, body) {
  const res = await api.patch(itemUrl(id), body);
  assertJson(res, 200);
  return res.body;
}

async function assertRefused(api, id, cases) {
  const before = await listItems(api);
  for (const [body, fields] of cases) {
    assertError(await api.patch(itemUrl(id), body), 'VALIDATION', fields);
    assert.deepEqual(await listItems(api), before, `something changed after ${JSON.stringify(body)}`);
  }
}

test('R9 one field sent: 200 with the whole item, the other fields keep their value', async () => {
  await withApi(async (api) => {
    let expected = await getItem(api, 'i1');
    const steps = [{ title: 'White phone' }, { place: 'Library' }, { category: 'other' }, { status: 'returned' }];
    for (const body of steps) {
      expected = { ...expected, ...body };
      assert.deepEqual(await change(api, 'i1', body), expected);
      assert.deepEqual(await getItem(api, 'i1'), expected);
    }
  });
});

test('R9 all four fields at once, title and place trimmed; status can go back to waiting', async () => {
  await withApi(async (api) => {
    const body = { title: '  Brown wallet  ', place: '  Gate 2  ', category: 'wallet', status: 'waiting' };
    const expected = { ...SEED_ITEMS[1], ...body, title: 'Brown wallet', place: 'Gate 2' };
    assert.deepEqual(await change(api, 'i2', body), expected);
    assert.deepEqual(await getItem(api, 'i2'), expected);
  });
});

test('R9 the limits of R7 are accepted by PATCH, counted after trimming', async () => {
  await withApi(async (api) => {
    for (const body of [
      { title: 'abc' }, { title: `  ${'t'.repeat(80)}  ` }, { place: 'x' }, { place: `  ${'p'.repeat(60)}  ` },
      ...CATEGORIES.map((category) => ({ category })),
    ]) {
      const item = await change(api, 'i1', body);
      for (const [name, value] of Object.entries(body)) assert.equal(item[name], value.trim());
    }
  });
});

test('R9 id, photo, createdAt and unknown fields are ignored', async () => {
  await withApi(async (api) => {
    const withPhoto = await addPhoto(api, 'i1', fixture('key-tag.png'));
    const item = await change(api, 'i1', {
      title: 'Phone with a new title', id: 'free', photo: null, createdAt: '2000-01-01T00:00:00.000Z',
      owner: 'someone', isAdmin: true,
    });
    assert.deepEqual(item, { ...withPhoto, title: 'Phone with a new title' });
    assert.deepEqual(await getItem(api, 'i1'), item);
    assertError(await api.get(itemUrl('free'), { key: null }), 'NOT_FOUND');
    assert.deepEqual(await change(api, 'i2', { photo: '/uploads/mine.png' }), SEED_ITEMS[1]);
  });
});

test('R9 a body with none of the four fields: 200 with the item, nothing changed', async () => {
  await withApi(async (api) => {
    for (const body of [{}, { colour: 'red' }, { id: 'other-id' }]) {
      assert.deepEqual(await change(api, 'i1', body), SEED_ITEMS[0]);
    }
    assert.deepEqual(await listItems(api), [...SEED_ITEMS].reverse());
  });
});

test('R9 each invalid value is refused with its field, nothing changes', async () => {
  await withApi(async (api) => {
    await change(api, 'i1', { title: 'A valid change' });
    const invalid = {
      title: ['', '   ', 'ab', '  ab  ', 'a'.repeat(81), null, 12345, ['abc'], false],
      place: ['', '   ', 'p'.repeat(61), null, 0, ['Hall'], false],
      category: ['', 'keys', 'Phone', ' phone', null, 3, ['phone']],
      status: ['', 'lost', 'Waiting', 'RETURNED', ' waiting', null, true, ['waiting']],
    };
    const cases = Object.entries(invalid)
      .flatMap(([name, values]) => values.map((value) => [{ [name]: value }, [name]]));
    await assertRefused(api, 'i1', cases);
  });
});

test('R9 one invalid field: the valid fields of the same request do not change either', async () => {
  await withApi(async (api) => {
    await change(api, 'i1', { title: 'A valid change' });
    await assertRefused(api, 'i1', [
      [{ title: 'Should not be stored', status: 'lost' }, ['status']],
      [{ status: 'returned', title: 'ab' }, ['title']],
      [{ title: 'Should not be stored', place: 'Nowhere', category: 'keys' }, ['category']],
      [{ category: 'bag', place: '' }, ['place']],
    ]);
  });
});

test('R9 every invalid field is named, and no valid one', async () => {
  await withApi(async (api) => {
    await change(api, 'i1', { title: 'A valid change' });
    await assertRefused(api, 'i1', [
      [{ title: 'ab', place: '', category: 'keys', status: 'lost' }, ['title', 'place', 'category', 'status']],
      [{ title: 'A good title', place: '', status: 'lost' }, ['place', 'status']],
    ]);
  });
});

test('R9 an unknown item is 404 before the fields are checked', async () => {
  await withApi(async (api) => {
    await change(api, 'i1', { status: 'returned' });
    const before = await listItems(api);
    for (const body of [{ title: 'A fine title' }, { title: 'ab', status: 'lost' }, {}]) {
      assertError(await api.patch(itemUrl('nope'), body), 'NOT_FOUND');
    }
    assert.deepEqual(await listItems(api), before);
  });
});

test('R10 DELETE: 204 with no body, then GET is 404 and the list no longer has the item', async () => {
  await withApi(async (api) => {
    const item = await addItem(api);
    const res = await api.del(itemUrl(item.id));
    assert.equal(res.status, 204, res.text);
    assert.equal(res.bytes.length, 0);
    assertError(await api.get(itemUrl(item.id), { key: null }), 'NOT_FOUND');
    assert.deepEqual(await listIds(api), ['i3', 'i2', 'i1']);
    assert.equal((await api.del(itemUrl('i2'))).status, 204);
    assert.deepEqual(await listIds(api), ['i3', 'i1']);
    assert.deepEqual(await listIds(api, '?status=returned'), []);
  });
});

test('R10 a second DELETE, or an unknown id: 404 NOT_FOUND, nothing else removed', async () => {
  await withApi(async (api) => {
    assert.equal((await api.del(itemUrl('i2'))).status, 204);
    assertError(await api.del(itemUrl('i2')), 'NOT_FOUND');
    assertError(await api.del(itemUrl('nope')), 'NOT_FOUND');
    assertError(await api.patch(itemUrl('i2'), { title: 'Back again' }), 'NOT_FOUND');
    assert.deepEqual(await listIds(api), ['i3', 'i1']);
  });
});

test('R10 the photo of a removed item is gone, from /uploads and from UPLOAD_DIR; others stay', async () => {
  await withApi(async (api) => {
    const png = fixture('key-tag.png');
    const jpg = fixture('bottle.jpg');
    const removed = (await addPhoto(api, 'i1', png)).photo;
    const kept = (await addPhoto(api, 'i3', jpg)).photo;
    assert.equal(api.stored().length, 2);
    assert.equal((await api.del(itemUrl('i1'))).status, 204);
    await assertGone(api, removed);
    assert.equal(api.stored().length, 1);
    assert.deepEqual(filesWith(api.uploadDir, api.stored(), png), []);
    await assertServed(api, kept, jpg, 'image/jpeg');
  });
});
