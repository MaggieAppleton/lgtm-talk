// Arrange planning (js/commands/arrange.js, slice 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { layerOf, IN_FLOW, paintOrder, arrangedOrder, planArrange } from '../js/commands/arrange.js';

const box = (x, y, w = 100, h = 100) => ({ x, y, w, h });
// All overlapping by default.
const sib = (id, dom, extra = {}) => ({ id, dom, layer: IN_FLOW, natural: IN_FLOW, z: undefined, absolute: false, rect: box(dom * 10, 0), ...extra });
const abs = (id, dom, extra = {}) => sib(id, dom, { layer: 0, natural: 0, absolute: true, ...extra });
const ids = (list) => list.map((s) => s.id);

// Apply a plan to sibling records, as the renderer would: new dom order, or z on top of their natural layer.
function apply(siblings, plan) {
  let out = siblings.map((s) => ({ ...s }));
  if (plan.reorder) out = plan.reorder.map((id, dom) => ({ ...out.find((s) => s.id === id), dom }));
  for (const [id, z] of Object.entries(plan.z || {})) {
    const s = out.find((x) => x.id === id);
    s.z = z ?? undefined;
    s.layer = z == null ? s.natural : z;
  }
  return out;
}

test('layers from computed style', () => {
  assert.equal(layerOf({ position: 'static', zIndex: 'auto' }), IN_FLOW);
  assert.equal(layerOf({ position: 'absolute', zIndex: 'auto' }), 0);
  assert.equal(layerOf({ position: 'relative', zIndex: '4' }), 4);
  assert.equal(layerOf({ position: 'static', zIndex: '4' }), IN_FLOW);
  assert.equal(layerOf({ position: 'static', zIndex: '4' }, { flexItem: true }), 4);
  assert.equal(layerOf({ position: 'static', zIndex: 'auto', translate: '10px 0px' }), 0);
  assert.equal(layerOf({ position: 'static', zIndex: 'auto', opacity: '0.5' }), 0);
});

test('paint order is layer, then document order', () => {
  const list = [sib('a', 0), abs('b', 1), sib('c', 2, { layer: 3, z: 3 }), sib('d', 3)];
  assert.deepEqual(ids(paintOrder(list)), ['a', 'd', 'b', 'c']);
});

test('forward steps past the next overlapping sibling; front and back keep the selection\'s order', () => {
  const order = [sib('a', 0, { rect: box(0, 0) }), sib('b', 1, { rect: box(500, 0) }), sib('c', 2, { rect: box(20, 20) })];
  assert.deepEqual(ids(arrangedOrder(order, ['a'], 'forward')), ['b', 'c', 'a']);
  const all = [sib('a', 0), sib('b', 1), sib('c', 2), sib('d', 3)];
  assert.deepEqual(ids(arrangedOrder(all, ['c', 'a'], 'front')), ['b', 'd', 'a', 'c']);
  assert.deepEqual(ids(arrangedOrder(all, ['d', 'b'], 'back')), ['b', 'd', 'a', 'c']);
  assert.deepEqual(ids(arrangedOrder(all, ['a', 'b'], 'forward')), ['c', 'a', 'b', 'd']);
  assert.deepEqual(ids(arrangedOrder(all, ['d'], 'forward')), ['a', 'b', 'c', 'd']);
});

test('backward steps under the nearest overlapping sibling below', () => {
  const order = [sib('a', 0, { rect: box(0, 0) }), sib('b', 1, { rect: box(500, 0) }), sib('c', 2, { rect: box(20, 20) })];
  assert.deepEqual(ids(arrangedOrder(order, ['c'], 'backward')), ['c', 'a', 'b']);
});

test('nothing changes at the top or bottom already', () => {
  const list = [sib('a', 0), sib('b', 1)];
  assert.equal(planArrange(list, ['b'], 'front'), null);
  assert.equal(planArrange(list, ['a'], 'back'), null);
  assert.equal(planArrange(list, ['a'], 'sideways'), null);
  assert.equal(planArrange(list, ['zz'], 'front'), null);
});

test('absolute siblings reorder in the tree and get no z', () => {
  const list = [abs('a', 0), abs('b', 1), abs('c', 2)];
  assert.deepEqual(planArrange(list, ['a'], 'front'), { reorder: ['b', 'c', 'a'] });
  assert.deepEqual(planArrange(list, ['c'], 'backward'), { reorder: ['a', 'c', 'b'] });
});

test('absolute siblings keep in-flow siblings in their document slots', () => {
  const list = [abs('a', 0), sib('flow', 1), abs('b', 2)];
  // a goes above b: in-flow 'flow' paints under both anyway, so only the absolute slots swap.
  assert.deepEqual(planArrange(list, ['a'], 'front'), { reorder: ['b', 'flow', 'a'] });
});

test('in-flow siblings get z, and the layout order is untouched', () => {
  const list = [sib('a', 0), sib('b', 1), sib('c', 2)];
  const plan = planArrange(list, ['a'], 'front');
  assert.deepEqual(plan, { z: { a: 0 } });
  assert.deepEqual(ids(paintOrder(apply(list, plan))), ['b', 'c', 'a']);
});

test('forward then back on in-flow text undoes its z', () => {
  let list = [sib('a', 0), sib('b', 1), sib('c', 2)];
  const fwd = planArrange(list, ['a'], 'forward');
  list = apply(list, fwd);
  assert.deepEqual(ids(paintOrder(list)), ['b', 'a', 'c']);
  const back = planArrange(list, ['a'], 'back');
  assert.equal(back.z.a, null);
  assert.deepEqual(ids(paintOrder(apply(list, back))), ['a', 'b', 'c']);
});

test('every op lands on the order it asked for, across mixed siblings', () => {
  const start = [sib('a', 0), abs('b', 1), sib('c', 2, { layer: 2, z: 2 }), sib('d', 3), abs('e', 4)];
  for (const op of ['forward', 'backward', 'front', 'back']) {
    for (const pick of [['a'], ['b'], ['c'], ['d'], ['e'], ['a', 'e'], ['b', 'd']]) {
      const plan = planArrange(start, pick, op);
      const want = arrangedOrder(paintOrder(start), pick, op);
      if (!plan) { assert.deepEqual(ids(paintOrder(start)), ids(want)); continue; }
      const got = paintOrder(apply(start, plan));
      assert.deepEqual(ids(got), ids(want), `${op} ${pick}`);
      for (const z of Object.values(plan.z || {})) assert.ok(z == null || (z >= 0 && z <= 99));
    }
  }
});
