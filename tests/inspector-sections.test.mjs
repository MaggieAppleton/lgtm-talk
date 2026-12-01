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
  visibleTweaks,
} from '../js/inspector.js';
import {
  LAYOUTS,
  LAYOUT_LABELS,
  TEXTLESS_LAYOUTS,
  isSlottedScene,
  slottedDefaultSize,
  splitCardItem,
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

test('cards layout is registered with 9 total layouts and splits card bullets cleanly', () => {
  assert.equal(LAYOUTS.length, 9);
  assert.equal(LAYOUTS.at(-1), 'cards');
  assert.equal(LAYOUT_LABELS.cards, 'Cards');
  assert.equal(TEXTLESS_LAYOUTS.includes('cards'), false);

  const cardsSlide = { kind: 'text', title: 'The tools', layout: 'cards', body: '- A — b\n- C — d' };
  assert.equal(textHidden(cardsSlide), false);
  assert.deepEqual(layoutClasses(cardsSlide), ['layout-cards']);
  assert.equal(TWEAK_DEFAULTS.valign(cardsSlide), 'top');
  assert.equal(TWEAK_DEFAULTS.bodySize(cardsSlide), 19);

  assert.deepEqual(splitCardItem('Futures cone — map possible futures'), ['Futures cone', 'map possible futures']);
  assert.deepEqual(splitCardItem('**Futures cone** — map possible futures'), ['Futures cone', 'map possible futures']);
  assert.deepEqual(splitCardItem('**Weak signals** spot emerging themes'), ['Weak signals', 'spot emerging themes']);
  assert.deepEqual(splitCardItem('Weak signals – spot themes'), ['Weak signals', 'spot themes']);
  assert.deepEqual(splitCardItem('Play: invert — split assumptions'), ['Play', 'invert — split assumptions']);
  assert.deepEqual(splitCardItem('Standalone title'), ['Standalone title', null]);
  assert.deepEqual(splitCardItem('Trailing colon: '), ['Trailing colon:', null]);
});

test('visibleTweaks enables divider subSize and slotted inline scene text controls', () => {
  const dividerWithSub = { kind: 'divider', title: 'Part 2', sub: 'Practical tools' };
  const dividerNoSub = { kind: 'divider', title: 'Part 2' };
  assert.equal(visibleTweaks(dividerWithSub).subSize, true);
  assert.equal(visibleTweaks(dividerWithSub).titleSize, true);
  assert.equal(visibleTweaks(dividerNoSub).subSize, false);
  assert.equal(TWEAK_DEFAULTS.subSize(dividerWithSub), 24);

  const slotted = {
    kind: 'visual',
    layout: 'media-bleed',
    title: 'The futures cone',
    sub: 'Map possible futures',
    body: 'First item',
    html: '<div class="ft-slide" data-default-title-size="72" data-default-sub-size="28" data-default-body-size="20"><h1 data-slot="title"></h1></div>',
  };
  assert.equal(isSlottedScene(slotted.html), true);
  assert.equal(slottedDefaultSize(slotted, 'title'), 72);
  assert.equal(slottedDefaultSize(slotted, 'sub'), 28);
  assert.equal(slottedDefaultSize(slotted, 'body'), 20);
  assert.equal(TWEAK_DEFAULTS.titleSize(slotted), 72);
  assert.equal(TWEAK_DEFAULTS.subSize(slotted), 28);
  assert.equal(TWEAK_DEFAULTS.bodySize(slotted), 20);

  const shownSlotted = visibleTweaks(slotted);
  assert.equal(shownSlotted.titleSize, true);
  assert.equal(shownSlotted.subSize, true);
  assert.equal(shownSlotted.bodySize, true);
  assert.equal(shownSlotted.titleFont, true);
  assert.equal(shownSlotted.bodyFont, true);
  assert.equal(shownSlotted.labelColor, true);

  const plainBleed = { kind: 'visual', layout: 'media-bleed', title: 'Picard', mediaSrc: 'assets/a.webp' };
  const shownBleed = visibleTweaks(plainBleed);
  assert.equal(shownBleed.titleSize, false);
  assert.equal(shownBleed.subSize, false);
  assert.equal(shownBleed.bodySize, false);
});
