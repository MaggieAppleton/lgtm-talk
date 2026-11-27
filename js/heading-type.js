// Heading type popover: deck-wide heading weight, size, letter spacing and line height, beside the heading font
// switch. Values live in deck.headingStyle (see js/slides.js); editor.js applies them to #app as custom properties,
// so the canvas restyles without repainting slides.

import { HEADING_FACES, cssNumber, fitHeadingWeight, headingFontOf, headingStyleOf, patchHeadingStyle } from './slides.js';

const SLIDERS = [
  { key: 'size', label: 'Size', min: 36, max: 96, step: 2, format: (v) => `${cssNumber(v)}px` },
  { key: 'tracking', label: 'Letter spacing', min: -0.06, max: 0.04, step: 0.005, format: (v) => `${cssNumber(v, 3)}em` },
  { key: 'leading', label: 'Line height', min: 0.9, max: 1.4, step: 0.02, format: (v) => v.toFixed(2) },
];
const FACE_FAMILY = { allo: '"Allo", Inter, sans-serif', lyon: '"Lyon Text", Georgia, serif', family: '"Test Family", Georgia, serif' };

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

export class HeadingTypePanel {
  constructor({ store, group, trigger, panel }) {
    Object.assign(this, { store, group, trigger, panel });
    this.font = null;
    this.build();
    trigger.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    // Clicks on the font switch stay inside the group, so faces can be compared with the panel open.
    document.addEventListener('pointerdown', (e) => { if (this.isOpen && !group.contains(e.target)) this.close(); }, true);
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

  set(patch, key = null) {
    if (!this.store.deck) return;
    if (!key) this.store.breakCoalescing();
    this.store.change((d) => patchHeadingStyle(d, patch), { key, detail: { ids: [] } });
  }

  build() {
    this.reset = h('button', {
      type: 'button', class: 'type-reset',
      onclick: () => {
        this.store.breakCoalescing();
        this.store.change((d) => { delete d.headingStyle; }, { detail: { ids: [] } });
      },
    }, 'Reset');
    this.weightRow = h('div', { class: 'type-row type-weight' });
    this.sliders = {};
    const rows = SLIDERS.map(({ key, label, min, max, step, format }) => {
      const id = `type-${key}`;
      const input = h('input', { type: 'range', id, min, max, step });
      const value = h('output', { class: 'type-value', for: id });
      input.addEventListener('input', () => this.set({ [key]: Number(input.value) }, `heading:${key}`));
      input.addEventListener('change', () => this.store.breakCoalescing());
      const row = h('div', { class: 'type-row' }, h('label', { for: id }, label), input, value);
      this.sliders[key] = { input, value, row, format };
      return row;
    });
    this.panel.replaceChildren(
      h('div', { class: 'type-head' }, h('span', { class: 'type-title' }, 'Heading type'), this.reset),
      this.weightRow, ...rows,
    );
  }

  // The weight control depends on the face: real weights as buttons, or Allo's axis as a slider.
  buildWeight(font) {
    const face = HEADING_FACES[font];
    this.weightValue = h('output', { class: 'type-value' });
    const label = h('span', { class: 'label', id: 'type-weight-label' }, 'Weight');
    if (!face.weights) {
      const [min, max] = face.weightRange;
      const input = h('input', { type: 'range', id: 'type-weight', min, max, step: 10, 'aria-labelledby': 'type-weight-label' });
      input.addEventListener('input', () => this.set({ weight: Number(input.value) }, 'heading:weight'));
      input.addEventListener('change', () => this.store.breakCoalescing());
      this.weightInput = input;
      this.weightButtons = null;
      this.weightRow.replaceChildren(label, input, this.weightValue);
      return;
    }
    this.weightInput = null;
    const group = h('div', {
      class: 'segmented type-weights', role: 'radiogroup', 'aria-labelledby': 'type-weight-label',
      // Six weights sit as two rows of three; four fit on one row.
      style: `grid-template-columns: repeat(${face.weights.length > 4 ? 3 : face.weights.length}, 1fr)`,
    }, face.weights.map(([weight, name]) => h('button', {
      type: 'button', role: 'radio', 'data-weight': weight,
      style: `font-family: ${FACE_FAMILY[font]}; font-weight: ${weight}`,
      onclick: () => this.set({ weight }),
    }, name)));
    group.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const weights = face.weights.map(([w]) => w);
      const i = weights.indexOf(this.weight);
      const next = weights[(i + (e.key === 'ArrowRight' ? 1 : weights.length - 1)) % weights.length];
      this.set({ weight: next });
      group.querySelector(`[data-weight="${next}"]`).focus();
    });
    this.weightButtons = group;
    this.weightRow.replaceChildren(label, h('span'), this.weightValue, group);
  }

  // Reflect the deck: called on every store change, open or not, so the trigger shows when type is tuned.
  sync() {
    const deck = this.store.deck;
    if (!deck) return;
    const font = headingFontOf(deck);
    const face = HEADING_FACES[font];
    const hs = headingStyleOf(deck);
    const custom = Object.keys(hs).length > 0;
    this.trigger.classList.toggle('is-custom', custom);
    this.trigger.dataset.tip = custom ? 'Heading type (tuned)' : 'Tune heading type';
    this.reset.hidden = !custom;
    if (!this.isOpen) return;
    if (font !== this.font) { this.font = font; this.buildWeight(font); }
    this.weight = fitHeadingWeight(font, hs.weight ?? face.weight);
    this.weightRow.classList.toggle('is-custom', 'weight' in hs);
    this.weightValue.textContent = String(this.weight);
    if (this.weightInput) this.weightInput.value = String(this.weight);
    if (this.weightButtons) {
      for (const b of this.weightButtons.children) {
        const on = Number(b.dataset.weight) === this.weight;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    }
    for (const [key, { input, value, row, format }] of Object.entries(this.sliders)) {
      const v = hs[key] ?? face[key];
      input.value = String(v);
      value.textContent = format(v);
      row.classList.toggle('is-custom', key in hs);
    }
  }
}
