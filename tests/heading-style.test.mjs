import test from 'node:test';
import assert from 'node:assert/strict';
import { fitHeadingWeight, headingStyleOf, headingStyleVars, patchHeadingStyle, setHeadingFace, styleAttrs } from '../js/slides.js';

test('weights fit each face', () => {
  assert.equal(fitHeadingWeight('lyon', 500), 400); // tie goes lighter
  assert.equal(fitHeadingWeight('lyon', 650), 600);
  assert.equal(fitHeadingWeight('lyon', 800), 700);
  assert.equal(fitHeadingWeight('family', 600), 500);
  assert.equal(fitHeadingWeight('family', 850), 800);
  assert.equal(fitHeadingWeight('family', 100), 300);
  assert.equal(fitHeadingWeight('allo', 200), 300);
  assert.equal(fitHeadingWeight('allo', 654), 650);
});

test('patching drops face defaults, clamps and rounds', () => {
  const deck = { headingFont: 'lyon' };
  patchHeadingStyle(deck, { weight: 700, size: 72.04, tracking: -0.0301, leading: 1.05 });
  assert.deepEqual(deck.headingStyle, { weight: 700, size: 72, tracking: -0.03 });
  patchHeadingStyle(deck, { size: 200, tracking: null });
  assert.deepEqual(deck.headingStyle, { weight: 700, size: 110 });
  patchHeadingStyle(deck, { weight: 400, size: 60 });
  assert.equal('headingStyle' in deck, false);
  patchHeadingStyle(deck, { weight: 'bold', colour: 'red' });
  assert.equal('headingStyle' in deck, false);
});

test('switching faces keeps style the new face can show', () => {
  const deck = { headingStyle: { weight: 500, size: 72 } };
  setHeadingFace(deck, 'family');
  assert.deepEqual(deck, { headingFont: 'family', headingStyle: { weight: 500, size: 72 } });
  setHeadingFace(deck, 'lyon');
  assert.deepEqual(deck, { headingFont: 'lyon', headingStyle: { size: 72 } }); // 500 → 400, Lyon's default
  patchHeadingStyle(deck, { weight: 900, tracking: -0.012 });
  setHeadingFace(deck, 'allo');
  assert.deepEqual(deck, { headingStyle: { weight: 900, size: 72 } }); // -0.012 is Allo's own tracking
});

test('only valid values become custom properties', () => {
  const bad = { headingStyle: { weight: 650.5, size: '72px', tracking: Infinity, leading: true, extra: 1 } };
  assert.deepEqual(headingStyleOf(bad), {});
  assert.deepEqual(headingStyleVars(bad), []);
  assert.deepEqual(headingStyleVars({ headingStyle: { leading: 1.1, weight: 700, tracking: -0.0125, size: 48.25 } }), [
    ['--heading-weight', '700'], ['--heading-content-size', '48.3px'], ['--heading-tracking', '-0.012em'],
    ['--heading-content-leading', '1.1'], ['--heading-title-leading', '1.1'],
  ]);
});

test('per-slide styleAttrs emits valid title and body font overrides', () => {
  assert.deepEqual(styleAttrs({ kind: 'visual', style: { titleFont: 'allo', bodyFont: 'family' } }), [
    ['data-title-font', 'allo'],
    ['data-body-font', 'family'],
  ]);
  // Dividers take titleFont only, never bodyFont.
  assert.deepEqual(styleAttrs({ kind: 'divider', style: { titleFont: 'lyon', bodyFont: 'family' } }), [
    ['data-title-font', 'lyon'],
  ]);
  // Invalid values or absent style emit nothing.
  assert.deepEqual(styleAttrs({ kind: 'text', style: { titleFont: 'comic', bodyFont: '' } }), []);
  assert.deepEqual(styleAttrs({ kind: 'text' }), []);
});
