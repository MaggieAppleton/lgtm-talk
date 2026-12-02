// Element inspector (slice 4): registry, shared values, canonical writes, and every panel driven through a fake DOM.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

// --- a small fake DOM: enough for h(), controls and events ----------------------------------------------------------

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
      toggle: (c, on) => (on ? self.classList.add(c) : self.classList.remove(c)),
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'value') this.value = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; }
  append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } k.parentElement = this; this.children.push(k); } }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((c) => c !== this); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  get dataset() {
    const out = {};
    for (const [k, v] of Object.entries(this.attrs)) if (k.startsWith('data-')) out[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    return out;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatch(type, init = {}) { for (const fn of this.listeners[type] || []) fn({ type, target: this, currentTarget: this, preventDefault() {}, ...init }); }
  click() { this.dispatch('click'); }
  blur() {}
  closest() { return null; }
  querySelector() { return null; }
  // Test helpers.
  all(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) c.all(pred, out); return out; }
  find(pred) { return this.all(pred)[0] || null; }
}
globalThis.document = { createElement: (t) => new FakeEl(t), activeElement: null };

const { STYLE_PROPS, deriveTree, materialize, isTreeSlide, findNode } = await import('../js/tree.js');
const EI = await import('../js/element-inspector.js');
await EI.loadPanels('./panels/');
const { cssText } = await import('../js/panels/css.js');

// --- a fake store and editTree (same contract as js/edit.js) -------------------------------------------------------

function makeStore(slides) {
  const store = new EventTarget();
  store.deck = { slides };
  store.changes = [];
  store.find = (id) => store.deck.slides.find((s) => s.id === id);
  store.breakCoalescing = () => {};
  store.change = (fn, opts) => { fn(store.deck); store.changes.push(opts); return true; };
  return store;
}
function editTree(store, slideId, fn, opts) {
  return store.change((deck) => {
    const slide = deck.slides.find((s) => s.id === slideId);
    if (!isTreeSlide(slide)) materialize(slide);
    fn(slide.tree, slide);
  }, opts);
}

const textSlide = () => ({ id: 's1', kind: 'text', title: 'Hello', sub: 'There', body: '- one\n- two', mediaSrc: 'assets/a.png' });

function mount(slide = textSlide(), ids = ['title']) {
  const store = makeStore([slide]);
  const root = new FakeEl('div');
  const ei = new EI.ElementInspector({ root, store, editTree, resolveSection: () => null });
  ei.show({ slideId: slide.id, ids });
  const panels = () => ei.mounted.map((m) => m.panel.id);
  const byKey = (key) => root.find((e) => e.attrs['data-key'] === key);
  const resync = () => ei.refresh();
  return { store, root, ei, panels, byKey, resync, slide: () => store.find(slide.id) };
}
const styleOf = (slide, id) => (id === 'mark' ? slide.tree.mark?.style : findNode(slide.tree, id).node.style);
const type = (input, v) => { input.value = v; input.dispatch('change'); };
const choose = (select, v) => { select.value = v; select.dispatch('change'); };
const chip = (group, label) => group.find((b) => b.tagName === 'BUTTON' && b.textContent === label);

// --- registry and pure helpers ------------------------------------------------------------------------------------

test('built-in panels register in order and later slices add panels without editing the inspector', () => {
  const ids = EI.registeredPanels().map((p) => p.id);
  assert.deepEqual(ids.filter((id) => ['layout', 'type', 'fill', 'image', 'effects', 'css'].includes(id)), ['layout', 'type', 'fill', 'image', 'effects', 'css']);
  EI.registerPanel({ id: 'test-flex', title: 'Flex', order: 20, applies: (c) => c.primary.type === 'frame', render: () => new FakeEl('div') });
  const { panels } = mount(textSlide(), ['copy']);
  assert.equal(panels()[1], 'test-flex');
  EI.registerPanel({ id: 'test-flex', title: 'Flex', order: 20, applies: () => false, render: () => new FakeEl('div') });
  assert.ok(!mount(textSlide(), ['copy']).panels().includes('test-flex'), 'registering the same id replaces it');
  assert.equal(EI.PANEL_FILES.includes('flex') && EI.PANEL_FILES.includes('list'), true);
});

test('sharedValue: unset, shared, mixed', () => {
  assert.equal(EI.sharedValue([{}, {}], 'x'), undefined);
  assert.equal(EI.sharedValue([{ x: 4 }, { x: 4 }], 'x'), 4);
  assert.equal(EI.sharedValue([{ x: 4 }, {}], 'x'), EI.MIXED);
  assert.equal(EI.sharedValue([{ shadow: { x: 1 } }, { shadow: { x: 1 } }], 'shadow').x, 1);
});

test('colour tokens: split, join and label', () => {
  assert.deepEqual(EI.splitColour('a1/40'), { base: 'a1', alpha: 40 });
  assert.equal(EI.joinColour('fg', 100), 'fg');
  assert.equal(EI.colourLabel('a2/30'), 'Accent 2 30%');
  assert.equal(EI.colourLabel('bg'), 'Ground');
});

test('path and labels follow the tree', () => {
  const tree = deriveTree(textSlide());
  assert.deepEqual(EI.pathOf(tree, 'title').map(EI.nodeLabel), ['Column', 'Title']);
  assert.deepEqual(EI.pathOf(tree, 'mark').map(EI.nodeLabel), ['Star']);
});

test('patchSelection writes canonical values to nodes and the star', () => {
  const slide = textSlide();
  materialize(slide);
  EI.patchSelection(slide.tree, ['title', 'mark'], { x: 0, y: 12.345, fontSize: 25, rotate: 0, color: '#fff' });
  assert.deepEqual(styleOf(slide, 'title'), { y: 12.3, fontSize: 24 });
  assert.deepEqual(styleOf(slide, 'mark'), { y: 12.3, fontSize: 24 });
  EI.patchSelection(slide.tree, ['title', 'mark'], { y: null, fontSize: null });
  assert.equal(styleOf(slide, 'title'), undefined);
  assert.equal(slide.tree.mark, undefined);
});

// --- panels per element type -----------------------------------------------------------------------------------------

test('text, image and star each get their panels', () => {
  assert.deepEqual(mount(textSlide(), ['title']).panels().filter((p) => !p.startsWith('test-')), ['layout', 'type', 'fill', 'effects', 'css']);
  assert.deepEqual(mount(textSlide(), ['media']).panels().filter((p) => !p.startsWith('test-')), ['layout', 'type', 'fill', 'image', 'effects', 'css']);
  assert.deepEqual(mount(textSlide(), ['mark']).panels().filter((p) => !p.startsWith('test-')), ['layout', 'star', 'css']);
});

test('every non-flex, non-list STYLE_PROPS key has a control', () => {
  const seen = new Set();
  for (const ids of [['title'], ['media']]) {
    const { root } = mount(textSlide(), ids);
    for (const el of root.all((e) => e.attrs['data-key'])) { seen.add(el.attrs['data-key']); if (el.attrs['data-alt-key']) seen.add(el.attrs['data-alt-key']); }
  }
  const want = Object.entries(STYLE_PROPS).filter(([, s]) => s.group !== 'flex' && s.group !== 'list').map(([k]) => k);
  assert.deepEqual(want.filter((k) => !seen.has(k)), []);
});

test('Layout panel: offset, size, rotation and position write canonical values in one undo step each', () => {
  const m = mount();
  type(m.byKey('x'), '12.36');
  assert.deepEqual(styleOf(m.slide(), 'title'), { x: 12.4 });
  assert.equal(m.store.changes.length, 1, 'materialize and edit are one change');
  type(m.byKey('w'), '9999');
  assert.equal(styleOf(m.slide(), 'title').w, 2560);
  type(m.byKey('rotate'), '15');
  type(m.byKey('x'), '');
  assert.deepEqual(styleOf(m.slide(), 'title'), { w: 2560, rotate: 15 });
  m.resync();
  chip(m.byKey('position'), 'Absolute').click();
  m.resync();
  assert.equal(styleOf(m.slide(), 'title').position, 'absolute');
  assert.equal(m.byKey('x').attrs['data-alt-key'], 'left');
  type(m.byKey('x'), '40');
  assert.equal(styleOf(m.slide(), 'title').left, 40, 'X writes left when absolute');
  assert.equal(styleOf(m.slide(), 'title').x, undefined);
});

test('Layout panel: arrow keys step and coalesce under one key', () => {
  const m = mount();
  const x = m.byKey('x');
  x.dispatch('keydown', { key: 'ArrowUp', shiftKey: false });
  m.resync();
  x.dispatch('keydown', { key: 'ArrowUp', shiftKey: true });
  assert.equal(styleOf(m.slide(), 'title').x, 11);
  const keys = m.store.changes.map((c) => c.key);
  assert.equal(keys[0], keys[1]);
  assert.match(keys[0], /^node:s1:title:x-step$/);
});

test('Typography panel: font, size from roles and scale, weight, align and colour tokens', () => {
  const m = mount();
  chip(m.byKey('font'), 'Lyon').click();
  choose(m.byKey('fontSize'), 'heading');
  choose(m.byKey('fontWeight'), '650');
  type(m.byKey('lineHeight'), '1.234');
  type(m.byKey('tracking'), '-0.02');
  chip(m.byKey('textAlign'), 'Center').click();
  chip(m.byKey('textWrap'), 'Balance').click();
  const colour = m.byKey('color');
  m.resync();
  const strip = m.root.find((e) => e.classList.contains('ei-colour-strip') && e.find((b) => b.attrs['data-base']) && e.parentElement.children[0].find((x) => x === colour));
  strip.find((b) => b.attrs['data-base'] === 'a1').click();
  m.resync();
  choose(strip.find((e) => e.classList.contains('ei-alpha')), '40');
  assert.deepEqual(styleOf(m.slide(), 'title'), {
    font: 'lyon', fontSize: 'heading', fontWeight: 650, lineHeight: 1.23, tracking: -0.02, textAlign: 'center', textWrap: 'balance', color: 'a1/40',
  });
  choose(m.byKey('fontSize'), '72');
  assert.equal(styleOf(m.slide(), 'title').fontSize, 72);
  m.resync();
  assert.equal(m.byKey('fontSize').value, '72');
  assert.ok(m.byKey('color').classList.contains('is-set'));
  assert.equal(m.byKey('color').textContent, 'Accent 1 40%');
});

test('Fill panel: background, hairline border, border colour, radius and shadow presets or custom', () => {
  const m = mount(textSlide(), ['media']);
  const fillStrip = m.root.all((e) => e.classList.contains('ei-colour-strip'))[1];
  fillStrip.find((b) => b.attrs['data-base'] === 'paper').click();
  choose(m.byKey('borderWidth'), 'hairline');
  choose(m.byKey('borderStyle'), 'dashed');
  choose(m.byKey('borderSides'), 'bottom');
  type(m.byKey('radius'), '12');
  m.resync();
  chip(m.byKey('shadow'), 'Lifted').click();
  let st = styleOf(m.slide(), 'media');
  assert.deepEqual(st, { background: 'paper', borderWidth: 'hairline', borderStyle: 'dashed', borderSides: 'bottom', radius: 12, shadow: 'lifted' });
  m.resync();
  chip(m.byKey('shadow'), 'Custom').click();
  m.resync();
  assert.deepEqual(styleOf(m.slide(), 'media').shadow, { x: 0, y: 4, blur: 16, spread: 0, color: 'fg/20' });
  const blur = m.root.find((e) => e.attrs['aria-label'] === 'Shadow blur');
  type(blur, '500');
  st = styleOf(m.slide(), 'media');
  assert.equal(st.shadow.blur, 200, 'custom shadow parts clamp');
  chip(m.byKey('fit'), 'Cover').click();
  choose(m.byKey('focus'), 'top-left');
  assert.equal(styleOf(m.slide(), 'media').fit, 'cover');
  assert.equal(styleOf(m.slide(), 'media').focus, 'top-left');
  assert.match(cssText(findNode(m.slide().tree, 'media').node), /image or video[\s\S]*border-width: 0 0 0\.5px/);
});

test('Effects panel: opacity, blur, blend and Hide', () => {
  const m = mount();
  type(m.byKey('opacity'), '55');
  type(m.byKey('blur'), '3');
  choose(m.byKey('blend'), 'multiply');
  m.resync();
  const hide = m.root.find((e) => e.classList.contains('ei-toggle') && e.attrs['aria-label'] === 'Hide');
  hide.click();
  assert.deepEqual(styleOf(m.slide(), 'title'), { display: 'none', opacity: 55, blur: 3, blend: 'multiply' });
  m.resync();
  assert.equal(hide.getAttribute('aria-pressed'), 'true');
  hide.click();
  assert.equal(styleOf(m.slide(), 'title').display, undefined);
});

test('Star: layout and colour write tree.mark.style', () => {
  const m = mount(textSlide(), ['mark']);
  type(m.byKey('scale'), '1.5');
  type(m.byKey('rotate'), '20');
  m.root.find((e) => e.attrs['data-base'] === 'a2').click();
  assert.deepEqual(m.slide().tree.mark.style, { scale: 1.5, rotate: 20, color: 'a2' });
});

test('multi-select shows Mixed and writes every node', () => {
  const slide = textSlide();
  materialize(slide);
  findNode(slide.tree, 'title').node.style = { fontSize: 48, x: 4 };
  findNode(slide.tree, 'sub').node.style = { fontSize: 24, x: 4 };
  const m = mount(slide, ['title', 'sub']);
  assert.equal(m.byKey('fontSize').value, '__mixed');
  assert.equal(m.byKey('x').value, '4');
  assert.equal(m.byKey('lineHeight').placeholder, '');
  assert.ok(!m.panels().includes('css'), 'CSS shows for one element');
  choose(m.byKey('fontSize'), 'body');
  assert.equal(styleOf(m.slide(), 'title').fontSize, 'body');
  assert.equal(styleOf(m.slide(), 'sub').fontSize, 'body');
  assert.match(m.store.changes.at(-1).detail.source, /inspector/);
});

test('per-property reset, Reset element and Reset to layout', () => {
  const m = mount();
  choose(m.byKey('fontWeight'), '700');
  type(m.byKey('opacity'), '50');
  m.resync();
  const sizeRow = m.byKey('fontWeight').parentElement.parentElement.parentElement;
  assert.ok(sizeRow.classList.contains('is-set'));
  sizeRow.find((e) => e.classList.contains('ei-reset')).click();
  assert.deepEqual(styleOf(m.slide(), 'title'), { opacity: 50 });
  m.resync();
  assert.equal(m.ei.resetNodeBtn.disabled, false);
  m.ei.resetNode();
  assert.equal(styleOf(m.slide(), 'title'), undefined);
  m.resync();
  assert.equal(m.ei.resetLayoutBtn.hidden, false);
  m.ei.resetLayout();
  assert.equal(m.slide().tree, undefined);
});

test('unset values read as computed, set values as themselves', () => {
  const m = mount();
  m.ei.ctx.computedValue = () => 33;
  const fake = { ...m.ei.ctx, computedValue: (k) => ({ fontSize: 60, x: 0, opacity: 100 })[k] };
  for (const c of m.ei.mounted.flatMap((x) => x.controls)) c.sync(fake);
  assert.equal(m.byKey('x').placeholder, '0');
  assert.equal(m.byKey('opacity').placeholder, '100');
  assert.equal(m.byKey('fontSize').children[0].textContent, 'Auto (60)');
  assert.equal(EI.computedValue('lineHeight', {}, { fontSize: '20px', lineHeight: '30px' }), 1.5);
  assert.equal(EI.computedValue('tracking', {}, { fontSize: '20px', letterSpacing: '-0.4px' }), -0.02);
  assert.equal(EI.computedValue('font', {}, { fontSize: '20px', fontFamily: '"Lyon Text", Georgia' }), 'lyon');
  assert.equal(EI.computedValue('rotate', {}, { fontSize: '20px', rotate: '15deg' }), 15);
});

test('CSS panel text lists authored css, then geometry vars and declarations', () => {
  const text = cssText({ type: 'text', css: 'margin: 0', style: { x: 10, fontSize: 'body', borderWidth: 'hairline' } });
  assert.equal(text, [
    '/* class: has-box */', 'margin: 0;', '--box-x: 10px;', 'font-size: var(--body-size);',
    'border-width: 0.5px;', 'border-style: solid;', 'border-color: color-mix(in srgb, var(--slide-fg) 20%, transparent);',
  ].join('\n'));
});
