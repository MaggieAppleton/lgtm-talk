// Inspector collapsible section state defaults and persistence.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SECTION_STORAGE_KEY,
  SECTION_DEFAULTS,
  TWEAK_DEFAULTS,
  loadSectionState,
  saveSectionState,
} from '../js/inspector.js';
import {
  LAYOUTS,
  LAYOUT_LABELS,
  TEXTLESS_LAYOUTS,
  textHidden,
  layoutClasses,
} from '../js/slides.js';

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

test('media-overlay layout preserves visible text and defaults to cover + top alignment', () => {
  assert.equal(LAYOUTS.indexOf('media-overlay'), LAYOUTS.indexOf('media-bleed') + 1);
  assert.equal(LAYOUT_LABELS['media-overlay'], 'Overlay');
  assert.equal(TEXTLESS_LAYOUTS.includes('media-bleed'), true);
  assert.equal(TEXTLESS_LAYOUTS.includes('media-overlay'), false);

  const overlaySlide = { kind: 'visual', title: 'Scout', layout: 'media-overlay', mediaSrc: 'assets/a.png' };
  const bleedSlide = { kind: 'visual', title: 'Bleed', layout: 'media-bleed', mediaSrc: 'assets/a.png' };
  const stackSlide = { kind: 'visual', title: 'Stack', layout: 'stack', mediaSrc: 'assets/a.png' };

  assert.equal(textHidden(overlaySlide), false);
  assert.equal(textHidden({ ...overlaySlide, hideText: true }), true);
  assert.deepEqual(layoutClasses(overlaySlide), ['layout-media-overlay', 'has-media']);
  assert.equal(TWEAK_DEFAULTS.mediaFit(overlaySlide), 'cover');
  assert.equal(TWEAK_DEFAULTS.mediaFit(bleedSlide), 'cover');
  assert.equal(TWEAK_DEFAULTS.mediaFit(stackSlide), 'contain');
  assert.equal(TWEAK_DEFAULTS.valign(overlaySlide), 'top');
});
