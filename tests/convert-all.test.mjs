// Convert all slides (js/convert-all.js): the rect comparison and the summary line. The browser side (drawing both
// renders offscreen) is checked on a lane server across the real deck.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareMeasures, convertSummary } from '../js/convert-all.js';

const el = (tag, box, styles = ['16px'], cls = '') => ({ tag, cls, box, styles });

test('matching renders pass, within half a pixel', () => {
  const a = [el('div', [0, 0, 1280, 720]), el('h2', [88, 100, 600, 80])];
  const b = [el('div', [0, 0, 1280, 720]), el('h2', [88.4, 100, 600, 80.3])];
  assert.equal(compareMeasures(a, b), null);
});

test('a moved, missing or restyled element names the reason', () => {
  const a = [el('div', [0, 0, 1280, 720]), el('h2', [88, 100, 600, 80], ['16px'], 'title big')];
  assert.equal(compareMeasures(a, [a[0], el('h2', [90, 100, 600, 80], ['16px'], 'title big')]), 'h2.title moves 2px');
  assert.equal(compareMeasures(a, [a[0]]), '1 elements instead of 2');
  assert.equal(compareMeasures(a, [a[0], el('p', [88, 100, 600, 80])]), 'a p where the slide has a h2');
  assert.equal(compareMeasures(a, [a[0], el('h2', [88, 100, 600, 80], ['18px'], 'title')]), 'h2.title changes font-size');
});

test('the summary says what converted and what was skipped', () => {
  assert.equal(convertSummary({ converted: [], skipped: [] }), 'Every slide is already free-form.');
  assert.equal(convertSummary({ converted: ['a'], skipped: [] }), 'Converted 1 slide.');
  assert.equal(convertSummary({ converted: ['a', 'b'], skipped: [{ id: 'c', reason: 'h2 moves 2px' }] }),
    'Converted 2 slides. Skipped 1: c (h2 moves 2px).');
});
