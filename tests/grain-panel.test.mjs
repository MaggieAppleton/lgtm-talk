import test from 'node:test';
import assert from 'node:assert/strict';

import { runtime } from '../js/theme.js';
import { GrainPanel } from '../js/grain-panel.js';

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
      this.style = {};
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
    dispatchDoc: (type, event) => { for (const fn of docListeners.get(type) || []) fn(event); },
    restore: () => { globalThis.document = prevDoc; },
  };
}

function makeFakeStore(initialDeck) {
  const store = {
    deck: structuredClone(initialDeck),
    dirty: false,
    saves: 0,
    breaks: 0,
    keys: [],
    listeners: [],
    change(fn, opts = {}) {
      fn(this.deck);
      this.dirty = true;
      this.keys.push(opts.key ?? null);
      for (const l of this.listeners) l();
    },
    breakCoalescing() { this.breaks++; },
    save() { this.saves++; this.dirty = false; },
  };
  return store;
}

test('GrainPanel defaults to Light slides, dials live with coalescing, switches tabs, and resets per tab', () => {
  const dom = makeFakeDom();
  try {
    const store = makeFakeStore({ version: 2, title: 'T', slides: [] });
    const group = new dom.El('div');
    const trigger = new dom.El('button');
    const panel = new dom.El('div');
    panel.hidden = true;
    group.append(trigger, panel);

    const gp = new GrainPanel({ store, group, trigger, panel });
    store.listeners.push(() => gp.sync());
    gp.sync();

    assert.equal(gp.side, 'light');
    assert.equal(gp.isOpen, false);
    assert.equal(trigger.classList.contains('is-custom'), false);

    // Opening via trigger shows Light slides tab active, default values, and Reset hidden.
    trigger.dispatch('click');
    assert.equal(gp.isOpen, true);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(gp.reset.hidden, true);
    assert.equal(gp.tintLabelEl.textContent, 'Dark tint');
    assert.equal(gp.sliders.amount.value.textContent, '30%');
    assert.equal(gp.sliders.light.value.textContent, '10.8%');
    assert.equal(gp.sliders.scale.value.textContent, '100%');

    // Dragging Strength coalesces under one key and saves on commit (change).
    gp.sliders.amount.input.value = '48';
    gp.sliders.amount.input.dispatch('input');
    gp.sliders.amount.input.value = '55';
    gp.sliders.amount.input.dispatch('input');
    assert.deepEqual(store.keys.slice(-2), ['grain:light:amount', 'grain:light:amount']);
    assert.equal(store.saves, 0);
    gp.sliders.amount.input.dispatch('change');
    assert.equal(store.saves, 1);
    assert.equal(store.deck.theme.grain.light.amount, 55);
    assert.equal(trigger.classList.contains('is-custom'), true);
    assert.equal(gp.reset.hidden, false);

    // Selecting Multiply blend and Ink dark tint updates deck.theme.grain.light and saves.
    gp.blendButtons.querySelector('[data-blend="multiply"]').dispatch('click');
    gp.tintRow.querySelector('[data-slot="ink"]').dispatch('click');
    assert.deepEqual(store.deck.theme.grain, {
      light: { amount: 55, blend: 'multiply', tint: 'ink' },
    });

    // Switching to Dark slides changes tint label to Light tint and writes lightTint independently.
    gp.tabs.querySelector('[data-side="dark"]').dispatch('click');
    assert.equal(gp.side, 'dark');
    assert.equal(gp.tintLabelEl.textContent, 'Light tint');
    assert.equal(gp.reset.hidden, true);
    assert.equal(gp.sliders.amount.value.textContent, '30%');

    gp.sliders.light.input.value = '20';
    gp.sliders.light.input.dispatch('input');
    gp.sliders.light.input.dispatch('change');
    gp.tintRow.querySelector('[data-slot="a2"]').dispatch('click');
    assert.deepEqual(store.deck.theme.grain, {
      light: { amount: 55, blend: 'multiply', tint: 'ink' },
      dark: { light: 20, lightTint: 'a2' },
    });
    assert.equal(gp.reset.hidden, false);

    // On a 4-colour preset (stone), the missing a3 tint swatch is hidden and active colours reflect stone.
    store.deck.theme.preset = 'stone';
    gp.sync();
    const stone = runtime.resolveDeckTheme(store.deck.theme).palette;
    assert.equal(gp.tintRow.querySelector('[data-slot="a3"]').hidden, true);
    assert.equal(gp.tintRow.querySelector('[data-slot="a2"]').style.background, stone.a2);

    // Resetting Dark slides leaves Light slides and colour preset untouched.
    gp.reset.dispatch('click');
    assert.equal(store.deck.theme.preset, 'stone');
    assert.deepEqual(store.deck.theme.grain, {
      light: { amount: 55, blend: 'multiply', tint: 'ink' },
    });
    assert.equal(gp.reset.hidden, true);

    // Switching back to Light slides and resetting removes grain while keeping preset.
    gp.tabs.querySelector('[data-side="light"]').dispatch('click');
    gp.reset.dispatch('click');
    assert.deepEqual(store.deck.theme, { preset: 'stone' });
    assert.equal(trigger.classList.contains('is-custom'), false);

    // Escape closes the popover cleanly.
    let prevented = false;
    dom.dispatchDoc('keydown', { key: 'Escape', preventDefault: () => { prevented = true; }, stopPropagation: () => {} });
    assert.equal(prevented, true);
    assert.equal(gp.isOpen, false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  } finally {
    dom.restore();
  }
});
