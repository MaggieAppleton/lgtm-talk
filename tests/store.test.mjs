import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

const storeUrl = new URL('../js/store.js', import.meta.url);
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
  const mod = await import(`${storeUrl.href}?tab=${++imported}`);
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
  for (const store of stores.splice(0)) {
    clearTimeout(store.timer);
    store.stopPolling();
  }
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

test('checkRemote silently updates clean deck when disk revision changes', async () => {
  const { store, readRecovery } = await tab();
  const remoteDeck = fixture();
  remoteDeck.slides[0].sub = 'Updated by agent';
  const events = [];
  store.addEventListener('sync', (e) => events.push(e.detail));
  store.addEventListener('replace', (e) => events.push({ replace: e.detail.source }));

  globalThis.fetch = async (url) => {
    if (url === '/api/deck/revision') return response({ revision: 'r1' });
    if (url === '/api/deck') return response({ deck: remoteDeck, revision: 'r1' });
    throw new Error(`Unexpected fetch ${url}`);
  };

  const synced = await store.checkRemote();
  assert.equal(synced, true);
  assert.equal(store.revision, 'r1');
  assert.equal(store.slides[0].sub, 'Updated by agent');
  assert.equal(store.status, 'saved');
  assert.equal(store.dirty, false);
  assert.equal(readRecovery(), null);
  assert.deepEqual(events, [{ replace: 'remote' }, { kind: 'updated' }]);
});

test('checkRemote updates revision silently with no sync toast when disk bytes differ but JSON is equal', async () => {
  const { store } = await tab();
  const events = [];
  store.addEventListener('sync', (e) => events.push(e.detail));

  globalThis.fetch = async (url) => {
    if (url === '/api/deck/revision') return response({ revision: 'r1-reformatted' });
    if (url === '/api/deck') return response({ deck: fixture(), revision: 'r1-reformatted' });
    throw new Error(`Unexpected fetch ${url}`);
  };

  await store.checkRemote();
  assert.equal(store.revision, 'r1-reformatted');
  assert.deepEqual(events, []);
});

test('PUT 409 with disjoint remote deck auto-merges and retries save without flashing conflict', async () => {
  const twoSlides = () => ({
    version: 2,
    title: 'Talk',
    slides: [
      { id: 'one', kind: 'text', title: 'One', notes: '' },
      { id: 'two', kind: 'visual', title: 'Two', notes: '' },
    ],
  });
  globalThis.fetch = async () => response({ deck: twoSlides(), revision: 'r0' });
  const { store, readRecovery } = await tab();

  const statuses = [];
  const syncs = [];
  store.addEventListener('status', () => statuses.push(store.status));
  store.addEventListener('sync', (e) => syncs.push(e.detail));

  // Local edits slide 2 notes
  store.change((d) => { d.slides[1].notes = 'Maggie notes'; });

  // Meanwhile an agent updated slide 1 subtitle and inserted slide 3 on disk
  const remoteDeck = twoSlides();
  remoteDeck.slides[0].sub = 'Agent subtitle';
  remoteDeck.slides.push({ id: 'three', kind: 'visual', title: 'Stage 2', notes: '' });

  const puts = [];
  globalThis.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    puts.push(body);
    if (puts.length === 1) {
      return response({ error: 'Changed on disk', revision: 'r-agent', deck: remoteDeck }, 409);
    }
    return response({ deck: body.deck, revision: 'r-merged' }, 200);
  };

  await store.save();
  assert.equal(puts.length, 2);
  assert.equal(puts[1].revision, 'r-agent');
  assert.equal(puts[1].deck.slides.length, 3);
  assert.equal(puts[1].deck.slides[0].sub, 'Agent subtitle');
  assert.equal(puts[1].deck.slides[1].notes, 'Maggie notes');
  assert.equal(puts[1].deck.slides[2].id, 'three');
  assert.equal(store.status, 'saved');
  assert.equal(store.revision, 'r-merged');
  assert.equal(store.dirty, false);
  assert.equal(readRecovery(), null);
  assert.equal(statuses.includes('conflict'), false);
  assert.deepEqual(syncs, [{ kind: 'merged', saved: false }]);
});

test('PUT 409 with same-field collision still enters conflict with conflict details', async () => {
  const { store } = await tab();
  store.change((d) => { d.slides[0].title = 'Maggie title'; });

  const remoteDeck = fixture();
  remoteDeck.slides[0].title = 'Agent title';

  globalThis.fetch = async () => response({ error: 'Changed on disk', revision: 'r-agent', deck: remoteDeck }, 409);

  await store.save();
  assert.equal(store.status, 'conflict');
  assert.equal(store.conflictRevision, 'r-agent');
  assert.equal(store.conflicts.length, 1);
  assert.equal(store.conflicts[0].path, 'slides[one].title');
});

test('checkRemote while dirty merges disjoint changes and immediately saves', async () => {
  const { store } = await tab();
  store.change((d) => { d.slides[0].notes = 'Local note'; });
  clearTimeout(store.timer);

  const remoteDeck = fixture();
  remoteDeck.slides[0].sub = 'Remote sub';

  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (url === '/api/deck/revision') return response({ revision: 'r-remote' });
    if (url === '/api/deck' && (options.method || 'GET') === 'GET') {
      return response({ deck: remoteDeck, revision: 'r-remote' });
    }
    if (url === '/api/deck' && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      assert.equal(body.revision, 'r-remote');
      assert.equal(body.deck.slides[0].notes, 'Local note');
      assert.equal(body.deck.slides[0].sub, 'Remote sub');
      return response({ deck: body.deck, revision: 'r-saved' });
    }
    throw new Error(`Unexpected ${url}`);
  };

  await store.checkRemote();
  assert.equal(store.status, 'saved');
  assert.equal(store.revision, 'r-saved');
  assert.equal(store.slides[0].notes, 'Local note');
  assert.equal(store.slides[0].sub, 'Remote sub');
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 1);
});

test('brief server restart (single status 0 error) retries silently before flashing error', async () => {
  const { store } = await tab();
  store.silentRetryMs = 20;
  const statuses = [];
  store.addEventListener('status', () => statuses.push(store.status));

  store.change((d) => { d.title = 'During restart'; });

  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    if (attempts === 1) throw new TypeError('Failed to fetch');
    return response({ revision: 'r1' });
  };

  await store.save();
  // First network error kept status out of 'error' and scheduled a silent retry.
  assert.equal(statuses.includes('error'), false);
  assert.equal(store.status, 'saving');

  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(attempts, 2);
  assert.equal(store.status, 'saved');
  assert.equal(statuses.includes('error'), false);
});

test('persistent network outage transitions to error after silent retry fails', async () => {
  const { store } = await tab();
  store.silentRetryMs = 15;
  store.change((d) => { d.title = 'Offline edit'; });

  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

  await store.save();
  assert.equal(store.status, 'saving');
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(store.status, 'error');
});

test('reconcileRecovery silently clears recovery when all local edits are already on disk', async () => {
  const base = fixture();
  const local = structuredClone(base);
  local.slides[0].notes = 'Already landed';

  const disk = structuredClone(local);
  disk.slides[0].sub = 'Agent added sub later';

  const { reconcileRecovery, readRecovery } = await tab();
  const key = 'lgtm-deck-recovery:old-tab';
  localStorage.setItem(key, JSON.stringify({
    deck: local,
    baseDeck: base,
    revision: 'r0',
    at: Date.now() - 5000,
    token: 'tok1',
  }));

  assert.equal(reconcileRecovery(disk, 'r-agent'), null);
  assert.equal(localStorage.getItem(key), null);
  assert.equal(readRecovery(), null);
});

test('PUT 409 while further local edits arrive preserves both in-flight edits and remote edits', async () => {
  const twoSlides = () => ({
    version: 2,
    title: 'Talk',
    slides: [
      { id: 'one', kind: 'text', title: 'One', notes: '' },
      { id: 'two', kind: 'visual', title: 'Two', notes: '' },
    ],
  });
  globalThis.fetch = async () => response({ deck: twoSlides(), revision: 'r0' });
  const { store } = await tab();

  const first = deferred();
  const puts = [];
  globalThis.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    puts.push(body);
    if (puts.length === 1) return first.promise;
    return response({ deck: body.deck, revision: 'r-final' }, 200);
  };

  store.change((d) => { d.slides[1].notes = 'First draft'; });
  const saving = store.save();
  // User keeps typing while the first PUT is in flight
  store.change((d) => { d.slides[1].notes = 'First draft + more typing'; });

  const remoteDeck = twoSlides();
  remoteDeck.slides[0].sub = 'Agent edit on slide 1';
  first.resolve(response({ error: 'Changed on disk', revision: 'r-agent', deck: remoteDeck }, 409));

  await saving;
  assert.equal(puts.length, 2);
  assert.equal(puts[1].deck.slides[0].sub, 'Agent edit on slide 1');
  assert.equal(puts[1].deck.slides[1].notes, 'First draft + more typing');
  assert.equal(store.status, 'saved');
  assert.equal(store.dirty, false);
});

test('reconcileRecovery produces a clean merged deck when unsaved edits coexist with disk changes', async () => {
  const base = fixture();
  const local = structuredClone(base);
  local.slides[0].notes = 'Unsaved local note';

  const disk = structuredClone(base);
  disk.slides[0].sub = 'Agent added sub';

  const { reconcileRecovery } = await tab();
  const key = 'lgtm-deck-recovery:old-tab';
  localStorage.setItem(key, JSON.stringify({
    deck: local,
    baseDeck: base,
    revision: 'r0',
    at: Date.now() - 5000,
    token: 'tok2',
  }));

  const found = reconcileRecovery(disk, 'r-agent');
  assert.ok(found);
  assert.equal(found.cleanMerge, true);
  assert.equal(found.mergedDeck.slides[0].notes, 'Unsaved local note');
  assert.equal(found.mergedDeck.slides[0].sub, 'Agent added sub');
});

test('undo after someone else edits keeps their edit, and a gesture does not coalesce across it', async () => {
  const { store } = await tab();
  store.change((d) => { d.slides[0].title = 'Mine'; }, { key: 'title' });
  clearTimeout(store.timer);
  await store.save();
  const remoteDeck = structuredClone(store.deck);
  remoteDeck.slides[0].tree = { v: 1, nodes: [{ id: 'title', type: 'text', slot: 'title', style: { rotate: 15 } }] };
  globalThis.fetch = async (url) => {
    if (url === '/api/deck/revision') return response({ revision: 'r-agent' });
    if (url === '/api/deck') return response({ deck: remoteDeck, revision: 'r-agent' });
    throw new Error(`Unexpected ${url}`);
  };
  await store.checkRemote();
  assert.equal(store.lastKey, null, 'the next keystroke starts a new undo step');
  store.undo();
  assert.equal(store.slides[0].title, 'One', 'my edit is undone');
  assert.deepEqual(store.slides[0].tree, remoteDeck.slides[0].tree, 'their edit stays');
  store.redo();
  assert.equal(store.slides[0].title, 'Mine');
  assert.deepEqual(store.slides[0].tree, remoteDeck.slides[0].tree);
});

test('undo steps that would revert the field someone else changed are dropped', async () => {
  const { store } = await tab();
  store.change((d) => { d.slides[0].title = 'Mine'; });
  clearTimeout(store.timer);
  await store.save();
  const remoteDeck = structuredClone(store.deck);
  remoteDeck.slides[0].title = 'Theirs';
  globalThis.fetch = async (url) => {
    if (url === '/api/deck/revision') return response({ revision: 'r-agent' });
    if (url === '/api/deck') return response({ deck: remoteDeck, revision: 'r-agent' });
    throw new Error(`Unexpected ${url}`);
  };
  await store.checkRemote();
  assert.equal(store.slides[0].title, 'Theirs');
  assert.equal(store.canUndo, false);
});
