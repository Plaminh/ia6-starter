// R1: starting the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, startApi } from './helpers.js';
import { SEED_ITEMS } from '../src/data.js';
import { addItem, addPhoto, assertJson, filesWith, itemUrl, listItems, withApi } from './support.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SEEDS_NEWEST_FIRST = [...SEED_ITEMS].reverse();

async function assertRefusesToStart(env) {
  let api;
  try {
    api = await startApi({ env });
  } catch (err) {
    assert.equal(typeof err.exitCode, 'number', `the server did not exit by itself: ${err.message}`);
    assert.notEqual(err.exitCode, 0, 'the exit code must not be 0');
    assert.ok(err.stderr.trim().length > 0, 'nothing was printed on stderr');
    return;
  }
  await api.stop();
  assert.fail(`the server started and answered with DESK_KEY=${JSON.stringify(env.DESK_KEY)}`);
}

// The start that must succeed: with a key, the server runs and takes a change.
async function assertStartsWithKey() {
  await withApi(async (api) => {
    await addItem(api);
  });
}

test('R1 without DESK_KEY the server does not start: stderr message, exit code not 0', async () => {
  await assertStartsWithKey();
  await assertRefusesToStart({ DESK_KEY: undefined });
});

test('R1 with an empty DESK_KEY the server does not start: stderr message, exit code not 0', async () => {
  await assertStartsWithKey();
  await assertRefusesToStart({ DESK_KEY: '' });
});

test('R1 every start begins with the three seed items, without photos: nothing survives a restart', async () => {
  await withApi(async (api) => {
    assert.deepEqual(await listItems(api), SEEDS_NEWEST_FIRST);
    await addItem(api);
    await addPhoto(api, 'i1', fixture('key-tag.png'));
    assert.equal((await api.del(itemUrl('i2'))).status, 204);
    assertJson(await api.patch(itemUrl('i3'), { title: 'Changed before the restart' }), 200);
  });
  await withApi(async (api) => {
    assert.deepEqual(await listItems(api), SEEDS_NEWEST_FIRST);
  });
});

test('R1 an UPLOAD_DIR that does not exist is created, and the photo is stored in it', async () => {
  const parent = mkdtempSync(path.join(tmpdir(), 'ia6-r1-'));
  const dir = path.join(parent, 'not', 'there-yet');
  try {
    await withApi(async (api) => {
      const png = fixture('key-tag.png');
      await addPhoto(api, 'i1', png);
      assert.ok(existsSync(dir), `${dir} was not created`);
      assert.equal(filesWith(dir, readdirSync(dir), png).length, 1);
    }, { env: { UPLOAD_DIR: dir } });
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test('R1 without UPLOAD_DIR photos are stored in the folder "uploads"', async () => {
  const dir = path.join(ROOT, 'uploads');
  // Bytes no other photo has, so a file already in uploads/ cannot pass for this one.
  const png = Buffer.concat([fixture('key-tag.png'), Buffer.from(`r1-${process.pid}-${Date.now()}`)]);
  await withApi(async (api) => {
    const item = await addItem(api);
    await addPhoto(api, item.id, png);
    try {
      assert.ok(existsSync(dir), 'there is no folder "uploads"');
      assert.equal(filesWith(dir, readdirSync(dir), png).length, 1);
    } finally {
      await api.del(itemUrl(item.id));
    }
  }, { env: { UPLOAD_DIR: undefined } });
});
