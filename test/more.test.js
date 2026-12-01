// Added after the tag "tests": what trying the server by hand showed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.js';
import {
  MAX_BYTES, PNG_SIGNATURE, addPhoto, assertError, assertServed, bytesOf, sendPhoto, withApi,
} from './support.js';

test('R11 a real PNG sent with an empty file name: the name is ignored, 200', async () => {
  await withApi(async (api) => {
    const png = fixture('key-tag.png');
    const { photo } = await addPhoto(api, 'i1', png, { filename: '' });
    await assertServed(api, photo, png, 'image/png');
  });
});

test('R12 a file of 262,145 bytes sent with an empty file name: 413 TOO_LARGE, nothing stored', async () => {
  await withApi(async (api) => {
    await addPhoto(api, 'i1', fixture('key-tag.png'));
    const files = api.stored();
    const res = await sendPhoto(api, 'i1', bytesOf(PNG_SIGNATURE, MAX_BYTES + 1), { filename: '' });
    assertError(res, 'TOO_LARGE');
    assert.deepEqual(api.stored(), files);
  });
});
