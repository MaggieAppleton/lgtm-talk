import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

const source = await readFile(new URL('../js/store.js', import.meta.url), 'utf8');
let imported = 0;
const stores = [];
const fixture = () => ({ version: 2, title: 'Talk', slides: [{ id: 'one', kind: 'text', title: 'One', notes: '' }] });
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

async function tab(session = new MemoryStorage()) {
  globalThis.sessionStorage = session;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#${++imported}`);
  const store = new mod.Store();
  stores.push(store);
  await store.load();
  return { ...mod, store, session };
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.fetch = async () => response({ deck: fixture(), revision: 'r0' });
});
afterEach(() => {
  for (const store of stores.splice(0)) clearTimeout(store.timer);
});

test('coalesced typing is one undo step; redo preserves the completed edit', async () => {
  const { store } = await tab();
  store.change((deck) => { deck.slides[0].title = 'O'; }, { key: 'title' });
  store.change((deck) => { deck.slides[0].title = 'Other'; }, { key: 'title' });
  assert.equal(store.undoStack.length, 1);
  store.undo();
  assert.equal(store.slides[0].title, 'One');
  store.redo();
  assert.equal(store.slides[0].title, 'Other');
});

test('edits made during a delayed save are serialized with the returned revision', async () => {
  const { store, readRecovery } = await tab();
  const first = deferred();
  const second = deferred();
  const payloads = [];
  globalThis.fetch = async (_, options) => {
    payloads.push(JSON.parse(options.body));
    return payloads.length === 1 ? first.promise : second.promise;
  };
  store.change((deck) => { deck.title = 'First edit'; });
  const saving = store.save();
  store.change((deck) => { deck.title = 'Later edit'; });
  first.resolve(response({ revision: 'r1' }));
  // Let save() process the first response and start its serialized follow-up.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(payloads.length, 2);
  assert.equal(payloads[1].revision, 'r1');
  assert.equal(payloads[1].deck.title, 'Later edit');
  assert.equal(readRecovery().revision, 'r1');
  second.resolve(response({ revision: 'r2' }));
  await saving;
  await store.flush();
  assert.equal(store.status, 'saved');
  assert.equal(store.dirty, false);
  assert.equal(readRecovery(), null);
});

test('a revision conflict retains recovery and never retries until an explicit overwrite', async () => {
  const { store, readRecovery } = await tab();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return response({ error: 'Changed on disk', revision: 'newer' }, 409);
  };
  store.change((deck) => { deck.title = 'Local'; });
  await store.save();
  assert.equal(store.status, 'conflict');
  assert.equal(readRecovery().deck.title, 'Local');
  store.change((deck) => { deck.title = 'Still local'; });
  await store.save();
  assert.equal(calls, 1);
  await assert.rejects(store.flush(), /Changed on disk/);
  globalThis.fetch = async (_, options) => {
    calls++;
    assert.equal(JSON.parse(options.body).revision, 'newer');
    return response({ revision: 'r2' });
  };
  await store.overwrite();
  assert.equal(calls, 2);
  assert.equal(store.dirty, false);
});

test('saving one tab clears only its own backup', async () => {
  const a = await tab();
  const b = await tab();
  a.store.change((deck) => { deck.title = 'Unsaved A'; });
  b.store.change((deck) => { deck.title = 'Saved B'; });
  assert.equal([...localStorage.data.keys()].filter((key) => key.startsWith('lgtm-deck-recovery:')).length, 2);
  globalThis.fetch = async () => response({ revision: 'r1' });
  await b.store.save();
  assert.equal(a.readRecovery().deck.title, 'Unsaved A');
  assert.equal([...localStorage.data.keys()].filter((key) => key.startsWith('lgtm-deck-recovery:')).length, 1);
});

test('orphan recovery can be restored without clearing the new owned backup', async () => {
  const a = await tab();
  a.store.change((deck) => { deck.title = 'Recovered work'; });
  const b = await tab();
  const record = b.readRecovery();
  b.store.restoreRecovery(record);
  assert.equal(b.store.deck.title, 'Recovered work');
  assert.equal(b.readRecovery().deck.title, 'Recovered work');
  assert.notEqual(b.readRecovery().recoveryKey, record.recoveryKey);
  assert.equal(localStorage.getItem(record.recoveryKey), null);
});

test('live tabs are not offered as orphan recovery and stale banners cannot clear newer edits', async () => {
  const a = await tab();
  a.store.change((deck) => { deck.title = 'A'; });
  const record = a.readRecovery();
  const owner = record.recoveryKey.slice('lgtm-deck-recovery:'.length);
  localStorage.setItem(`lgtm-deck-active:${owner}`, JSON.stringify({ at: Date.now() }));
  const b = await tab();
  assert.equal(b.readRecovery(), null);
  localStorage.removeItem(`lgtm-deck-active:${owner}`);
  assert.equal(b.readRecovery().deck.title, 'A');
  localStorage.setItem(record.recoveryKey, JSON.stringify({ ...record, at: record.at + 1 }));
  b.clearRecovery(record);
  assert.notEqual(localStorage.getItem(record.recoveryKey), null);
  localStorage.setItem(record.recoveryKey, JSON.stringify({ ...record, token: 'newer-token' }));
  b.clearRecovery(record);
  assert.notEqual(localStorage.getItem(record.recoveryKey), null);
});

test('a copied sessionStorage id gets a new owner if the original tab is live', async () => {
  const session = new MemoryStorage();
  const a = await tab(session);
  const owner = session.getItem('lgtm-deck-tab');
  localStorage.setItem(`lgtm-deck-active:${owner}`, JSON.stringify({ at: Date.now() }));
  const copy = new MemoryStorage();
  copy.setItem('lgtm-deck-tab', owner);
  const b = await tab(copy);
  a.store.change((deck) => { deck.title = 'A'; });
  b.store.change((deck) => { deck.title = 'B'; });
  assert.notEqual(session.getItem('lgtm-deck-tab'), copy.getItem('lgtm-deck-tab'));
  assert.notEqual(a.readRecovery().recoveryKey, b.readRecovery().recoveryKey);
});

test('save({ keepalive: true }) enables fetch keepalive for payloads under 60 KB and omits it when oversized', async () => {
  const { store } = await tab();
  const seen = [];
  globalThis.fetch = async (_, options) => {
    seen.push(options);
    return response({ revision: `r${seen.length}` });
  };
  store.change((deck) => { deck.title = 'Quick colour tweak'; });
  await store.save({ keepalive: true });
  assert.equal(seen[0].keepalive, true);

  store.change((deck) => { deck.slides[0].notes = 'x'.repeat(65000); });
  await store.save({ keepalive: true });
  assert.equal(seen[1].keepalive, undefined);
});

test('flush rejects rather than silently returning when edits never settle', async () => {
  const { store } = await tab();
  store.change((deck) => { deck.title = 'Pending'; });
  let attempts = 0;
  store.save = async () => { attempts++; };
  await assert.rejects(store.flush(), /still being saved/);
  assert.equal(attempts, 5);
  assert.equal(store.dirty, true);
});
