// Inspector collapsible section state defaults and persistence.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SECTION_STORAGE_KEY,
  SECTION_DEFAULTS,
  loadSectionState,
  saveSectionState,
} from '../js/inspector.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
  };
}

test('loadSectionState returns fresh defaults when storage is empty or unavailable', () => {
  const fromNull = loadSectionState(null);
  assert.deepEqual(fromNull, SECTION_DEFAULTS);
  assert.notEqual(fromNull, SECTION_DEFAULTS);

  const fromEmpty = loadSectionState(memoryStorage());
  assert.deepEqual(fromEmpty, SECTION_DEFAULTS);
  assert.equal(fromEmpty.content, true);
  assert.equal(fromEmpty.layout, true);
  assert.equal(fromEmpty.tweaks, true);
  assert.equal(fromEmpty.media, true);
  assert.equal(fromEmpty.markup, false);
});

test('saveSectionState and loadSectionState round-trip global collapse state across reloads', () => {
  const storage = memoryStorage();
  const next = { ...SECTION_DEFAULTS, layout: false, tweaks: false, theme: true, markup: true };
  assert.equal(saveSectionState(next, storage), true);

  const raw = storage.getItem(SECTION_STORAGE_KEY);
  assert.ok(raw);
  assert.deepEqual(loadSectionState(storage), next);
});

test('loadSectionState ignores malformed JSON, unknown keys, and non-boolean values', () => {
  assert.deepEqual(loadSectionState(memoryStorage({ [SECTION_STORAGE_KEY]: '{not json' })), SECTION_DEFAULTS);
  assert.deepEqual(loadSectionState(memoryStorage({ [SECTION_STORAGE_KEY]: '[]' })), SECTION_DEFAULTS);
  assert.deepEqual(loadSectionState(memoryStorage({ [SECTION_STORAGE_KEY]: 'null' })), SECTION_DEFAULTS);

  const mixed = loadSectionState(memoryStorage({
    [SECTION_STORAGE_KEY]: JSON.stringify({
      tweaks: false,
      layout: 'no',
      unknown: true,
    }),
  }));
  assert.deepEqual(mixed, { ...SECTION_DEFAULTS, tweaks: false });
  assert.equal('unknown' in mixed, false);
});

test('loadSectionState and saveSectionState survive storage exceptions without throwing', () => {
  const throwing = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
  };
  assert.deepEqual(loadSectionState(throwing), SECTION_DEFAULTS);
  assert.equal(saveSectionState(SECTION_DEFAULTS, throwing), false);
});
