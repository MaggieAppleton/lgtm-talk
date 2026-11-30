// Geometry and data rules for direct manipulation in focus mode (js/tweaks.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { snapMove, resizeText, scaleFromDrag, screenToSlide, patchBox, patchStyle, resetTweaks, hasTweaks } from '../js/tweaks.js';

test('screen deltas convert to slide px by the camera zoom', () => {
  assert.equal(screenToSlide(50, 0.5), 100);
  assert.equal(screenToSlide(-30, 1.5), -20);
});

test('a moved block snaps its centre to the slide centre within 8px', () => {
  // A 200px block at x 400: its centre is at 500; moving 135 puts it at 635, 5px short of 640.
  const r = snapMove({ x: 400, y: 100, w: 200, h: 50 }, 135, 0);
  assert.equal(r.dx, 140);
  assert.deepEqual(r.guides, [{ axis: 'x', at: 640 }]);
  // 9px away is too far.
  assert.deepEqual(snapMove({ x: 400, y: 100, w: 200, h: 50 }, 131, 0).guides, []);
});

test('edges snap to the content margins, the nearest guide wins, and both axes snap together', () => {
  const r = snapMove({ x: 300, y: 300, w: 400, h: 100 }, -206, 4);
  // Left edge 94 -> 88; centre 304 is nowhere near 640. Vertical centre 354 -> 360.
  assert.equal(r.dx, -212);
  assert.equal(r.dy, 10);
  assert.deepEqual(r.guides, [{ axis: 'x', at: 88 }, { axis: 'y', at: 360 }]);
  const right = snapMove({ x: 900, y: 0, w: 290, h: 40 }, 5, 0);
  assert.equal(right.dx, 2); // right edge 1195 -> 1192
});

test('Alt (off) bypasses snapping', () => {
  assert.deepEqual(snapMove({ x: 400, y: 100, w: 200, h: 50 }, 135, 0, { off: true }), { dx: 135, dy: 0, guides: [] });
});

test('resizing text keeps the opposite edge and snaps the dragged one', () => {
  const rect = { x: 88, y: 100, w: 600, h: 80 };
  assert.deepEqual(resizeText(rect, 'right', -100), { w: 500, left: 88, guide: null });
  const left = resizeText(rect, 'left', 200);
  assert.equal(left.w, 400);
  assert.equal(left.left, 288);
  // The right edge lands at 636, within 8px of the centre.
  const snapped = resizeText(rect, 'right', -52);
  assert.equal(snapped.w, 552);
  assert.deepEqual(snapped.guide, { axis: 'x', at: 640 });
  // Clamped to 120..1120.
  assert.equal(resizeText(rect, 'right', -900).w, 120);
  assert.equal(resizeText(rect, 'left', -900, { off: true }).w, 1120);
  assert.equal(resizeText(rect, 'left', -900, { off: true }).left, 688 - 1120);
});

test('corner drags scale about the centre, clamped to 0.25..2.5', () => {
  const c = { x: 640, y: 360 };
  assert.equal(scaleFromDrag(c, { x: 740, y: 360 }, { x: 840, y: 360 }, 1), 2);
  assert.equal(scaleFromDrag(c, { x: 740, y: 460 }, { x: 690, y: 410 }, 1.5), 0.75);
  assert.equal(scaleFromDrag(c, { x: 740, y: 360 }, { x: 2000, y: 360 }, 1), 2.5);
  assert.equal(scaleFromDrag(c, { x: 740, y: 360 }, { x: 641, y: 360 }, 1), 0.25);
  assert.equal(scaleFromDrag(c, c, { x: 900, y: 360 }, 1.2), 1.2);
});

test('box patches round, clamp, drop defaults and prune empties', () => {
  const s = { id: 'a' };
  patchBox(s, 'title', { x: 12.345, y: -800, w: 2000 });
  assert.deepEqual(s.boxes, { title: { x: 12.3, y: -720, w: 1280 } });
  patchBox(s, 'media', { scale: 1.2345 });
  assert.deepEqual(s.boxes.media, { scale: 1.23 });
  patchBox(s, 'media', { scale: 1 });
  assert.equal(s.boxes.media, undefined);
  patchBox(s, 'title', { x: 0, y: null, w: null });
  assert.equal(s.boxes, undefined);
  patchBox(s, 'notes', { x: 5 });
  assert.equal(s.boxes, undefined);
});

test('style patches validate choices, clamp numbers and prune; reset clears everything', () => {
  const s = { id: 'a' };
  patchStyle(s, { titleSize: 200, align: 'center', valign: 'middle', bodySize: 20.06 });
  assert.deepEqual(s.style, { titleSize: 160, align: 'center', bodySize: 20.1 });
  assert.ok(hasTweaks(s));
  patchStyle(s, { titleSize: null, align: '', bodySize: undefined });
  assert.equal(s.style, undefined);
  patchBox(s, 'body', { x: 4 });
  patchStyle(s, { mediaFit: 'cover', titleFont: 'allo', bodyFont: 'lyon', markShape: 'print' });
  assert.deepEqual(s.style, { mediaFit: 'cover', titleFont: 'allo', bodyFont: 'lyon', markShape: 'print' });
  patchStyle(s, { markShape: 'bogus' });
  assert.equal(s.style.markShape, 'print');
  resetTweaks(s);
  assert.deepEqual(s, { id: 'a' });
  assert.equal(hasTweaks(s), false);
});

test('per-slide titleFont and bodyFont validate, clear and prune cleanly', () => {
  const s = { id: 'chart-1' };
  patchStyle(s, { titleFont: 'allo', bodyFont: 'family' });
  assert.deepEqual(s.style, { titleFont: 'allo', bodyFont: 'family' });
  assert.equal(hasTweaks(s), true);
  // Invalid font values are ignored.
  patchStyle(s, { titleFont: 'helvetica', bodyFont: 'Lyon' });
  assert.deepEqual(s.style, { titleFont: 'allo', bodyFont: 'family' });
  // Empty string or null clears the override and prunes slide.style when empty.
  patchStyle(s, { titleFont: '' });
  assert.deepEqual(s.style, { bodyFont: 'family' });
  patchStyle(s, { bodyFont: null });
  assert.equal(s.style, undefined);
  assert.equal(hasTweaks(s), false);
});

test('mediaBg validates hex and palette slots, normalises lowercase, clears and resets cleanly', () => {
  const s = { id: '3', kind: 'visual', title: 'Split', layout: 'split-right', mediaSrc: 'assets/a.png', notes: '' };
  patchStyle(s, { mediaBg: '#FFFFFF', splitRatio: 50 });
  assert.deepEqual(s.style, { mediaBg: '#ffffff', splitRatio: 50 });
  assert.equal(hasTweaks(s), true);
  // Palette slot tokens are accepted and normalised to lowercase.
  for (const slot of ['paper', 'ink', 'a1', 'a2', 'a3', 'A2']) {
    patchStyle(s, { mediaBg: slot });
    assert.equal(s.style.mediaBg, slot.toLowerCase());
  }
  // Invalid hex or unknown slot values are ignored.
  patchStyle(s, { mediaBg: '#fff' });
  patchStyle(s, { mediaBg: 'white' });
  patchStyle(s, { mediaBg: 'a4' });
  assert.deepEqual(s.style, { mediaBg: 'a2', splitRatio: 50 });
  // Empty string or null clears mediaBg; resetTweaks clears everything.
  patchStyle(s, { mediaBg: '' });
  assert.deepEqual(s.style, { splitRatio: 50 });
  patchStyle(s, { mediaBg: '#2B201A' });
  assert.deepEqual(s.style, { splitRatio: 50, mediaBg: '#2b201a' });
  resetTweaks(s);
  assert.equal(s.style, undefined);
  assert.equal(hasTweaks(s), false);
});

test('boxes.mark and style.bodyAlign patch, validate, prune and reset cleanly', () => {
  const s = { id: 'm1', kind: 'text', title: 'Centered', body: '- A\n- B', layout: 'center' };
  patchBox(s, 'mark', { x: 18.44, y: -22, scale: 1.356 });
  assert.deepEqual(s.boxes, { mark: { x: 18.4, y: -22, scale: 1.36 } });
  assert.equal(hasTweaks(s), true);

  patchStyle(s, { bodyAlign: 'left' });
  assert.deepEqual(s.style, { bodyAlign: 'left' });
  patchStyle(s, { bodyAlign: 'justify' });
  assert.equal(s.style.bodyAlign, 'left');
  patchStyle(s, { bodyAlign: '' });
  assert.equal(s.style, undefined);

  patchBox(s, 'mark', { x: 0, y: 0, scale: 1 });
  assert.equal(s.boxes, undefined);
  assert.equal(hasTweaks(s), false);
});

test('smallMarkColor and labelColor validate palette slots, clear and reset cleanly', () => {
  const s = { id: '4', kind: 'text', title: 'Idea', sub: 'Sub', notes: '' };
  patchStyle(s, { smallMarkColor: 'a1', labelColor: 'a3' });
  assert.deepEqual(s.style, { smallMarkColor: 'a1', labelColor: 'a3' });
  assert.equal(hasTweaks(s), true);
  // Invalid values are ignored.
  patchStyle(s, { smallMarkColor: '#ffffff', labelColor: 'a4' });
  assert.deepEqual(s.style, { smallMarkColor: 'a1', labelColor: 'a3' });
  // Null clears individual keys; resetTweaks clears everything.
  patchStyle(s, { smallMarkColor: null });
  assert.deepEqual(s.style, { labelColor: 'a3' });
  resetTweaks(s);
  assert.equal(s.style, undefined);
  assert.equal(hasTweaks(s), false);
});
