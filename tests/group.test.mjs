// Flex groups (slice 5): measured arrangement, the corrections that keep a slide still, and the Flex panel through a
// fake DOM. The browser half (nothing moves on real slides) is checked on a lane server.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

class FakeEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attrs = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.placeholder = '';
    this._text = '';
    this.className = '';
    this.style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
    const self = this;
    this.classList = {
      add: (c) => { const s = new Set(self.className.split(' ').filter(Boolean)); s.add(c); self.className = [...s].join(' '); },
      remove: (c) => { self.className = self.className.split(' ').filter((x) => x && x !== c).join(' '); },
      contains: (c) => self.className.split(' ').includes(c),
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } k.parentElement = this; this.children.push(k); } }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  get dataset() {
    const out = {};
    for (const [k, v] of Object.entries(this.attrs)) if (k.startsWith('data-')) out[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    return out;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  dispatch(type, init = {}) { for (const fn of this.listeners[type] || []) fn({ type, target: this, preventDefault() {}, ...init }); }
  click() { this.dispatch('click'); }
  remove() {}
  blur() {}
  all(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) c.all(pred, out); return out; }
  find(pred) { return this.all(pred)[0] || null; }
}
globalThis.document = { createElement: (t) => new FakeEl(t), activeElement: null };

const { materialize, findNode, isTreeSlide } = await import('../js/tree.js');
const G = await import('../js/commands/group.js');
const { commands } = await import('../js/commands.js');
const EI = await import('../js/element-inspector.js');
await EI.loadPanels('./panels/');
const F = await import('../js/panels/flex.js');

const R = (x, y, w, h) => ({ x, y, w, h });
const item = (id, rect, margin = {}) => ({ id, rect, margin });

// --- measuring an arrangement ------------------------------------------------------------------------------------------

test('a stack becomes a column whose gap leaves out the margins flex keeps', () => {
  const a = G.arrangement([
    item('a', R(88, 100, 600, 60), { bottom: 10 }),
    item('b', R(88, 194, 600, 40), { top: 4 }),
    item('c', R(88, 254, 600, 40)),
  ]);
  // Gaps: 194 - 160 - 10 - 4 = 20 and 254 - 234 = 20.
  assert.deepEqual(a, { direction: 'column', gap: 20, align: null, order: ['a', 'b', 'c'] });
});

test('side by side becomes a row in visual order, aligned the way the items line up', () => {
  const a = G.arrangement([item('right', R(700, 200, 300, 100)), item('left', R(200, 150, 400, 200))]);
  assert.equal(a.direction, 'row');
  assert.deepEqual(a.order, ['left', 'right']);
  assert.equal(a.gap, 100);
  assert.equal(a.align, 'center');
  assert.equal(G.arrangement([item('a', R(0, 0, 10, 10)), item('b', R(20, 0, 10, 30))]).align, 'start');
  assert.equal(G.arrangement([item('a', R(0, 20, 10, 10)), item('b', R(20, 0, 10, 30))]).align, 'end');
});

test('a column of different widths lines them up instead of stretching', () => {
  assert.equal(G.arrangement([item('a', R(88, 0, 600, 40)), item('b', R(88, 60, 200, 40))]).align, 'start');
  assert.equal(G.arrangement([item('a', R(340, 0, 600, 40)), item('b', R(540, 60, 200, 40))]).align, 'center');
  assert.equal(G.arrangement([item('a', R(88, 0, 600, 40)), item('b', R(488, 60, 200, 40))]).align, 'end');
});

test('overlapping items keep document order with no gap; the scale converts slide px', () => {
  const a = G.arrangement([item('a', R(0, 0, 100, 100)), item('b', R(50, 50, 100, 100))]);
  assert.deepEqual([a.direction, a.gap, a.order], ['column', 0, ['a', 'b']]);
  assert.equal(G.arrangement([item('a', R(0, 0, 10, 10)), item('b', R(0, 50, 10, 10))], 2).gap, 20);
  assert.equal(G.arrangement([item('a', R(0, 0, 10, 10))]).direction, 'column');
});

test('placement: children centred or flush to the end of a wider frame', () => {
  const frame = R(88, 150, 1104, 500);
  assert.equal(G.placement(frame, R(218, 150, 844, 500), 'row'), 'center');
  assert.equal(G.placement(frame, R(692, 150, 500, 500), 'row'), 'end');
  assert.equal(G.placement(frame, R(88, 150, 500, 500), 'row'), null);
  assert.equal(G.placement(frame, R(88, 150, 1104, 500), 'row'), null, 'no free space');
});

// --- corrections -----------------------------------------------------------------------------------------------------

const snap = (entries) => new Map(Object.entries(entries).map(([id, [x, y, w, h, extra = {}]]) => [id, { rect: R(x, y, w, h), parentScale: 1, scale: 1, ...extra }]));

test('a node that moved gets its offset back; its children wait for the next pass', () => {
  const tree = { v: 1, nodes: [{ id: 'f', type: 'frame', style: { x: 5 }, children: [{ id: 't', type: 'text' }] }] };
  const before = snap({ f: [100, 100, 200, 50], t: [100, 100, 200, 50] });
  const after = snap({ f: [110, 90, 200, 50], t: [130, 90, 200, 50] });
  assert.deepEqual(G.corrections(tree, before, after), [['f', { x: -5, y: 10 }]]);
});

test('a changed size is pinned first: text widths round up so words never wrap', () => {
  const tree = { v: 1, nodes: [{ id: 't', type: 'text' }, { id: 'i', type: 'image' }] };
  const before = snap({ t: [0, 0, 326.53, 33], i: [0, 0, 400, 300] });
  const after = snap({ t: [0, 0, 1104, 33], i: [0, 0, 400.2, 280] });
  assert.deepEqual(G.corrections(tree, before, after), [['t', { w: 326.6 }], ['i', { h: 300 }]]);
  // Under a parent scaled 2×, slide px halve.
  const scaled = snap({ t: [0, 0, 200, 33] });
  const moved = new Map([['t', { rect: R(20, 0, 200, 33), parentScale: 2, scale: 1 }]]);
  assert.deepEqual(G.corrections({ nodes: [{ id: 't', type: 'text' }] }, scaled, moved), [['t', { x: -10, y: 0 }]]);
});

test('a new frame moves so its children land where they were (lead), loose ids compare centres only', () => {
  const tree = { v: 1, nodes: [{ id: 'group', type: 'frame', children: [{ id: 'a', type: 'text' }, { id: 'b', type: 'text' }] }] };
  const before = snap({ a: [100, 200, 50, 20], b: [100, 240, 50, 20] });
  const after = snap({ group: [88, 150, 1104, 60], a: [88, 150, 50, 20], b: [88, 190, 50, 20] });
  assert.deepEqual(G.corrections(tree, before, after, { lead: { group: ['a', 'b'] } }), [['group', { x: 12, y: 50 }]]);
  const turned = { v: 1, nodes: [{ id: 'a', type: 'image' }] };
  assert.deepEqual(G.corrections(turned, snap({ a: [0, 0, 100, 50] }), snap({ a: [25, -25, 50, 100] }), { loose: new Set(['a']) }), []);
});

test('movedIds reports boxes off by more than a pixel', () => {
  const before = snap({ a: [0, 0, 10, 10], b: [0, 0, 10, 10], gone: [0, 0, 1, 1] });
  const after = snap({ a: [0.4, 0, 10, 10], b: [0, 3, 10, 10] });
  assert.deepEqual(G.movedIds(before, after), ['b', 'gone']);
});

// --- commands ---------------------------------------------------------------------------------------------------------

const layoutSlide = () => ({ id: 's1', kind: 'text', title: 'Hello', sub: 'There', body: '- one\n- two' });

test('group and ungroup are registered on ⌘G and ⇧⌘G, for siblings and for frames', () => {
  assert.deepEqual(commands.get('group').keys.map((k) => k.spec), ['Mod+G']);
  assert.deepEqual(commands.get('ungroup').keys.map((k) => k.spec), ['Mod+Shift+G']);
  const slide = layoutSlide();
  materialize(slide);
  assert.ok(G.groupable(slide.tree, ['title', 'sub']));
  assert.ok(!G.groupable(slide.tree, ['title', 'copy']), 'not siblings');
  assert.ok(!G.groupable(slide.tree, ['mark']));
  assert.deepEqual(G.ungroupable(slide.tree, ['copy']), [], 'a bound slot frame stays');
  slide.tree.nodes[0].children.splice(0, 2, { id: 'group', type: 'frame', children: slide.tree.nodes[0].children.slice(0, 2) });
  assert.deepEqual(G.ungroupable(slide.tree, ['group', 'body']).map((n) => n.id), ['group']);
});

test('groupStyle measures flow rects, so a child keeps its own offset inside the frame', () => {
  const s = new Map([
    ['title', { rect: R(88, 239, 1104, 200), flow: R(88, 239, 1104, 200), parentScale: 1, margin: {} }],
    ['sub', { rect: R(88, 624.5, 1104, 30), flow: R(88, 458.7, 1104, 30), parentScale: 1, margin: {} }],
  ]);
  assert.deepEqual(G.groupStyle(s, ['title', 'sub']), { style: { display: 'flex', direction: 'column', gap: 20 }, order: ['title', 'sub'] });
});

// --- Flex panel ---------------------------------------------------------------------------------------------------------

function makeStore(slides) {
  const store = new EventTarget();
  store.deck = { slides };
  store.steps = 0;
  store.find = (id) => store.deck.slides.find((s) => s.id === id);
  store.breakCoalescing = () => {};
  store.change = (fn) => { fn(store.deck); store.steps++; store.dispatchEvent(new Event('change')); return true; };
  return store;
}
function editTree(store, slideId, fn, opts) {
  return store.change((deck) => {
    const slide = deck.slides.find((s) => s.id === slideId);
    if (!isTreeSlide(slide)) materialize(slide);
    fn(slide.tree, slide);
  }, opts);
}
function grouped() {
  const slide = layoutSlide();
  materialize(slide);
  const copy = slide.tree.nodes[0];
  copy.children.splice(0, 2, { id: 'group', type: 'frame', style: { display: 'flex', direction: 'column', gap: 24 }, children: copy.children.slice(0, 2) });
  return slide;
}
function mount(slide, ids) {
  const store = makeStore([slide]);
  const root = new FakeEl('div');
  const ei = new EI.ElementInspector({ root, store, editTree, resolveSection: () => null });
  ei.show({ slideId: slide.id, ids });
  const panel = () => root.find((e) => e.attrs['data-panel'] === 'flex');
  const byKey = (key) => panel()?.find((e) => e.attrs['data-key'] === key);
  const style = (id) => findNode(store.find(slide.id).tree, id).node.style;
  store.addEventListener('change', () => ei.refresh());
  return { store, ei, panel, byKey, style, refresh: () => ei.refresh() };
}
const chip = (group, label) => group.find((b) => b.tagName === 'BUTTON' && (b.attrs['aria-label'] === label || b.textContent === label));
const type = (input, v) => { input.value = v; input.dispatch('change'); };

test('the Flex panel shows for frames, not for plain text', () => {
  const slide = grouped();
  assert.ok(mount(slide, ['group']).panel());
  assert.ok(mount(slide, ['copy']).panel(), 'the copy column is a container too');
  assert.equal(mount(slide, ['body']).panel(), null);
  // A media wrapper computes to flex (to centre its image) but isn't offered as a container.
  globalThis.getComputedStyle = () => ({ display: 'flex', getPropertyValue: () => '' });
  try {
    const flexPanel = (slide, id) => {
      const root = new FakeEl('div');
      const section = { querySelector: () => new FakeEl('div'), append() {} };
      const ei = new EI.ElementInspector({ root, store: makeStore([slide]), editTree, resolveSection: () => section });
      ei.show({ slideId: slide.id, ids: [id] });
      return root.find((e) => e.attrs['data-panel'] === 'flex');
    };
    assert.equal(flexPanel({ ...layoutSlide(), id: 's2', mediaSrc: 'assets/a.png' }, 'media'), null);
    assert.ok(flexPanel({ ...layoutSlide(), id: 's3' }, 'body'), 'text that lays out as flex is a container');
  } finally { delete globalThis.getComputedStyle; }
});

test('display, direction, wrap, gap, align, justify and padding write canonical values, one step each', () => {
  const m = mount(grouped(), ['group']);
  const steps = () => m.store.steps;
  chip(m.byKey('direction'), 'Row').click();
  assert.equal(m.style('group').direction, 'row');
  type(m.byKey('gap'), '40.44');
  assert.equal(m.style('group').gap, 40.4);
  type(m.byKey('gap'), '40');
  chip(m.byKey('wrap'), 'Wrap').click();
  chip(m.byKey('align'), 'Center').click();
  chip(m.byKey('justify'), 'Space between').click();
  type(m.byKey('padding'), '16');
  assert.deepEqual(m.style('group'), { display: 'flex', direction: 'row', wrap: 'wrap', gap: 40, align: 'center', justify: 'space-between', padding: 16 });
  assert.equal(steps(), 7);
  const display = m.byKey('display').find((e) => e.tagName === 'SELECT');
  display.value = 'grid';
  display.dispatch('change');
  m.refresh();
  type(m.byKey('columns'), '3');
  assert.equal(m.style('group').display, 'grid');
  assert.equal(m.style('group').columns, 3);
});

test('rows follow the display: grid shows columns, block hides flex controls', () => {
  const m = mount(grouped(), ['group']);
  const rowOf = (key) => { let e = m.byKey(key); while (e && !String(e.className).includes('ei-row')) e = e.parentElement; return e; };
  assert.equal(rowOf('direction').hidden, false);
  assert.equal(rowOf('columns').hidden, true);
  const display = m.byKey('display').find((e) => e.tagName === 'SELECT');
  display.value = 'block';
  display.dispatch('change');
  assert.equal(rowOf('direction').hidden, true);
  assert.equal(rowOf('gap').hidden, true);
  assert.equal(rowOf('padding').hidden, false);
});

test('padding per side writes four values; one number reads Mixed when they differ', () => {
  const m = mount(grouped(), ['group']);
  const left = m.panel().find((e) => e.attrs['aria-label'] === 'Padding left');
  type(left, '12');
  assert.deepEqual(m.style('group').padding, [0, 0, 0, 12]);
  assert.equal(m.byKey('padding').placeholder, 'Mixed');
  type(m.byKey('padding'), '8');
  assert.equal(m.style('group').padding, 8);
});

test('Order lists the children and moves one earlier or later, one undo step each', () => {
  const m = mount(grouped(), ['group']);
  const order = () => findNode(m.store.find('s1').tree, 'group').node.children.map((c) => c.id);
  const rowFor = (id) => m.panel().find((e) => e.attrs['data-child'] === id);
  assert.deepEqual(order(), ['title', 'sub']);
  assert.notEqual(chip(rowFor('title'), 'Move earlier').getAttribute('disabled'), null);
  const before = m.store.steps;
  chip(rowFor('title'), 'Move later').click();
  assert.deepEqual(order(), ['sub', 'title']);
  assert.equal(m.store.steps, before + 1);
  assert.equal(F.moveChild(m.store, 's1', 'sub', -1), true);
  assert.deepEqual(order(), ['sub', 'title'], 'already first: nothing moves');
});

test('flexComputed reads computed styles in the vocabulary', () => {
  const cs = { display: 'inline-flex', flexDirection: 'column', flexWrap: 'wrap', rowGap: '24px', columnGap: 'normal', alignItems: 'normal', justifyContent: 'flex-end', gridTemplateColumns: 'none', paddingTop: '8px' };
  assert.deepEqual(['display', 'direction', 'wrap', 'gap', 'align', 'justify', 'padding'].map((k) => F.flexComputed(k, cs)), ['flex', 'column', 'wrap', 24, 'stretch', 'end', 8]);
  assert.equal(F.flexComputed('columns', { display: 'grid', gridTemplateColumns: '100px 100px minmax(0px, 1fr)' }), 3);
  assert.equal(F.flexComputed('display', { display: 'block' }), 'block');
});

test('gapShift folds a spacing change that is the same between every pair into the gap', () => {
  const snap = (ys) => new Map(ys.map(([id, y, h]) => [id, { flow: R(0, y, 100, h), rect: R(0, y, 100, h), parentScale: 1 }]));
  // A body's top margin applied in the old parent (24px apart), not in the new frame (20px apart).
  const before = snap([['t', 0, 50], ['b', 74, 100]]);
  const after = snap([['t', 0, 50], ['b', 70, 100]]);
  assert.equal(G.gapShift(['t', 'b'], before, after, { direction: 'column', gap: 20 }), 24);
  assert.equal(G.gapShift(['t', 'b'], before, before, { direction: 'column', gap: 20 }), null, 'unchanged');
  const three = snap([['a', 0, 10], ['b', 20, 10], ['c', 40, 10]]);
  const uneven = snap([['a', 0, 10], ['b', 16, 10], ['c', 40, 10]]);
  assert.equal(G.gapShift(['a', 'b', 'c'], three, uneven, { direction: 'column', gap: 10 }), null, 'uneven changes stay with the offsets');
});
