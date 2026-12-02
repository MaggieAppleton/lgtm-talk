// Editor v2 element tree, the pure parts (js/tree.js, js/html-tree.js): writing styles, tree operations and
// conversion. Rendering and JS/Python parity are in tests/test_tree.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  patchStyle, patchNodeStyle, styleOf, nodeCss, colourCss, deriveTree, materialize, resetToLayout, treeOf, isTreeSlide,
  walk, findNode, newNodeId, insertNode, removeNode, moveNode, groupNodes, ungroupNode, STYLE_PROPS,
} from '../js/tree.js';
import { parseHtml, serializeHtml, tokenize } from '../js/html-tree.js';

const deck = JSON.parse(readFileSync(new URL('../slides.json', import.meta.url), 'utf8'));
const ids = (nodes) => nodes.map((n) => n.id);

test('the tokenizer round-trips every scene byte for byte', () => {
  for (const s of deck.slides.filter((x) => x.html)) assert.equal(serializeHtml(parseHtml(s.html)), s.html);
  for (const html of ['<p>a</p></div>tail', '<div><p>open', '<!--x--><img src="a"/>', '<b title="a > b">t</b>', '<<>>']) {
    assert.equal(serializeHtml(parseHtml(html)), html);
  }
  assert.deepEqual(tokenize('<a x="1">t</a>').map((t) => t.t), ['open', 'text', 'close']);
});

test('patchStyle clamps, rounds, snaps to tokens and keeps vocabulary order', () => {
  assert.deepEqual(patchStyle(null, { color: 'a1/40', x: 12.345, scale: 9, fontSize: 25, fontWeight: 640 }),
    { x: 12.3, scale: 4, fontSize: 24, fontWeight: 650, color: 'a1/40' });
  assert.deepEqual(Object.keys(patchStyle(null, { opacity: 50, x: 1, gap: 4 })), ['x', 'gap', 'opacity']);
  assert.deepEqual(patchStyle({ x: 4 }, { x: 0, y: '8', rotate: 0, scale: 1 }), { y: 8 });
  assert.equal(patchStyle({ x: 4 }, { x: null }), null);
  assert.deepEqual(patchStyle({ color: 'a1' }, { color: '#ff0000', bogus: 1, display: 'table' }), { color: 'a1' });
  assert.deepEqual(patchStyle(null, { padding: [8, 8, 8, 8] }), { padding: 8 });
  assert.deepEqual(patchStyle(null, { padding: [4, -2, 999, 8.04] }), { padding: [4, 0, 400, 8] });
  assert.deepEqual(patchStyle(null, { fontSize: 'body', borderWidth: 'hairline' }), { fontSize: 'body', borderWidth: 'hairline' });
  assert.equal(patchStyle({ borderWidth: 2 }, { borderWidth: 0 }), null);
  assert.deepEqual(patchStyle(null, { shadow: { y: 14.04, blur: 500, color: 'fg/30', bogus: 1 } }), { shadow: { y: 14, blur: 200, color: 'fg/30' } });
  const node = { id: 'n', type: 'frame', style: { gap: 4 } };
  patchNodeStyle(node, { gap: null });
  assert.equal('style' in node, false);
});

test('every vocabulary key validates and emits something', () => {
  const sample = {
    number: (s) => s.range[0], int: (s) => s.range[1], choice: (s) => s.choices.at(-1), colour: () => 'ink/50',
    size: () => 'label', weight: () => 400, padding: () => [1, 2, 3, 4], border: () => 3, shadow: () => 'lifted',
  };
  for (const [key, spec] of Object.entries(STYLE_PROPS)) {
    const style = { [key]: sample[spec.type](spec) };
    assert.deepEqual(styleOf(style), style, key);
    const css = nodeCss(style);
    if (key === 'borderSides' || (key === 'x' && style.x === 0)) continue;
    assert.ok(css.classes.length + css.vars.length + css.decls.length > 0, key);
  }
  assert.equal(colourCss('a2/5'), 'color-mix(in srgb, var(--theme-a2) 5%, transparent)');
});

test('deriveTree gives layout slides bound nodes and leaves the slide alone', () => {
  const slide = { id: 's', kind: 'text', title: 'T', sub: 'S', notes: '', boxes: { sub: { y: 4 }, mark: { x: 2 } } };
  const before = structuredClone(slide);
  const tree = deriveTree(slide);
  assert.deepEqual(slide, before);
  assert.deepEqual(ids(tree.nodes), ['copy', 'media']);
  assert.deepEqual(tree.nodes[0].children[1], { id: 'sub', type: 'text', slot: 'sub', morph: true, style: { y: 4 } });
  assert.deepEqual(tree.mark, { style: { x: 2 } });
  assert.equal(isTreeSlide(slide), false);
  assert.deepEqual(treeOf(slide), tree);
});

test('every slide in the deck converts', () => {
  for (const s of deck.slides) {
    const tree = deriveTree(s);
    const seen = new Set();
    walk(tree, (n) => { assert.ok(!seen.has(n.id), `${s.id}: ${n.id} twice`); seen.add(n.id); });
  }
});

test('materialize folds boxes in, keeps the scene source, and Reset to layout undoes it', () => {
  const html = '<div class="ft-slide"><h2 data-slot="title">x</h2><img data-id="hero" src="a.png"></div>';
  const slide = { id: 's', kind: 'visual', title: 'T', notes: '', layout: 'media-bleed', html, boxes: { title: { x: 3 } } };
  const tree = materialize(slide);
  assert.equal(slide.tree, tree);
  assert.equal('boxes' in slide, false);
  assert.equal(slide.html, html);
  assert.equal(materialize(slide), tree);
  assert.equal(isTreeSlide(slide), true);
  assert.deepEqual(findNode(tree, 'title-2').node.style, { x: 3 });
  assert.equal(findNode(tree, 'hero').node.type, 'image');
  resetToLayout(slide);
  assert.equal(isTreeSlide(slide), false);
});

test('tree operations: insert, remove, move, group and ungroup', () => {
  const tree = { v: 1, nodes: [
    { id: 'a', type: 'text', text: 'a' },
    { id: 'f', type: 'frame', children: [{ id: 'b', type: 'text', text: 'b' }] },
    { id: 'c', type: 'image', src: 'c.png' },
  ] };
  assert.equal(newNodeId(tree, 'a'), 'a-2');
  assert.equal(newNodeId(tree, 'Hero Image!'), 'hero-image');
  assert.equal(newNodeId(tree, 'title'), 'title-2');
  assert.equal(insertNode(tree, 'f', 0, { id: 'd', type: 'text', text: 'd' }), true);
  assert.equal(insertNode(tree, 'c', 0, { id: 'x', type: 'text', text: 'x' }), false);
  assert.deepEqual(ids(findNode(tree, 'f').node.children), ['d', 'b']);
  assert.equal(moveNode(tree, 'f', 'd', 0), false);
  assert.equal(moveNode(tree, 'f', 'f', 0), false);
  assert.equal(moveNode(tree, 'c', 'f', 1), true);
  assert.deepEqual(ids(tree.nodes), ['a', 'f']);
  assert.deepEqual(ids(findNode(tree, 'f').node.children), ['d', 'c', 'b']);
  assert.equal(removeNode(tree, 'd').id, 'd');
  assert.equal(groupNodes(tree, ['a', 'b']), null);
  const g = groupNodes(tree, ['b', 'c'], { style: { display: 'flex', direction: 'row', gap: 12 } });
  assert.equal(g, 'group');
  const frame = findNode(tree, 'group').node;
  assert.deepEqual(ids(frame.children), ['c', 'b']);
  assert.deepEqual(frame.style, { display: 'flex', direction: 'row', gap: 12 });
  assert.deepEqual(ungroupNode(tree, 'group'), ['c', 'b']);
  assert.deepEqual(ids(findNode(tree, 'f').node.children), ['c', 'b']);
  assert.equal(ungroupNode(tree, 'c'), null);
  const copy = { v: 1, nodes: [{ id: 'copy', type: 'frame', slot: 'copy', children: [] }] };
  assert.equal(ungroupNode(copy, 'copy'), null);
  assert.deepEqual(groupNodes(tree, ['a']) && findNode(tree, 'group').node.style, { display: 'flex', direction: 'column' });
});
