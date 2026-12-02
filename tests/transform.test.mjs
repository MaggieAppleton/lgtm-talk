// Geometry for moving and resizing elements up close (js/transform.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  snapTargets, snapMove, resizeRect, sizePatch, anchorOf, pointIn, positionFix, movedOffset,
  unionRect, intersects, rectFromPoints, nudgeStep,
} from '../js/transform.js';

const slideOnly = snapTargets();

test('a moved rect snaps its centre to the slide centre and its edges to the margins', () => {
  // 200 wide at x 400: centre 500; +137 puts it at 637, 3px short of 640.
  const r = snapMove({ x: 400, y: 100, w: 200, h: 50 }, 137, 0, { targets: slideOnly, distance: 6 });
  assert.equal(r.dx, 140);
  assert.deepEqual(r.guides, [{ axis: 'x', at: 640, lo: null, hi: null }]);
  // Top edge 53 → 56 (the top content margin).
  assert.equal(snapMove({ x: 300, y: 50, w: 10, h: 100 }, 0, 3, { targets: slideOnly, distance: 6 }).dy, 6);
  // 7px away is too far at a 6px threshold.
  assert.deepEqual(snapMove({ x: 400, y: 100, w: 200, h: 50 }, 133, 0, { targets: slideOnly, distance: 6 }).guides, []);
});

test('siblings snap edges and centres, with a guide spanning both rects', () => {
  const sib = { x: 700, y: 400, w: 100, h: 100 };
  const targets = snapTargets([sib], { slide: false });
  // Left edge 696 → 700 (the sibling's left).
  const r = snapMove({ x: 690, y: 100, w: 50, h: 50 }, 6, 0, { targets, distance: 6 });
  assert.equal(r.dx, 10);
  assert.deepEqual(r.guides, [{ axis: 'x', at: 700, lo: 100, hi: 500 }]);
});

test('off (Option) moves freely', () => {
  assert.deepEqual(snapMove({ x: 400, y: 100, w: 200, h: 50 }, 137, 0, { off: true }), { dx: 137, dy: 0, guides: [] });
});

test('side handles change one axis and keep the opposite edge', () => {
  const start = { x: 100, y: 100, w: 200, h: 100 };
  const e = resizeRect(start, 'e', 50, 30, { off: true });
  assert.deepEqual(e.rect, { x: 100, y: 100, w: 250, h: 100 });
  const w = resizeRect(start, 'w', 50, 0, { off: true });
  assert.deepEqual(w.rect, { x: 150, y: 100, w: 150, h: 100 });
  const n = resizeRect(start, 'n', 0, -20, { off: true });
  assert.deepEqual(n.rect, { x: 100, y: 80, w: 200, h: 120 });
});

test('corners keep the aspect ratio when asked, and the opposite corner stays put', () => {
  const start = { x: 100, y: 100, w: 200, h: 100 };
  const free = resizeRect(start, 'se', 100, 10, { off: true });
  assert.deepEqual(free.rect, { x: 100, y: 100, w: 300, h: 110 });
  const locked = resizeRect(start, 'se', 100, 10, { off: true, aspect: true });
  assert.deepEqual(locked.rect, { x: 100, y: 100, w: 300, h: 150 });
  const nw = resizeRect(start, 'nw', -100, 0, { off: true, aspect: true });
  assert.deepEqual(nw.rect, { x: 0, y: 50, w: 300, h: 150 });
});

test('Option resizes from the centre', () => {
  const r = resizeRect({ x: 100, y: 100, w: 200, h: 100 }, 'e', 20, 0, { off: true, fromCenter: true });
  assert.deepEqual(r.rect, { x: 80, y: 100, w: 240, h: 100 });
});

test('sizes never go below 8px', () => {
  const r = resizeRect({ x: 100, y: 100, w: 200, h: 100 }, 'e', -500, 0, { off: true });
  assert.equal(r.rect.w, 8);
  assert.equal(r.rect.x, 100);
});

test('a dragged edge snaps to a margin and shows its guide', () => {
  const r = resizeRect({ x: 100, y: 100, w: 1000, h: 100 }, 'e', 89, 0, { targets: slideOnly, distance: 6 });
  assert.equal(r.rect.w, 1092); // right edge 1189 → 1192
  assert.deepEqual(r.guides, [{ axis: 'x', at: 1192, lo: null, hi: null }]);
});

test('sizePatch: text corners scale, everything else sizes in its own px', () => {
  const start = { x: 0, y: 0, w: 200, h: 100 };
  assert.deepEqual(sizePatch('scale', 'se', start, { x: 0, y: 0, w: 300, h: 150 }, { scale: 1.2 }), { scale: 1.8 });
  assert.deepEqual(sizePatch('size', 'e', start, { x: 0, y: 0, w: 300, h: 100 }, { scale: 1, parentScale: 1 }), { w: 300 });
  assert.deepEqual(sizePatch('size', 's', start, { x: 0, y: 0, w: 200, h: 150 }, {}), { h: 150 });
  // Inside a group scaled 2x, 300 slide px is 150 of the node's own px.
  assert.deepEqual(sizePatch('size', 'se', start, { x: 0, y: 0, w: 300, h: 150 }, { parentScale: 2 }), { w: 150, h: 75 });
});

test('positionFix puts the anchor back by adjusting the offset', () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  const a = anchorOf(r, 'e');
  assert.deepEqual(a, { fx: 0, fy: 0.5 });
  // Flow centred the narrower box, so its left edge drifted 25px right: move it back.
  const fix = positionFix({ x: 10 }, pointIn(r, a), pointIn({ ...r, x: 125 }, a));
  assert.deepEqual(fix, { x: -15, y: 0 });
  assert.deepEqual(positionFix({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 2), { x: -5, y: 0 });
});

test('moves convert slide px to the node’s own px', () => {
  assert.deepEqual(movedOffset({ x: 4 }, 10, -6), { x: 14, y: -6 });
  assert.deepEqual(movedOffset({}, 10, 10, 2), { x: 5, y: 5 });
});

test('rect helpers', () => {
  assert.deepEqual(unionRect([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 }]), { x: 0, y: 0, w: 30, h: 15 });
  assert.equal(unionRect([]), null);
  assert.ok(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }));
  assert.ok(!intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }));
  assert.deepEqual(rectFromPoints({ x: 10, y: 0 }, { x: 0, y: 20 }), { x: 0, y: 0, w: 10, h: 20 });
});

test('nudges are 4px, 16 with Shift and 1 with Option', () => {
  assert.equal(nudgeStep({}), 4);
  assert.equal(nudgeStep({ shiftKey: true }), 16);
  assert.equal(nudgeStep({ altKey: true }), 1);
});
