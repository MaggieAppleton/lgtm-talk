// Grain popover: independent grain controls for light slides (.on-light) and dark slides (.on-dark),
// beside the colour scheme pill. Values live in deck.theme.grain (see js/theme-runtime.js); editor.js
// applies them live with runtime.applyDeckTheme(), so the canvas updates without repainting slides.

import { runtime } from './theme.js';

const { SLOT_LABELS } = runtime;

const SIDES = [
  { key: 'light', label: 'Light slides', tintKey: 'tint', tintLabel: 'Dark tint' },
  { key: 'dark', label: 'Dark slides', tintKey: 'lightTint', tintLabel: 'Light tint' },
];
const SIDE_BY_KEY = Object.fromEntries(SIDES.map((s) => [s.key, s]));

const BLENDS = [
  ['soft-light', 'Soft light'],
  ['multiply', 'Multiply'],
  ['normal', 'Normal'],
];

// Tint swatch order: dark-to-light so Ink and Accents sit first for quick picking.
const TINT_ORDER = ['ink', 'a1', 'a2', 'a3', 'paper'];

const SLIDERS = [
  { key: 'amount', label: 'Strength', min: 0, max: 100, step: 1 },
  { key: 'light', label: 'Light speckle', min: 0, max: 100, step: 1 },
  { key: 'scale', label: 'Scale', min: 50, max: 250, step: 5 },
];

const formatPct = (v) => {
  const n = Math.floor(v * 10 + 0.5) / 10 + 0;
  return `${n}%`;
};

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
};

export class GrainPanel {
  constructor({ store, group, trigger, panel }) {
    Object.assign(this, { store, group, trigger, panel });
    this.side = 'light';
    this.build();
    trigger.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    document.addEventListener('pointerdown', (e) => {
      if (this.isOpen && !group.contains(e.target)) this.close();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!this.isOpen || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.close({ refocus: group.contains(document.activeElement) });
    }, true);
  }

  get isOpen() { return !this.panel.hidden; }

  open() {
    this.panel.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.sync();
  }

  close({ refocus = false } = {}) {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.store.breakCoalescing();
    if (refocus) this.trigger.focus();
  }

  selectSide(side) {
    if (!SIDE_BY_KEY[side] || side === this.side) return;
    this.store.breakCoalescing();
    this.side = side;
    this.sync();
  }

  // Every edit normalizes deck.theme so default values drop away and other theme settings stay intact.
  update(fn, { key = null, save = false } = {}) {
    if (!this.store.deck) return;
    if (!key) this.store.breakCoalescing();
    this.store.change((d) => {
      const t = structuredClone(runtime.normalizeDeckTheme(d.theme) || {});
      fn(t);
      const normal = runtime.normalizeDeckTheme(t);
      if (normal) d.theme = normal;
      else delete d.theme;
    }, { key, detail: { ids: [] } });
    if (save && this.store.dirty) this.store.save();
  }

  commit() {
    this.store.breakCoalescing();
    if (this.store.dirty) this.store.save();
  }

  set(patch, { key = null, save = false } = {}) {
    this.update((t) => {
      t.grain = { ...t.grain, [this.side]: { ...t.grain?.[this.side], ...patch } };
    }, { key, save });
  }

  resetSide(side = this.side) {
    this.update((t) => {
      if (t.grain) delete t.grain[side];
    }, { save: true });
  }

  build() {
    this.reset = h('button', {
      type: 'button', class: 'type-reset',
      onclick: () => this.resetSide(this.side),
    }, 'Reset');

    this.tabs = h('div', { class: 'segmented grain-tabs', role: 'tablist', 'aria-label': 'Slide tone' },
      SIDES.map(({ key, label }) => h('button', {
        type: 'button', role: 'tab', 'data-side': key,
        'aria-selected': String(key === this.side),
        tabindex: key === this.side ? '0' : '-1',
        onclick: () => this.selectSide(key),
      }, label)),
    );
    this.tabs.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const keys = SIDES.map((s) => s.key);
      const i = keys.indexOf(this.side);
      const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
      this.selectSide(next);
      this.tabs.querySelector(`[data-side="${next}"]`)?.focus();
    });

    this.sliders = {};
    const makeSlider = ({ key, label, min, max, step }) => {
      const id = `grain-${key}`;
      const input = h('input', { type: 'range', id, min, max, step });
      const value = h('output', { class: 'type-value', for: id });
      input.addEventListener('input', () => this.set({ [key]: Number(input.value) }, { key: `grain:${this.side}:${key}` }));
      input.addEventListener('change', () => this.commit());
      const row = h('div', { class: 'type-row grain-row' }, h('label', { for: id }, label), input, value);
      this.sliders[key] = { input, value, row };
      return row;
    };
    const amountRow = makeSlider(SLIDERS[0]);
    const lightRow = makeSlider(SLIDERS[1]);
    const scaleRow = makeSlider(SLIDERS[2]);

    this.blendButtons = h('div', {
      class: 'segmented grain-blends', role: 'radiogroup', 'aria-labelledby': 'grain-blend-label',
    }, BLENDS.map(([blend, label]) => h('button', {
      type: 'button', role: 'radio', 'data-blend': blend, 'aria-checked': 'false',
      onclick: () => this.set({ blend }, { save: true }),
    }, label)));
    this.blendButtons.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !this.store.deck) return;
      e.preventDefault();
      const t = runtime.resolveDeckTheme(this.store.deck.theme);
      const current = t.grainTuning[this.side].blend;
      const keys = BLENDS.map(([b]) => b);
      const i = keys.indexOf(current);
      const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
      this.set({ blend: next }, { save: true });
      this.blendButtons.querySelector(`[data-blend="${next}"]`)?.focus();
    });
    this.blendRow = h('div', { class: 'type-row grain-blend-row' },
      h('span', { class: 'label', id: 'grain-blend-label' }, 'Blend'),
      this.blendButtons,
    );

    this.tintLabelEl = h('span', { class: 'label', id: 'grain-tint-label' }, SIDE_BY_KEY[this.side].tintLabel);
    this.tintChips = TINT_ORDER.map((slot) => h('button', {
      type: 'button', class: 'grain-chip', 'data-slot': slot, 'aria-pressed': 'false',
      'aria-label': SLOT_LABELS[slot], title: SLOT_LABELS[slot],
      onclick: () => {
        const key = SIDE_BY_KEY[this.side].tintKey;
        this.set({ [key]: slot }, { save: true });
      },
    }));
    this.tintRow = h('div', { class: 'type-row grain-tint-row' },
      this.tintLabelEl,
      h('div', { class: 'grain-swatches', role: 'group', 'aria-labelledby': 'grain-tint-label' }, this.tintChips),
    );

    this.panel.replaceChildren(
      h('div', { class: 'type-head' }, h('span', { class: 'type-title' }, 'Grain'), this.reset),
      this.tabs,
      amountRow,
      lightRow,
      this.blendRow,
      this.tintRow,
      scaleRow,
    );
  }

  // Reflect the deck: called on every store change, open or not, so the trigger shows when grain is tuned.
  sync() {
    const deck = this.store.deck;
    if (!deck) return;
    const theme = runtime.normalizeDeckTheme(deck.theme);
    const grainNorm = theme?.grain || null;
    const anyCustom = Boolean(grainNorm);
    this.trigger.classList.toggle('is-custom', anyCustom);
    this.trigger.dataset.tip = anyCustom ? 'Grain (tuned)' : 'Grain';
    this.trigger.setAttribute('aria-label', anyCustom ? 'Grain (tuned)' : 'Grain');
    if (!this.isOpen) return;

    const t = runtime.resolveDeckTheme(deck.theme);
    const defs = runtime.grainDefaults();
    const meta = SIDE_BY_KEY[this.side];
    const sideNorm = grainNorm?.[this.side] || {};
    const sideCustom = Object.keys(sideNorm).length > 0;
    const g = t.grainTuning[this.side];

    this.reset.hidden = !sideCustom;
    this.reset.setAttribute('aria-label', `Reset ${meta.label}`);
    this.reset.title = `Reset ${meta.label.toLowerCase()} grain to defaults`;

    for (const b of this.tabs.children) {
      const s = b.dataset.side;
      const on = s === this.side;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('is-custom', Boolean(grainNorm?.[s]));
    }

    for (const { key } of SLIDERS) {
      const { input, value, row } = this.sliders[key];
      input.value = String(g[key]);
      value.textContent = formatPct(g[key]);
      row.classList.toggle('is-custom', key in sideNorm);
    }

    this.blendRow.classList.toggle('is-custom', 'blend' in sideNorm);
    for (const b of this.blendButtons.children) {
      const on = b.dataset.blend === g.blend;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }

    const tintKey = meta.tintKey;
    const activeTint = g[tintKey];
    this.tintLabelEl.textContent = meta.tintLabel;
    this.tintRow.classList.toggle('is-custom', tintKey in sideNorm || activeTint !== defs[tintKey]);
    for (const chip of this.tintChips) {
      const slot = chip.dataset.slot;
      const colour = t.palette[slot];
      chip.hidden = !colour;
      if (!colour) continue;
      chip.style.background = colour;
      chip.setAttribute('aria-pressed', String(activeTint === slot));
      chip.setAttribute('aria-label', `${meta.tintLabel}: ${SLOT_LABELS[slot]}`);
      chip.title = SLOT_LABELS[slot];
    }
  }
}
