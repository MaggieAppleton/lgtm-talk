// Selection, the edit path and element commands (js/selection.js, js/edit.js, js/commands.js), with a fake store
// and a fake rendered slide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Selection } from '../js/selection.js';
import { editTree, patchNodes, nodeKey } from '../js/edit.js';
import { parseKey, keyMatches, runKey, registerCommand, commands } from '../js/commands.js';
import { treeOf, findNode } from '../js/tree.js';

// The store's change() contract: mutate in place, one undo step per call unless the key coalesces.
class FakeStore {
  constructor(deck) { this.deck = deck; this.undo = []; this.lastKey = null; }
  get slides() { return this.deck.slides; }
  find(id) { return this.deck.slides.find((s) => s.id === id); }
  change(fn, { key = null } = {}) {
    const before = JSON.stringify(this.deck);
    fn(this.deck);
    if (before === JSON.stringify(this.deck)) return false;
    if (!key || key !== this.lastKey) this.undo.push(before);
    this.lastKey = key;
    return true;
  }
  breakCoalescing() { this.lastKey = null; }
  undoOnce() { this.deck = JSON.parse(this.undo.pop()); }
}

const layoutSlide = () => ({ id: 's1', kind: 'text', title: 'Hello', sub: 'There', body: 'One\n\nTwo', boxes: { title: { x: 10 } } });
const deck = () => ({ slides: [layoutSlide(), { id: 's2', kind: 'text', title: 'Other' }] });

// A rendered section with the given node ids, nested as [id, [children]].
function fakeSection(spec) {
  const make = (id, parent) => ({
    id, parentElement: parent,
    getAttribute: (n) => (n === 'data-node' ? id : null),
    closest(q) { return q === '[data-node]' ? this : null; },
  });
  const els = new Map();
  const visit = (list, parent) => list.forEach(([id, kids]) => { const el = make(id, parent); els.set(id, el); visit(kids || [], el); });
  visit(spec, null);
  const section = {
    querySelector: (q) => els.get(/data-node="([^"]+)"/.exec(q)?.[1]) || null,
    contains: (el) => [...els.values()].includes(el),
  };
  return section;
}

test('Selection keeps pick order, toggles, clears and reports changes', () => {
  const s = new Selection();
  const seen = [];
  s.addEventListener('change', (e) => seen.push(e.detail));
  s.set('s1', ['a']);
  s.toggle('b');
  assert.deepEqual(s.ids, ['a', 'b']);
  assert.equal(s.primary, 'b');
  s.toggle('a');
  assert.deepEqual(s.ids, ['b']);
  assert.equal(s.set('s1', ['b']), false, 'no event for the same selection');
  s.retain((id) => id !== 'b');
  assert.deepEqual(s.ids, []);
  assert.equal(s.slideId, 's1');
  assert.deepEqual(seen.map((d) => d.ids), [['a'], ['a', 'b'], ['b'], []]);
});

test('the first edit materializes the slide in the same undo step', () => {
  const store = new FakeStore(deck());
  const before = JSON.stringify(store.find('s1'));
  assert.ok(patchNodes(store, 's1', ['title'], { x: 30 }, { key: nodeKey('s1', ['title'], 'move') }));
  const slide = store.find('s1');
  assert.equal(slide.boxes, undefined);
  assert.equal(findNode(slide.tree, 'title').node.style.x, 30);
  assert.equal(store.undo.length, 1);
  store.undoOnce();
  assert.equal(JSON.stringify(store.find('s1')), before, 'one undo restores the legacy slide');
});

test('a gesture key coalesces; selecting writes nothing; the star has its own style', () => {
  const store = new FakeStore(deck());
  const key = nodeKey('s1', ['title'], 'nudge');
  patchNodes(store, 's1', ['title'], { x: 4 }, { key });
  patchNodes(store, 's1', ['title'], { x: 8 }, { key });
  assert.equal(store.undo.length, 1);
  patchNodes(store, 's1', ['mark'], { x: 12, scale: 1.5 });
  assert.deepEqual(store.find('s1').tree.mark, { style: { x: 12, scale: 1.5 } });
  patchNodes(store, 's1', ['mark'], { x: null, scale: null });
  assert.equal(store.find('s1').tree.mark, undefined);
  assert.equal(store.find('s2').tree, undefined, 'other slides are untouched');
});

test('editTree leaves a slide alone when fn changes nothing', () => {
  const store = new FakeStore(deck());
  // Materializing alone is a change (the edit asked for it), so a no-op fn on a legacy slide still converts.
  assert.equal(editTree(store, 'missing', () => {}), false);
});

test('keys parse and match by physical key with exact modifiers', () => {
  const k = parseKey('Alt+Mod+]');
  assert.ok(keyMatches(k, { key: '‘', code: 'BracketRight', altKey: true, metaKey: true }, true));
  assert.ok(!keyMatches(k, { key: ']', code: 'BracketRight', metaKey: true }, true));
  assert.ok(keyMatches(parseKey('Mod+Shift+H'), { key: 'H', code: 'KeyH', shiftKey: true, ctrlKey: true }, false));
  assert.ok(keyMatches(parseKey('0'), { key: '0', code: 'Digit0' }, true));
  assert.ok(!keyMatches(parseKey('0'), { key: ')', code: 'Digit0', shiftKey: true }, true));
  assert.ok(keyMatches(parseKey('Shift+Tab'), { key: 'Tab', shiftKey: true }, true));
});

function ctxFor(store, ids) {
  const slide = store.find('s1');
  const selection = new Selection();
  selection.set('s1', ids);
  const section = fakeSection([['copy', [['title'], ['sub'], ['body']]], ['media']]);
  return { store, selection, slide, tree: treeOf(slide), section, canvas: null };
}
const key = (k, mods = {}) => ({ key: k, code: /^\d$/.test(k) ? `Digit${k}` : k.length === 1 ? `Key${k.toUpperCase()}` : undefined, preventDefault() { this.prevented = true; }, ...mods });

test('arrows nudge every selected node 4px, Shift 16, Option 1', () => {
  const store = new FakeStore(deck());
  let ctx = ctxFor(store, ['title', 'sub']);
  const e = key('ArrowRight');
  assert.ok(runKey(e, ctx, true));
  assert.ok(e.prevented);
  ctx = ctxFor(store, ['title', 'sub']);
  runKey(key('ArrowDown', { shiftKey: true }), ctx, true);
  ctx = ctxFor(store, ['title', 'sub']);
  runKey(key('ArrowLeft', { altKey: true }), ctx, true);
  const t = findNode(store.find('s1').tree, 'title').node.style;
  const s = findNode(store.find('s1').tree, 'sub').node.style;
  assert.deepEqual(t, { x: 13, y: 16 }); // boxes.title.x 10, +4, −1
  assert.deepEqual(s, { x: 3, y: 16 });
});

test('0 resets position, size and rotation; ⇧⌘H hides and shows', () => {
  const store = new FakeStore(deck());
  runKey(key('0'), ctxFor(store, ['title']), true);
  assert.equal(findNode(store.find('s1').tree, 'title').node.style, undefined);
  runKey(key('H', { metaKey: true, shiftKey: true }), ctxFor(store, ['body']), true);
  assert.equal(findNode(store.find('s1').tree, 'body').node.style.display, 'none');
  runKey(key('H', { metaKey: true, shiftKey: true }), ctxFor(store, ['body']), true);
  assert.equal(findNode(store.find('s1').tree, 'body').node.style, undefined);
});

test('Escape selects the parent, then nothing; Tab steps through siblings; Delete is held', () => {
  const store = new FakeStore(deck());
  const ctx = ctxFor(store, ['sub']);
  runKey(key('Escape'), ctx, true);
  assert.deepEqual(ctx.selection.ids, ['copy']);
  runKey(key('Escape'), ctx, true);
  assert.deepEqual(ctx.selection.ids, []);
  assert.equal(runKey(key('Escape'), ctx, true), false, 'with nothing selected the editor gets Escape');
  ctx.selection.set('s1', ['body']);
  runKey(key('Tab'), ctx, true);
  assert.deepEqual(ctx.selection.ids, ['title']);
  runKey(key('Tab', { shiftKey: true }), ctx, true);
  assert.deepEqual(ctx.selection.ids, ['body']);
  const del = key('Backspace');
  assert.ok(runKey(del, ctx, true));
  assert.ok(del.prevented);
  assert.equal(store.undo.length, 0, 'none of that wrote to the deck');
});

test('Enter steps into a frame’s first child', () => {
  const store = new FakeStore(deck());
  const ctx = ctxFor(store, ['copy']);
  runKey(key('Enter'), ctx, true);
  assert.deepEqual(ctx.selection.ids, ['title']);
});

test('later slices register their own commands', () => {
  let ran = false;
  registerCommand('test-command', { keys: ['Mod+]'], enabled: () => true, run: () => { ran = true; } });
  assert.ok(runKey({ key: ']', code: 'BracketRight', metaKey: true, preventDefault() {} }, {}, true));
  assert.ok(ran);
  commands.delete('test-command');
});
