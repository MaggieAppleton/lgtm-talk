// Lists and bullets (slice 6): the List panel, Detach text and the itemGap key. Run: node --test tests/*.test.mjs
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

const { STYLE_PROPS, nodeCss, materialize, isTreeSlide, findNode, walk } = await import('../js/tree.js');
const EI = await import('../js/element-inspector.js');
const { isListNode } = await import('../js/panels/list.js');
const { detachBody, isBoundBody, DETACH_CONFIRM } = await import('../js/commands/detach-text.js');
const { commands, runCommand } = await import('../js/commands.js');

function makeStore(slides) {
  const store = new EventTarget();
  store.deck = { slides };
  store.changes = [];
  store.history = [];
  store.find = (id) => store.deck.slides.find((s) => s.id === id);
  store.breakCoalescing = () => {};
  store.change = (fn, opts) => { store.history.push(structuredClone(store.deck)); fn(store.deck); store.changes.push(opts); return true; };
  store.undo = () => { store.deck = store.history.pop(); };
  return store;
}
function editTree(store, slideId, fn, opts) {
  return store.change((deck) => {
    const slide = deck.slides.find((s) => s.id === slideId);
    if (!isTreeSlide(slide)) materialize(slide);
    fn(slide.tree, slide);
  }, opts);
}

const listSlide = () => ({ id: 's1', kind: 'text', title: 'Hello', body: 'Lead\n\n- one *em*\n- two\n- three', notes: '' });

function mount(slide = listSlide(), ids = ['body'], extra = {}) {
  const store = makeStore([slide]);
  const root = new FakeEl('div');
  const ei = new EI.ElementInspector({ root, store, editTree, resolveSection: () => null, ...extra });
  ei.show({ slideId: slide.id, ids });
  const byKey = (key) => root.find((e) => e.attrs['data-key'] === key);
  return { store, root, ei, byKey, panels: () => ei.mounted.map((m) => m.panel.id), slide: () => store.find(slide.id) };
}
const type = (input, v) => { input.value = v; input.dispatch('change'); };
const styleOf = (slide, id) => findNode(slide.tree, id).node.style;

test('itemGap is a list key that sets --list-gap', () => {
  assert.deepEqual(STYLE_PROPS.itemGap, { group: 'list', type: 'number', range: [0, 200], places: 1 });
  assert.deepEqual(nodeCss({ itemGap: 12 }).decls, [['--list-gap', '12px']]);
});

test('detachBody turns a bound body into literal list nodes, keeping its id and style', () => {
  const slide = listSlide();
  slide.boxes = { body: { x: 8 } };
  materialize(slide);
  const frame = detachBody(slide.tree, slide);
  assert.equal(frame.id, 'body');
  assert.deepEqual([frame.type, frame.tag, frame.class, frame.style], ['frame', 'div', 'body', { x: 8 }]);
  assert.equal(frame.attrs['data-plain'], 'false');
  const [p, ul] = frame.children;
  assert.deepEqual([p.tag, p.html], ['p', 'Lead']);
  assert.equal(ul.tag, 'ul');
  assert.deepEqual(ul.children.map((li) => [li.tag, li.html]), [['li', 'one <em>em</em>'], ['li', 'two'], ['li', 'three']]);
  const ids = [];
  walk(slide.tree, (n) => ids.push(n.id));
  assert.equal(new Set(ids).size, ids.length, 'ids stay unique');
  assert.equal(detachBody(slide.tree, slide), null, 'a detached body is not bound any more');
});

test('detachBody leaves anything but a bound body alone', () => {
  const slide = listSlide();
  materialize(slide);
  assert.equal(detachBody(slide.tree, slide, 'title'), null);
  const empty = { ...listSlide(), body: '  ' };
  materialize(empty);
  assert.equal(detachBody(empty.tree, empty), null);
});

test('List panel shows on a body, a list and an item, and writes canonical bullet values', () => {
  const m = mount();
  assert.ok(m.panels().includes('list'));
  assert.ok(!mount(listSlide(), ['title']).panels().includes('list'));
  type(m.byKey('bulletSize'), '87');
  type(m.byKey('bulletIndent'), '1.234');
  type(m.byKey('itemGap'), '500');
  assert.deepEqual(styleOf(m.slide(), 'body'), { bulletSize: 87, bulletIndent: 1.23, itemGap: 200 });
  assert.equal(m.store.changes.length, 3);
  const swatch = m.root.find((e) => e.attrs['data-base'] === 'a2');
  swatch.click();
  assert.equal(styleOf(m.slide(), 'body').bulletColor, 'a2');
  type(m.byKey('bulletSize'), '');
  assert.equal(styleOf(m.slide(), 'body').bulletSize, undefined);
});

test('isListNode: bound body, ul/ol frames, detached body frames and items', () => {
  assert.ok(isListNode({ type: 'text', slot: 'body' }));
  assert.ok(!isListNode({ type: 'text', slot: 'body', tag: 'div' }), 'scene slots are not list bodies');
  assert.ok(isListNode({ type: 'frame', tag: 'ul' }));
  assert.ok(isListNode({ type: 'frame', tag: 'div', class: 'body' }));
  assert.ok(isListNode({ type: 'text', tag: 'li', html: 'x' }));
  assert.ok(!isListNode({ type: 'frame', tag: 'div' }));
});

test('on a list node, item gap writes the list gap; on an item it hides', () => {
  const slide = listSlide();
  materialize(slide);
  detachBody(slide.tree, slide);
  const m = mount(slide, ['list']);
  assert.ok(m.panels().includes('list'));
  assert.equal(m.byKey('itemGap').attrs['data-alt-key'], 'gap');
  type(m.byKey('itemGap'), '24');
  assert.deepEqual(styleOf(m.slide(), 'list'), { gap: 24 });
  const item = mount(m.slide(), ['item']);
  type(item.byKey('bulletSize'), '120');
  assert.deepEqual(styleOf(item.slide(), 'item'), { bulletSize: 120, bulletIndent: 1.45 });
  const gapRow = item.root.find((e) => e.className === 'ei-row' && e.textContent.startsWith('Item gap'));
  assert.equal(gapRow.hidden, true);
});

test('Detach text asks first, is one undo step, and undo restores the binding', () => {
  assert.ok(commands.has('detach-text'));
  const store = makeStore([listSlide()]);
  const selection = { ids: ['body'], set(slideId, ids) { this.ids = ids; } };
  const asked = [];
  const ctx = (answer) => {
    const slide = store.find('s1');
    return { store, slide, tree: slide.tree || (materialize(structuredClone(slide))), selection, confirm: (q) => { asked.push(q); return answer; } };
  };
  assert.equal(runCommand('detach-text', ctx(false)), true);
  assert.equal(store.changes.length, 0, 'declining changes nothing');
  assert.equal(asked[0], DETACH_CONFIRM);
  runCommand('detach-text', ctx(true));
  assert.equal(store.changes.length, 1);
  const body = findNode(store.find('s1').tree, 'body').node;
  assert.equal(body.type, 'frame');
  assert.deepEqual(selection.ids, ['body']);
  store.undo();
  assert.equal(store.find('s1').tree, undefined, 'undo returns the unconverted, bound slide');
  assert.equal(isBoundBody(findNode(materialize(store.find('s1')), 'body').node), true);
});

test('Detach text shows only for a single bound body', () => {
  const m = mount(listSlide(), ['body'], { hasCommand: (n) => n === 'detach-text' });
  const row = m.root.find((e) => e.className === 'ei-list-detach');
  assert.equal(row.hidden, false);
  const slide = listSlide();
  materialize(slide);
  detachBody(slide.tree, slide);
  const d = mount(slide, ['body'], { hasCommand: (n) => n === 'detach-text' });
  assert.equal(d.root.find((e) => e.className === 'ei-list-detach').hidden, true);
});

test('a star bigger than its indent widens the indent so it never touches the text', () => {
  const m = mount();
  const size = m.byKey('bulletSize');
  size.value = '160'; size.dispatch('change');
  assert.deepEqual(styleOf(m.slide(), 'body'), { bulletSize: 160, bulletIndent: 1.85 });
  m.ei.refresh();
  size.value = '80'; size.dispatch('change');
  assert.deepEqual(styleOf(m.slide(), 'body'), { bulletSize: 80, bulletIndent: 1.85 }, 'a smaller star leaves the indent');
  assert.equal(m.store.changes.length, 2, 'one undo step each');
});
