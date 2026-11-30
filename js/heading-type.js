// Deck typography popover: deck-wide font, weight, size, letter spacing and line height for Heading, Subheading
// and Body text, beside the quick heading font switch. Values live in deck.{heading,sub,body}{Font,Style} (see
// js/slides.js); editor.js applies them to #app as attributes and custom properties, so the canvas restyles
// without repainting slides.

import {
  DECK_TYPE_ROLES,
  cssNumber,
  fitRoleWeight,
  patchRoleStyle,
  roleFontOf,
  roleStyleOf,
  setRoleFace,
} from './slides.js';

const ROLES = [
  {
    key: 'heading',
    label: 'Heading',
    sliders: [
      { key: 'size', label: 'Size', min: 36, max: 110, step: 1, format: (v) => `${cssNumber(v)}px` },
      { key: 'tracking', label: 'Letter spacing', min: -0.06, max: 0.06, step: 0.005, format: (v) => `${cssNumber(v, 3)}em` },
      { key: 'leading', label: 'Line height', min: 0.85, max: 1.5, step: 0.01, format: (v) => v.toFixed(2) },
    ],
  },
  {
    key: 'sub',
    label: 'Subheading',
    sliders: [
      { key: 'size', label: 'Size', min: 14, max: 72, step: 1, format: (v) => `${cssNumber(v)}px` },
      { key: 'tracking', label: 'Letter spacing', min: -0.06, max: 0.08, step: 0.005, format: (v) => `${cssNumber(v, 3)}em` },
      { key: 'leading', label: 'Line height', min: 0.95, max: 1.9, step: 0.01, format: (v) => v.toFixed(2) },
    ],
  },
  {
    key: 'body',
    label: 'Body',
    sliders: [
      { key: 'size', label: 'Size', min: 14, max: 56, step: 1, format: (v) => `${cssNumber(v)}px` },
      { key: 'tracking', label: 'Letter spacing', min: -0.06, max: 0.08, step: 0.005, format: (v) => `${cssNumber(v, 3)}em` },
      { key: 'leading', label: 'Line height', min: 0.95, max: 1.9, step: 0.01, format: (v) => v.toFixed(2) },
    ],
  },
];

const ROLE_BY_KEY = Object.fromEntries(ROLES.map((r) => [r.key, r]));
const FONT_OPTIONS = [['allo', 'Allo'], ['lyon', 'Lyon'], ['family', 'Family']];
const FACE_FAMILY = { allo: '"Allo", Inter, sans-serif', lyon: '"Lyon Text", Georgia, serif', family: '"Test Family", Georgia, serif' };

const isRoleCustom = (deck, role) =>
  roleFontOf(deck, role) !== 'allo' || Object.keys(roleStyleOf(deck, role)).length > 0;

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
    this.role = 'heading';
    this.weightKey = null;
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

  selectRole(role) {
    if (!ROLE_BY_KEY[role] || role === this.role) return;
    this.store.breakCoalescing();
    this.role = role;
    this.sync();
  }

  setFace(font) {
    if (!this.store.deck || roleFontOf(this.store.deck, this.role) === font) return;
    this.store.breakCoalescing();
    this.store.change((d) => setRoleFace(d, this.role, font), { detail: { ids: [] } });
  }

  set(patch, key = null) {
    if (!this.store.deck) return;
    if (!key) this.store.breakCoalescing();
    this.store.change((d) => patchRoleStyle(d, this.role, patch), { key, detail: { ids: [] } });
  }

  build() {
    this.reset = h('button', {
      type: 'button', class: 'type-reset',
      onclick: () => {
        const { fontKey, styleKey } = DECK_TYPE_ROLES[this.role];
        this.store.breakCoalescing();
        this.store.change((d) => { delete d[fontKey]; delete d[styleKey]; }, { detail: { ids: [] } });
      },
    }, 'Reset');

    this.tabs = h('div', { class: 'segmented type-tabs', role: 'tablist', 'aria-label': 'Text role' },
      ROLES.map(({ key, label }) => h('button', {
        type: 'button', role: 'tab', 'data-role': key,
        'aria-selected': String(key === this.role),
        tabindex: key === this.role ? '0' : '-1',
        onclick: () => this.selectRole(key),
      }, label)),
    );
    this.tabs.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const keys = ROLES.map((r) => r.key);
      const i = keys.indexOf(this.role);
      const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
      this.selectRole(next);
      this.tabs.querySelector(`[data-role="${next}"]`)?.focus();
    });

    this.fontButtons = h('div', {
      class: 'segmented type-fonts', role: 'radiogroup', 'aria-labelledby': 'type-font-label',
    }, FONT_OPTIONS.map(([font, label]) => h('button', {
      type: 'button', role: 'radio', 'data-font': font,
      style: `font-family: ${FACE_FAMILY[font]}`,
      onclick: () => this.setFace(font),
    }, label)));
    this.fontButtons.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !this.store.deck) return;
      e.preventDefault();
      const fonts = FONT_OPTIONS.map(([f]) => f);
      const i = fonts.indexOf(roleFontOf(this.store.deck, this.role));
      const next = fonts[(i + (e.key === 'ArrowRight' ? 1 : fonts.length - 1)) % fonts.length];
      this.setFace(next);
      this.fontButtons.querySelector(`[data-font="${next}"]`)?.focus();
    });
    this.fontRow = h('div', { class: 'type-row type-font' },
      h('span', { class: 'label', id: 'type-font-label' }, 'Font'),
      this.fontButtons,
    );

    this.weightRow = h('div', { class: 'type-row type-weight' });
    this.sliders = {};
    const rows = ROLES[0].sliders.map(({ key, label, min, max, step, format }) => {
      const id = `type-${key}`;
      const input = h('input', { type: 'range', id, min, max, step });
      const value = h('output', { class: 'type-value', for: id });
      input.addEventListener('input', () => this.set({ [key]: Number(input.value) }, `${this.role}:${key}`));
      input.addEventListener('change', () => this.store.breakCoalescing());
      const row = h('div', { class: 'type-row' }, h('label', { for: id }, label), input, value);
      this.sliders[key] = { input, value, row, format };
      return row;
    });

    this.panel.replaceChildren(
      h('div', { class: 'type-head' }, h('span', { class: 'type-title' }, 'Deck typography'), this.reset),
      this.tabs,
      this.fontRow,
      this.weightRow,
      ...rows,
    );
  }

  // The weight control depends on the role and face: real weights as buttons, or Allo's axis as a slider.
  buildWeight(role, font) {
    const face = DECK_TYPE_ROLES[role].faces[font];
    this.weightValue = h('output', { class: 'type-value' });
    const label = h('span', { class: 'label', id: 'type-weight-label' }, 'Weight');
    if (!face.weights) {
      const [min, max] = face.weightRange;
      const input = h('input', { type: 'range', id: 'type-weight', min, max, step: 10, 'aria-labelledby': 'type-weight-label' });
      input.addEventListener('input', () => this.set({ weight: Number(input.value) }, `${this.role}:weight`));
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
      group.querySelector(`[data-weight="${next}"]`)?.focus();
    });
    this.weightButtons = group;
    this.weightRow.replaceChildren(label, h('span'), this.weightValue, group);
  }

  // Reflect the deck: called on every store change, open or not, so the trigger shows when any role is tuned.
  sync() {
    const deck = this.store.deck;
    if (!deck) return;
    const anyCustom = ROLES.some(({ key }) => isRoleCustom(deck, key));
    this.trigger.classList.toggle('is-custom', anyCustom);
    this.trigger.dataset.tip = anyCustom ? 'Deck typography (tuned)' : 'Deck typography';
    this.trigger.setAttribute('aria-label', anyCustom ? 'Deck typography (tuned)' : 'Deck typography');
    if (!this.isOpen) return;

    const roleMeta = ROLE_BY_KEY[this.role];
    const font = roleFontOf(deck, this.role);
    const face = DECK_TYPE_ROLES[this.role].faces[font];
    const st = roleStyleOf(deck, this.role);
    const activeCustom = isRoleCustom(deck, this.role);

    this.reset.hidden = !activeCustom;
    this.reset.setAttribute('aria-label', `Reset ${roleMeta.label}`);
    this.reset.title = `Reset ${roleMeta.label.toLowerCase()} to defaults`;

    for (const b of this.tabs.children) {
      const r = b.dataset.role;
      const on = r === this.role;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('is-custom', isRoleCustom(deck, r));
    }

    this.fontRow.classList.toggle('is-custom', font !== 'allo');
    for (const b of this.fontButtons.children) {
      const on = b.dataset.font === font;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }

    const weightKey = `${this.role}:${font}`;
    if (weightKey !== this.weightKey) {
      this.weightKey = weightKey;
      this.buildWeight(this.role, font);
    }
    this.weight = fitRoleWeight(this.role, font, st.weight ?? face.weight);
    this.weightRow.classList.toggle('is-custom', 'weight' in st);
    this.weightValue.textContent = String(this.weight);
    if (this.weightInput) this.weightInput.value = String(this.weight);
    if (this.weightButtons) {
      for (const b of this.weightButtons.children) {
        const on = Number(b.dataset.weight) === this.weight;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    }

    for (const spec of roleMeta.sliders) {
      const sl = this.sliders[spec.key];
      sl.input.min = String(spec.min);
      sl.input.max = String(spec.max);
      sl.input.step = String(spec.step);
      const v = st[spec.key] ?? face[spec.key];
      sl.input.value = String(v);
      sl.value.textContent = spec.format(v);
      sl.row.classList.toggle('is-custom', spec.key in st);
    }
  }
}

export { HeadingTypePanel as DeckTypePanel };
