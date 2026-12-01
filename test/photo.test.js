// R11, R12: a photo accepted, a photo refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.js';
import { SEED_ITEMS } from '../src/data.js';
import {
  JPEG_SIGNATURE, MAX_BYTES, PNG_SIGNATURE, addPhoto, assertError, assertGone, assertPhotoRefused,
  assertServed, bytesOf, filesWith, getItem, sendPhoto, withApi,
} from './support.js';

const PATH = '/api/items/i1/photo';
const png = () => fixture('key-tag.png');
const jpg = () => fixture('bottle.jpg');
const html = () => fixture('not-a-photo.html');

async function assertAccepted(api, bytes, extension, mime, options) {
  const item = await addPhoto(api, 'i1', bytes, options);
  assert.ok(item.photo.endsWith(extension), `${item.photo} should end in ${extension}`);
  assert.deepEqual(item, { ...SEED_ITEMS[0], photo: item.photo });
  assert.deepEqual(await getItem(api, 'i1'), item);
  await assertServed(api, item.photo, bytes, mime);
  assert.equal(filesWith(api.uploadDir, api.stored(), bytes).length, 1, 'the file is not in UPLOAD_DIR');
}

// i1 gets a photo first. After each refused request: the same files, the same photos.
async function assertNothingStored(api, attempts) {
  const original = png();
  const { photo } = await addPhoto(api, 'i1', original);
  const files = api.stored();
  for (const attempt of attempts) {
    await attempt();
    assert.deepEqual(api.stored(), files, 'a refused upload changed UPLOAD_DIR');
    assert.equal((await getItem(api, 'i1')).photo, photo);
    assert.equal((await getItem(api, 'i2')).photo, null);
  }
  await assertServed(api, photo, original, 'image/png');
}

test('R11 a real PNG: 200 with the whole item, served back as image/png with nosniff', async () => {
  await withApi(async (api) => {
    await assertAccepted(api, png(), '.png', 'image/png');
  });
});

test('R11 a real JPEG: 200, a name ending in .jpg, served back as image/jpeg with nosniff', async () => {
  await withApi(async (api) => {
    await assertAccepted(api, jpg(), '.jpg', 'image/jpeg', { filename: 'bottle.jpg', type: 'image/jpeg' });
  });
});

test('R11 a real PNG named shop.html and declared text/html: stored as .png, served as image/png', async () => {
  await withApi(async (api) => {
    await assertAccepted(api, png(), '.png', 'image/png', { filename: 'shop.html', type: 'text/html' });
  });
});

test('R11 a real JPEG named photo.png and declared image/png: stored as .jpg, served as image/jpeg', async () => {
  await withApi(async (api) => {
    await assertAccepted(api, jpg(), '.jpg', 'image/jpeg', { filename: 'photo.png', type: 'image/png' });
  });
});

test('R11 the first bytes alone decide: a bare signature with any name and type is accepted', async () => {
  await withApi(async (api) => {
    const options = { filename: 'notes', type: 'application/octet-stream' };
    for (const [bytes, extension] of [
      [bytesOf(PNG_SIGNATURE), '.png'],
      [Buffer.from(PNG_SIGNATURE), '.png'],
      [bytesOf([...JPEG_SIGNATURE, 0xdb]), '.jpg'],
      [bytesOf([...JPEG_SIGNATURE, 0xe1]), '.jpg'],
      [Buffer.from(JPEG_SIGNATURE), '.jpg'],
    ]) {
      const item = await addPhoto(api, 'i1', bytes, options);
      assert.ok(item.photo.endsWith(extension), `${item.photo} should end in ${extension}`);
    }
  });
});

test('R11 a file of exactly 262,144 bytes is accepted and served whole', async () => {
  await withApi(async (api) => {
    await assertAccepted(api, bytesOf(PNG_SIGNATURE, MAX_BYTES, 7), '.png', 'image/png');
  });
});

test('R11 no part of the stored name comes from the name the client sent', async () => {
  await withApi(async (api) => {
    for (const filename of ['zzqxsecretholiday.png', '../../zzqxsecretholiday.html', 'zzqxsecretholiday']) {
      const { photo } = await addPhoto(api, 'i1', png(), { filename });
      assert.doesNotMatch(photo, /zzqx|secret|holiday|\.\./i);
    }
  });
});

test('R11 a second photo replaces the first: new path, the old path is 404, the old file is gone', async () => {
  await withApi(async (api) => {
    const first = png();
    const second = Buffer.concat([png(), Buffer.from('second')]);
    const third = jpg();
    const otherBytes = bytesOf(PNG_SIGNATURE, 100, 3);
    const other = (await addPhoto(api, 'i3', otherBytes)).photo;
    let previous = (await addPhoto(api, 'i1', first)).photo;
    for (const [bytes, oldBytes, mime] of [[second, first, 'image/png'], [third, second, 'image/jpeg']]) {
      const { photo } = await addPhoto(api, 'i1', bytes);
      assert.notEqual(photo, previous);
      assert.equal((await getItem(api, 'i1')).photo, photo);
      await assertServed(api, photo, bytes, mime);
      await assertGone(api, previous);
      assert.equal(api.stored().length, 2, `UPLOAD_DIR: ${api.stored().join(', ')}`);
      assert.deepEqual(filesWith(api.uploadDir, api.stored(), oldBytes), []);
      previous = photo;
    }
    await assertServed(api, other, otherBytes, 'image/png');
  });
});

test('R12 without the key: 401 UNAUTHORIZED, no file stored, the photo stays', async () => {
  await withApi(async (api) => {
    await assertNothingStored(api, [null, 'wrong'].map((key) => async () => {
      assertError(await sendPhoto(api, 'i1', jpg(), { key }), 'UNAUTHORIZED');
    }));
  });
});

test('R12 an unknown item is 404 before the file is checked: no file stored', async () => {
  await withApi(async (api) => {
    const refuse = (send) => async () => assertError(await send(), 'NOT_FOUND');
    await assertNothingStored(api, [
      refuse(() => sendPhoto(api, 'nope', png())),
      refuse(() => sendPhoto(api, 'nope', html())),
      refuse(() => sendPhoto(api, 'nope', bytesOf(PNG_SIGNATURE, MAX_BYTES + 1))),
      refuse(() => api.upload('/api/items/nope/photo', null)),
      refuse(() => api.upload('/api/items/nope/photo', [{ bytes: png() }, { bytes: png() }])),
    ]);
  });
});

test('R12 a removed item takes no photo: 404, no file stored', async () => {
  await withApi(async (api) => {
    await addPhoto(api, 'i3', jpg());
    assert.equal((await api.del('/api/items/i3')).status, 204);
    assert.deepEqual(api.stored(), []);
    assertError(await sendPhoto(api, 'i3', png()), 'NOT_FOUND');
    assert.deepEqual(api.stored(), []);
  });
});

test('R12 a file of 262,145 bytes or more: 413 TOO_LARGE, no file stored, the photo stays', async () => {
  await withApi(async (api) => {
    const refuse = (bytes) => async () => assertError(await sendPhoto(api, 'i1', bytes), 'TOO_LARGE');
    await assertNothingStored(api, [
      refuse(bytesOf(PNG_SIGNATURE, MAX_BYTES + 1)),
      refuse(bytesOf(JPEG_SIGNATURE, MAX_BYTES + 1)),
      refuse(bytesOf(PNG_SIGNATURE, 2 * 1024 * 1024)),
      refuse(Buffer.alloc(MAX_BYTES + 1, 'a')),
    ]);
  });
});

test('R12 a web page named photo.png and declared image/png: 400 on photo, no file stored', async () => {
  await withApi(async (api) => {
    await assertNothingStored(api, [async () => {
      const res = await sendPhoto(api, 'i1', html(), { filename: 'photo.png', type: 'image/png' });
      assertError(res, 'VALIDATION', ['photo']);
    }]);
  });
});

test('R12 bytes that start like neither a PNG nor a JPEG: 400 on photo, no file stored', async () => {
  await withApi(async (api) => {
    const files = [
      Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'),
      Buffer.from('%PDF-1.7\n'),
      Buffer.from('just some text'),
      Buffer.alloc(0),
      Buffer.from(PNG_SIGNATURE.slice(0, 7)),
      bytesOf([...PNG_SIGNATURE.slice(0, 4), 0, 0, 0, 0]),
      bytesOf([0xff, 0xd8, 0x00]),
      Buffer.from(JPEG_SIGNATURE.slice(0, 2)),
      Buffer.concat([Buffer.from([0]), png()]),
    ];
    await assertNothingStored(api, files.map((bytes) => async () => {
      const res = await sendPhoto(api, 'i1', bytes, { filename: 'real.jpg', type: 'image/jpeg' });
      assertError(res, 'VALIDATION', ['photo']);
    }));
  });
});

test('R12 no file at all: 400 on photo, the photo stays', async () => {
  await withApi(async (api) => {
    await assertNothingStored(api, [
      async () => assertPhotoRefused(await api.upload(PATH, null)),
      async () => assertPhotoRefused(await api.send('POST', PATH)),
    ]);
  });
});

test('R12 two files, or a file in another field: 400 on photo, neither is stored', async () => {
  await withApi(async (api) => {
    const good = (field) => ({ field, bytes: jpg(), filename: 'a.jpg', type: 'image/jpeg' });
    const refuse = (files) => async () => assertPhotoRefused(await api.upload(PATH, files));
    await assertNothingStored(api, [
      refuse([good('photo'), good('photo')]),
      refuse(good('image')),
      refuse([good('photo'), good('image')]),
      refuse([good('image'), good('photo')]),
    ]);
  });
});

test('R12 a refused upload to an item without a photo leaves photo null and UPLOAD_DIR empty', async () => {
  await withApi(async (api) => {
    await addPhoto(api, 'i3', jpg());
    assert.equal((await api.del('/api/items/i3')).status, 204);
    assertError(await sendPhoto(api, 'i2', html()), 'VALIDATION', ['photo']);
    assertError(await sendPhoto(api, 'i2', bytesOf(PNG_SIGNATURE, MAX_BYTES + 1)), 'TOO_LARGE');
    assert.deepEqual(api.stored(), []);
    assert.equal((await getItem(api, 'i2')).photo, null);
  });
});
