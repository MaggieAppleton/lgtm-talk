// Rotation geometry (js/transform.js, slice 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normAngle, snapAngle, rotateBy, rotatePoint, toLocal, rotatedPoint, rotatedBounds, unionRect, resizeCursor,
  resizeRect, anchorOf,
} from '../js/transform.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('angles normalise to (-180, 180]', () => {
  assert.equal(normAngle(190), -170);
  assert.equal(normAngle(-180), 180);
  assert.equal(normAngle(360), 0);
  assert.equal(normAngle(-0), 0);
});

test('Shift snaps to 15°; otherwise whole degrees, with right angles catching within 3°', () => {
  assert.equal(snapAngle(22, { shift: true }), 15);
  assert.equal(snapAngle(23, { shift: true }), 30);
  assert.equal(snapAngle(-97, { shift: true }), -90);
  assert.equal(snapAngle(33.4), 33);
  assert.equal(snapAngle(2.9), 0);
  assert.equal(snapAngle(87.5), 90);
  assert.equal(snapAngle(-178), 180);
  assert.equal(snapAngle(85.9), 86);
});

test('a drag about the centre turns by the angle the pointer swept', () => {
  const c = { x: 100, y: 100 };
  // From straight right to straight down is a quarter turn clockwise.
  assert.equal(rotateBy(0, c, { x: 200, y: 100 }, { x: 100, y: 200 }), 90);
  assert.equal(rotateBy(30, c, { x: 200, y: 100 }, { x: 200, y: 140 }), 52);
  assert.equal(rotateBy(170, c, { x: 200, y: 100 }, { x: 100, y: 200 }), -100);
});

test('points and deltas turn both ways', () => {
  const p = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
  near(p.x, 0); near(p.y, 10);
  // A drag straight right on a node turned 90° is a drag up its own axes.
  const d = toLocal(10, 0, 90);
  near(d.dx, 0); near(d.dy, -10);
});

test('a turned rect: its corners, its bounds, and a union that counts them', () => {
  const r = { x: 0, y: 0, w: 200, h: 100, rotate: 90 };
  const tl = rotatedPoint(r, { fx: 0, fy: 0 });
  near(tl.x, 150); near(tl.y, -50);
  const b = rotatedBounds(r);
  near(b.x, 50); near(b.y, -50); near(b.w, 100); near(b.h, 200);
  const u = unionRect([r, { x: 0, y: 0, w: 10, h: 10 }]);
  near(u.y, -50); near(u.h, 200);
});

test('resizing in own axes keeps the opposite corner still on the slide', () => {
  const start = { x: 100, y: 100, w: 200, h: 100 };
  const deg = 30;
  // Drag the east handle 50px along the node's own x axis, expressed in screen axes.
  const screen = rotatePoint({ x: 50, y: 0 }, { x: 0, y: 0 }, deg);
  const { dx, dy } = toLocal(screen.x, screen.y, deg);
  const { rect } = resizeRect(start, 'e', dx, dy, { off: true });
  near(rect.w, 250); near(rect.h, 100);
  // The renderer turns the new rect about its own centre; the west edge's midpoint must be put back.
  const anchor = anchorOf(start, 'e');
  const want = rotatedPoint(start, anchor, deg);
  const got = rotatedPoint(rect, anchor, deg);
  const fixed = { ...rect, x: rect.x + want.x - got.x, y: rect.y + want.y - got.y };
  const after = rotatedPoint(fixed, anchor, deg);
  near(after.x, want.x); near(after.y, want.y);
});

test('resize cursors turn with the node', () => {
  assert.equal(resizeCursor('e'), 'ew-resize');
  assert.equal(resizeCursor('e', 90), 'ns-resize');
  assert.equal(resizeCursor('nw', 45), 'ns-resize');
  assert.equal(resizeCursor('n', 30), 'nesw-resize');
});
