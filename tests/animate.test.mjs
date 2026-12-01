import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stub for renderSection() checks.
const attrName = (k) => `data-${String(k).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.children = [];
    this.props = new Map();
    this.style = {
      setProperty: (k, v) => this.props.set(k, String(v)),
      removeProperty: (k) => this.props.delete(k),
    };
    this.dataset = new Proxy({}, {
      set: (_, k, v) => { this.attrs.set(attrName(k), String(v)); return true; },
      get: (_, k) => this.attrs.get(attrName(k)),
    });
  }
  get className() { return this.attrs.get('class') || ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get classList() {
    const list = () => this.className.split(' ').filter(Boolean);
    return {
      contains: (c) => list().includes(c),
      add: (...c) => { this.className = [...new Set([...list(), ...c])].join(' '); },
      remove: (...c) => { this.className = list().filter((x) => !c.includes(x)).join(' '); },
    };
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  set textContent(v) { this.children = [String(v)]; }
  insertAdjacentHTML(_, html) { this.children.unshift({ raw: html }); }
}
for (const p of ['src', 'alt', 'title', 'srcdoc', 'decoding', 'preload']) {
  Object.defineProperty(El.prototype, p, { set(v) { this.attrs.set(p, String(v)); }, get() { return this.attrs.get(p); } });
}
for (const p of ['draggable', 'playsInline', 'muted', 'controls']) Object.defineProperty(El.prototype, p, { set() {} });
globalThis.document = { createElement: (tag) => new El(tag) };

const {
  animateOf,
  animateRunAt,
  isAutoAnimated,
  suggestAnimateGroup,
  setMorphFromPrevious,
  renderSection,
} = await import('../js/slides.js');

test('isAutoAnimated defaults to true and opts out only on animate: false', () => {
  assert.equal(isAutoAnimated({}), true);
  assert.equal(isAutoAnimated({ animate: undefined }), true);
  assert.equal(isAutoAnimated({ animate: true }), true);
  assert.equal(isAutoAnimated({ animate: 'scout' }), true);
  assert.equal(isAutoAnimated({ animate: false }), false);
});

test('animateOf validates group keys like deck.py', () => {
  assert.equal(animateOf({ animate: 'scout' }), 'scout');
  assert.equal(animateOf({ animate: 'a'.repeat(40) }), 'a'.repeat(40));
  for (const bad of ['', ' scout', 'scout ', 'a'.repeat(41), 'a\nb', 123, null, undefined]) {
    assert.equal(animateOf({ animate: bad }), null);
  }
});

test('animateRunAt computes contiguous stage indices and neighbour links', () => {
  const slides = [
    { id: 's0', title: 'Before' },
    { id: 's1', title: 'Stage 1', animate: 'scout' },
    { id: 's2', title: 'Stage 2', animate: 'scout' },
    { id: 's3', title: 'Stage 3', animate: 'scout' },
    { id: 's4', title: 'After' },
    { id: 's5', title: 'Reused', animate: 'scout' },
  ];
  assert.equal(animateRunAt(slides, 0), null);
  assert.deepEqual(animateRunAt(slides, 1), {
    group: 'scout', start: 1, end: 3, stage: 1, length: 3, linkedFromPrev: false, linkedToNext: true,
  });
  assert.deepEqual(animateRunAt(slides, 2), {
    group: 'scout', start: 1, end: 3, stage: 2, length: 3, linkedFromPrev: true, linkedToNext: true,
  });
  assert.deepEqual(animateRunAt(slides, 3), {
    group: 'scout', start: 1, end: 3, stage: 3, length: 3, linkedFromPrev: true, linkedToNext: false,
  });
  // Non-contiguous slide with the same name is its own 1-slide run.
  assert.deepEqual(animateRunAt(slides, 5), {
    group: 'scout', start: 5, end: 5, stage: 1, length: 1, linkedFromPrev: false, linkedToNext: false,
  });
});

test('setMorphFromPrevious links, extends, splits, and cleans up runs', () => {
  const slides = [
    { id: 's1', title: 'Everyone needs a scout' },
    { id: 's2', title: 'Scout mindset' },
    { id: 's3', title: 'Scout, not ostrich' },
  ];

  // Slide 0 cannot morph from previous.
  assert.equal(setMorphFromPrevious(slides, 0, true).changed, false);

  // Link slide 1 from slide 0: both receive a shared generated group key.
  const r1 = setMorphFromPrevious(slides, 1, true);
  assert.equal(r1.changed, true);
  assert.equal(slides[0].animate, r1.group);
  assert.equal(slides[1].animate, r1.group);
  assert.equal(slides[2].animate, undefined);

  // Extend to slide 2: inherits the existing group key.
  const r2 = setMorphFromPrevious(slides, 2, true);
  assert.equal(r2.changed, true);
  assert.equal(r2.group, r1.group);
  assert.equal(slides[2].animate, r1.group);

  // Unlink middle slide (index 1): slide 0 drops its dangling key; slides 1 & 2 stay linked under a fresh key.
  const r3 = setMorphFromPrevious(slides, 1, false);
  assert.equal(r3.changed, true);
  assert.equal(slides[0].animate, undefined);
  assert.ok(slides[1].animate && slides[1].animate !== r1.group);
  assert.equal(slides[2].animate, slides[1].animate);

  // Unlink slide 2 from slide 1 (now a 2-slide run): cleans up both.
  const r4 = setMorphFromPrevious(slides, 2, false);
  assert.equal(r4.changed, true);
  assert.equal(slides[1].animate, undefined);
  assert.equal(slides[2].animate, undefined);
});

test('suggestAnimateGroup avoids existing group names', () => {
  const slides = [
    { id: 'a', title: 'Scout', animate: 'scout' },
    { id: 'b', title: 'Scout' },
  ];
  assert.equal(suggestAnimateGroup(slides, 1), 'scout-2');
});

test('renderSection enables Magic Move with leaf decor data-ids by default and opts out on animate: false', () => {
  const grouped = renderSection({
    id: 'a1', kind: 'visual', title: 'Everyone needs a scout', sub: 'Sub', body: 'Body',
    notes: '', layout: 'center', themeRole: 'transition', animate: 'scout',
  }, { mode: 'present' });
  assert.equal(grouped.getAttribute('data-auto-animate'), '');
  assert.equal(grouped.getAttribute('data-auto-animate-id'), null);
  assert.equal(grouped.getAttribute('data-auto-animate-easing'), 'cubic-bezier(0.22, 1, 0.36, 1)');
  assert.equal(grouped.getAttribute('data-auto-animate-duration'), '0.75');
  const decor = grouped.children.find((c) => typeof c === 'object' && typeof c.raw === 'string');
  assert.ok(decor && !decor.raw.includes('<div class="theme-decor" data-id='));
  assert.ok(decor.raw.includes('<div class="theme-bg" data-id="decor-bg"></div>'));
  assert.ok(decor.raw.includes('<svg data-id="theme-mark" class="theme-mark'));
  assert.ok(decor.raw.includes('<div class="theme-grain is-dark" data-id="decor-grain-dark"></div>'));
  assert.ok(decor.raw.includes('<div class="theme-grain is-light" data-id="decor-grain-light"></div>'));
  const copy = grouped.children.find((c) => c.className === 'slide-copy');
  assert.equal(copy.children[0].getAttribute('data-id'), 'scout:title');
  assert.equal(copy.children[1].getAttribute('data-id'), 'scout:sub');
  assert.equal(copy.children[2].getAttribute('data-id'), 'scout:body');

  const def = renderSection({
    id: 'd1', kind: 'visual', title: 'Default', sub: 'Sub', notes: '', layout: 'center', themeRole: 'transition',
  }, { mode: 'present' });
  assert.equal(def.getAttribute('data-auto-animate'), '');
  const defDecor = def.children.find((c) => typeof c === 'object' && typeof c.raw === 'string');
  assert.ok(defDecor && defDecor.raw.includes('<div class="theme-bg" data-id="decor-bg"></div>'));
  assert.ok(defDecor.raw.includes('<svg data-id="theme-mark" class="theme-mark'));
  const defCopy = def.children.find((c) => c.className === 'slide-copy');
  assert.equal(defCopy.children[0].getAttribute('data-id'), null);
  assert.equal(defCopy.children[1].getAttribute('data-id'), null);

  const hidden = renderSection({
    id: 'h1', kind: 'visual', title: 'Hidden', sub: 'Sub', notes: '', layout: 'media-bleed', animate: 'scout',
    mediaSrc: 'assets/a.png',
  }, { mode: 'present' });
  const hiddenCopy = hidden.children.find((c) => c.className === 'slide-copy is-hidden');
  assert.equal(hiddenCopy.children[0].getAttribute('data-id'), null);
  assert.equal(hiddenCopy.children[1].getAttribute('data-id'), null);

  const cut = renderSection({
    id: 'c1', kind: 'visual', title: 'Cut', notes: '', layout: 'center', themeRole: 'transition', animate: false,
  }, { mode: 'present' });
  assert.equal(cut.getAttribute('data-auto-animate'), null);
  const cutDecor = cut.children.find((c) => typeof c === 'object' && typeof c.raw === 'string');
  assert.ok(cutDecor && !cutDecor.raw.includes('data-id='));
});
