// Boxes on slotted inline scenes: Inspector/canvas edits round-trip through slide.boxes into the hydrated markup,
// and Reset tweaks clears them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrateSlottedScene } from '../js/slides.js';
import { patchBox, patchStyle, resetTweaks, hasTweaks } from '../js/tweaks.js';

const html = '<div class="ft-slide" data-default-title-size="56"><h2 data-slot="title" style="font-size: var(--title-size, 56px); max-width: 18em">T</h2><p data-slot="sub">S</p></div>';

test('title box edits reach the slotted title and reset clears them', () => {
  const slide = { id: 'gnp', layout: 'media-bleed', title: 'Wilder bets', sub: 'Some ship', html, boxes: { media: { x: 4 } } };
  patchStyle(slide, { titleSize: 72 });
  patchBox(slide, 'title', { x: 40.04, y: -24, w: 480 });
  assert.deepEqual(slide.boxes.title, { x: 40, y: -24, w: 480 });
  const out = hydrateSlottedScene(html, slide);
  assert.match(out, /<h2 data-slot="title" style="font-size: var\(--title-size, 56px\); max-width: 18em; --box-x: 40px; --box-y: -24px; --box-w: 480px" class="has-box box-w">Wilder bets<\/h2>/);
  assert.match(out, /<p data-slot="sub">Some ship<\/p>/);
  // A round trip through JSON (as the deck is saved) renders the same.
  assert.equal(hydrateSlottedScene(html, JSON.parse(JSON.stringify(slide))), out);
  resetTweaks(slide);
  assert.equal(hasTweaks(slide), false);
  assert.doesNotMatch(hydrateSlottedScene(html, slide), /has-box|--box-/);
});

test('only the first slot of each kind takes the box; item slots never do', () => {
  const two = '<div class="ft-slide"><h2 data-slot="title">a</h2><h3 data-slot="title">b</h3><p data-slot="title-item">c</p></div>';
  const out = hydrateSlottedScene(two, { title: 'One', boxes: { title: { x: 8 } } });
  assert.equal((out.match(/has-box/g) || []).length, 1);
  assert.match(out, /<h2 data-slot="title" class="has-box" style="--box-x: 8px">/);
});
