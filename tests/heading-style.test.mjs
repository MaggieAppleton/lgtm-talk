import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bodyFontOf,
  bodyStyleOf,
  bodyStyleVars,
  deckTypeVars,
  fitBodyWeight,
  fitHeadingWeight,
  fitSubWeight,
  headingStyleOf,
  headingStyleVars,
  patchBodyStyle,
  patchHeadingStyle,
  patchSubStyle,
  setBodyFace,
  setHeadingFace,
  setSubFace,
  styleAttrs,
  subFontOf,
  subStyleOf,
  subStyleVars,
} from '../js/slides.js';
import { HeadingTypePanel } from '../js/heading-type.js';

test('weights fit each face', () => {
  assert.equal(fitHeadingWeight('lyon', 500), 400); // tie goes lighter
  assert.equal(fitHeadingWeight('lyon', 650), 600);
  assert.equal(fitHeadingWeight('lyon', 800), 700);
  assert.equal(fitHeadingWeight('family', 600), 500);
  assert.equal(fitHeadingWeight('family', 850), 800);
  assert.equal(fitHeadingWeight('family', 100), 300);
  assert.equal(fitHeadingWeight('allo', 200), 300);
  assert.equal(fitHeadingWeight('allo', 654), 650);
});

test('patching drops face defaults, clamps and rounds', () => {
  const deck = { headingFont: 'lyon' };
  patchHeadingStyle(deck, { weight: 700, size: 72.04, tracking: -0.0301, leading: 1.05 });
  assert.deepEqual(deck.headingStyle, { weight: 700, size: 72, tracking: -0.03 });
  patchHeadingStyle(deck, { size: 200, tracking: null });
  assert.deepEqual(deck.headingStyle, { weight: 700, size: 110 });
  patchHeadingStyle(deck, { weight: 400, size: 60 });
  assert.equal('headingStyle' in deck, false);
  patchHeadingStyle(deck, { weight: 'bold', colour: 'red' });
  assert.equal('headingStyle' in deck, false);
});

test('switching faces keeps style the new face can show', () => {
  const deck = { headingStyle: { weight: 500, size: 72 } };
  setHeadingFace(deck, 'family');
  assert.deepEqual(deck, { headingFont: 'family', headingStyle: { weight: 500, size: 72 } });
  setHeadingFace(deck, 'lyon');
  assert.deepEqual(deck, { headingFont: 'lyon', headingStyle: { size: 72 } }); // 500 → 400, Lyon's default
  patchHeadingStyle(deck, { weight: 900, tracking: -0.012 });
  setHeadingFace(deck, 'allo');
  assert.deepEqual(deck, { headingStyle: { weight: 900, size: 72 } }); // -0.012 is Allo's own tracking
});

test('only valid values become custom properties', () => {
  const bad = { headingStyle: { weight: 650.5, size: '72px', tracking: Infinity, leading: true, extra: 1 } };
  assert.deepEqual(headingStyleOf(bad), {});
  assert.deepEqual(headingStyleVars(bad), []);
  assert.deepEqual(headingStyleVars({ headingStyle: { leading: 1.1, weight: 700, tracking: -0.0125, size: 48.25 } }), [
    ['--heading-weight', '700'], ['--heading-content-size', '48.3px'], ['--heading-tracking', '-0.012em'],
    ['--heading-content-leading', '1.1'], ['--heading-title-leading', '1.1'],
  ]);
});

test('per-slide styleAttrs emits valid title and body font overrides', () => {
  assert.deepEqual(styleAttrs({ kind: 'visual', style: { titleFont: 'allo', bodyFont: 'family' } }), [
    ['data-title-font', 'allo'],
    ['data-body-font', 'family'],
  ]);
  // Dividers take titleFont only, never bodyFont.
  assert.deepEqual(styleAttrs({ kind: 'divider', style: { titleFont: 'lyon', bodyFont: 'family' } }), [
    ['data-title-font', 'lyon'],
  ]);
  // Invalid values or absent style emit nothing.
  assert.deepEqual(styleAttrs({ kind: 'text', style: { titleFont: 'comic', bodyFont: '' } }), []);
  assert.deepEqual(styleAttrs({ kind: 'text' }), []);
});

test('sub and body typography helpers patch, switch faces, and emit vars', () => {
  assert.equal(subFontOf({}), 'allo');
  assert.equal(subFontOf({ subFont: 'lyon' }), 'lyon');
  assert.equal(subFontOf({ subFont: 'invalid' }), 'allo');
  assert.equal(bodyFontOf({}), 'allo');
  assert.equal(bodyFontOf({ bodyFont: 'family' }), 'family');

  assert.equal(fitSubWeight('allo', 150), 200);
  assert.equal(fitSubWeight('allo', 454), 450);
  assert.equal(fitSubWeight('lyon', 500), 400);
  assert.equal(fitBodyWeight('family', 600), 500);

  const deck = {};
  patchSubStyle(deck, { weight: 600, size: 28.04, tracking: 0.02, leading: 1.38 });
  assert.deepEqual(deck.subStyle, { weight: 600, size: 28, tracking: 0.02 });
  setSubFace(deck, 'lyon');
  assert.deepEqual(deck, { subFont: 'lyon', subStyle: { weight: 600, size: 28, tracking: 0.02 } });
  patchSubStyle(deck, { size: 99, tracking: 0, weight: 400 });
  assert.deepEqual(deck.subStyle, { size: 72 });
  setSubFace(deck, 'allo');
  assert.equal('subFont' in deck, false);
  assert.deepEqual(deck.subStyle, { size: 72 });
  patchSubStyle(deck, { size: 24 });
  assert.equal('subStyle' in deck, false);

  patchBodyStyle(deck, { weight: 500, size: 20, tracking: -0.01, leading: 1.5 });
  setBodyFace(deck, 'family');
  assert.deepEqual(deck, { bodyFont: 'family', bodyStyle: { weight: 500, size: 20, tracking: -0.01, leading: 1.5 } });
  setBodyFace(deck, 'lyon');
  // 500 fits to 400 (Lyon's default) and is dropped.
  assert.deepEqual(deck, { bodyFont: 'lyon', bodyStyle: { size: 20, tracking: -0.01, leading: 1.5 } });
  patchBodyStyle(deck, { size: 80 });
  assert.equal(deck.bodyStyle.size, 56);

  assert.deepEqual(subStyleOf({ subStyle: { weight: 400.5, size: 80, leading: true } }), {});
  assert.deepEqual(bodyStyleOf({ bodyStyle: { size: 60, tracking: '0.02em' } }), {});
  assert.deepEqual(
    subStyleVars({ subStyle: { weight: 600, size: 28.25, tracking: 0.015, leading: 1.5 } }),
    [
      ['--sub-weight', '600'], ['--byline-weight', '600'],
      ['--sub-size', '28.3px'], ['--sub-tracking', '0.015em'], ['--sub-leading', '1.5'],
    ],
  );
  assert.deepEqual(
    bodyStyleVars({ bodyStyle: { weight: 500, size: 20.5, tracking: -0.01, leading: 1.6 } }),
    [
      ['--body-weight', '500'], ['--body-size', '20.5px'], ['--body-tracking', '-0.01em'], ['--body-leading', '1.6'],
    ],
  );
  assert.deepEqual(
    deckTypeVars({ headingStyle: { size: 70 }, subStyle: { size: 28 }, bodyStyle: { size: 20 } }),
    [['--heading-content-size', '70px'], ['--sub-size', '28px'], ['--body-size', '20px']],
  );
});

// Minimal DOM stub for exercising HeadingTypePanel tab switching, controls and reset.
function makeFakeDom() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attrs = {};
      this.dataset = {};
      this.listeners = new Map();
      this.hidden = false;
      this.value = '';
      this.textContent = '';
      this.tabIndex = 0;
      this.min = '';
      this.max = '';
      this.step = '';
      this.title = '';
      this._classes = new Set();
      this.classList = {
        add: (c) => this._classes.add(c),
        remove: (c) => this._classes.delete(c),
        toggle: (c, force) => (force ? this._classes.add(c) : this._classes.delete(c)),
        contains: (c) => this._classes.has(c),
      };
    }
    set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get className() { return [...this._classes].join(' '); }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = String(v);
      }
      if (k === 'min' || k === 'max' || k === 'step') this[k] = String(v);
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, event = {}) {
      for (const fn of this.listeners.get(type) || []) fn(event);
    }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') this.textContent += n;
        else if (n) this.children.push(n);
      }
    }
    replaceChildren(...nodes) {
      this.children = [];
      this.textContent = '';
      this.append(...nodes);
    }
    contains(target) {
      if (target === this) return true;
      return this.children.some((c) => c.contains?.(target));
    }
    querySelector(sel) {
      const m = sel.match(/^\[data-([\w-]+)="([^"]*)"\]$/);
      if (!m) return null;
      const key = `data-${m[1]}`;
      for (const c of this.children) {
        if (c.attrs?.[key] === m[2]) return c;
        const found = c.querySelector?.(sel);
        if (found) return found;
      }
      return null;
    }
    focus() { this._focused = true; }
  }
  const docListeners = new Map();
  const prevDoc = globalThis.document;
  globalThis.document = {
    activeElement: null,
    createElement: (tag) => new El(tag),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };
  return {
    El,
    restore() { globalThis.document = prevDoc; },
  };
}

test('HeadingTypePanel manages Heading, Subheading, and Body tabs and resets per role', () => {
  const dom = makeFakeDom();
  try {
    const deck = { version: 2, title: 'T', slides: [] };
    let panel;
    const store = {
      deck,
      breakCoalescing() {},
      change(fn) {
        fn(deck);
        panel.sync();
      },
    };
    const group = new dom.El('div');
    const trigger = new dom.El('button');
    const panelEl = new dom.El('div');
    panelEl.hidden = true;
    group.append(trigger, panelEl);

    panel = new HeadingTypePanel({ store, group, trigger, panel: panelEl });
    panel.sync();
    assert.equal(trigger.classList.contains('is-custom'), false);
    assert.equal(trigger.dataset.tip, 'Deck typography');

    panel.open();
    assert.equal(panel.isOpen, true);
    assert.equal(panel.role, 'heading');
    assert.equal(panel.sliders.size.input.max, '110');
    assert.equal(panel.reset.hidden, true);

    // Switch to Subheading tab, change font to Lyon and size to 30px.
    panel.selectRole('sub');
    assert.equal(panel.sliders.size.input.min, '14');
    assert.equal(panel.sliders.size.input.max, '72');
    panel.fontButtons.querySelector('[data-font="lyon"]').dispatch('click');
    assert.equal(deck.subFont, 'lyon');
    assert.ok(panel.weightButtons, 'Lyon uses discrete weight buttons');
    panel.sliders.size.input.value = '30';
    panel.sliders.size.input.dispatch('input');
    assert.deepEqual(deck.subStyle, { size: 30 });
    assert.equal(trigger.classList.contains('is-custom'), true);
    assert.equal(trigger.dataset.tip, 'Deck typography (tuned)');
    assert.equal(panel.tabs.querySelector('[data-role="sub"]').classList.contains('is-custom'), true);
    assert.equal(panel.tabs.querySelector('[data-role="body"]').classList.contains('is-custom'), false);
    assert.equal(panel.reset.hidden, false);

    // Switch to Body tab, set Family and leading 1.6.
    panel.selectRole('body');
    assert.equal(panel.sliders.size.input.max, '56');
    panel.fontButtons.querySelector('[data-font="family"]').dispatch('click');
    panel.sliders.leading.input.value = '1.6';
    panel.sliders.leading.input.dispatch('input');
    assert.equal(deck.bodyFont, 'family');
    assert.deepEqual(deck.bodyStyle, { leading: 1.6 });
    assert.equal(panel.tabs.querySelector('[data-role="body"]').classList.contains('is-custom'), true);

    // Resetting Body clears only Body, leaving Subheading intact.
    panel.reset.dispatch('click');
    assert.equal('bodyFont' in deck, false);
    assert.equal('bodyStyle' in deck, false);
    assert.equal(deck.subFont, 'lyon');
    assert.deepEqual(deck.subStyle, { size: 30 });
    assert.equal(panel.reset.hidden, true);
    assert.equal(trigger.classList.contains('is-custom'), true);

    // Resetting Subheading clears trigger custom indicator.
    panel.selectRole('sub');
    panel.reset.dispatch('click');
    assert.equal('subFont' in deck, false);
    assert.equal('subStyle' in deck, false);
    assert.equal(trigger.classList.contains('is-custom'), false);
    assert.equal(trigger.dataset.tip, 'Deck typography');
  } finally {
    dom.restore();
  }
});
