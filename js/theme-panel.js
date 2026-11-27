// Colour scheme popover: the deck's palette preset, per-slot colour edits and the ground for each slide role,
// beside the heading type controls. Values live in deck.theme (see js/theme-runtime.js); editor.js applies them
// live with runtime.applyDeckTheme(), so the canvas recolours without repainting slides.

import { runtime, THEME_ROLES, THEME_ROLE_LABELS } from './theme.js';

const { SLOTS, SLOT_LABELS, PRESETS, RHYTHMS } = runtime;
const SHORT = { paper: 'Paper', ink: 'Ink', a1: 'A1', a2: 'A2', a3: 'A3' };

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
const strip = (palette) => h('span', { class: 'scheme-strip', 'aria-hidden': 'true' },
  SLOTS.filter((k) => palette[k]).map((k) => h('i', { style: `background:${palette[k]}` })));

export class ColourSchemePanel {
  constructor({ store, group, trigger, panel }) {
    Object.assign(this, { store, group, trigger, panel });
    this.build();
    trigger.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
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

  // Every edit goes through here: one undo step, or one per drag when `key` is set, and always the smallest
  // equivalent deck.theme (none at all for the approved default).
  update(fn, key = null) {
    if (!this.store.deck) return;
    if (!key) this.store.breakCoalescing();
    this.store.change((d) => {
      const t = structuredClone(d.theme || {});
      fn(t);
      const normal = runtime.normalizeDeckTheme(t);
      if (normal) d.theme = normal;
      else delete d.theme;
    }, { key, detail: { ids: [] } });
  }

  setPreset(key) {
    // Choosing a palette (even the current one) clears colour edits; role grounds carry over.
    this.update((t) => { t.preset = key; delete t.palette; });
  }

  setSlot(slot, hex, key) {
    this.update((t) => { t.palette = { ...t.palette, [slot]: hex }; }, key);
  }

  setGround(role, value, key = null) {
    this.update((t) => { t.grounds = { ...t.grounds, [role]: value }; }, key);
  }

  setRhythm(key) {
    this.update((t) => {
      if (RHYTHMS[key].grounds) t.grounds = { ...RHYTHMS[key].grounds };
      else delete t.grounds;
    });
  }

  build() {
    this.reset = h('button', {
      type: 'button', class: 'type-reset',
      onclick: () => { this.store.breakCoalescing(); this.store.change((d) => { delete d.theme; }, { detail: { ids: [] } }); },
    }, 'Reset');

    this.presets = Object.entries(PRESETS).map(([key, p]) => h('button', {
      type: 'button', class: 'scheme', 'data-preset': key, 'aria-pressed': 'false', onclick: () => this.setPreset(key),
    }, strip(runtime.presetPalette(key)), h('span', { class: 'scheme-name' }, p.name)));

    this.slots = Object.fromEntries(SLOTS.map((slot) => {
      const input = h('input', { type: 'color', class: 'slot-input', 'aria-label': `${SLOT_LABELS[slot]} colour` });
      input.addEventListener('input', () => this.setSlot(slot, input.value, `theme:palette:${slot}`));
      input.addEventListener('change', () => this.store.breakCoalescing());
      const hex = h('span', { class: 'slot-hex' });
      const el = h('label', { class: 'slot' }, input, h('span', { class: 'slot-name' }, SLOT_LABELS[slot]), hex);
      return [slot, { el, input, hex }];
    }));

    this.rhythms = Object.entries(RHYTHMS).map(([key, r]) => h('button', {
      type: 'button', 'data-rhythm': key, 'aria-pressed': 'false', onclick: () => this.setRhythm(key),
    }, r.name));

    this.rows = Object.fromEntries(THEME_ROLES.map((role) => {
      const chips = SLOTS.map((slot) => h('button', {
        type: 'button', class: 'ground-chip', 'data-slot': slot, 'aria-pressed': 'false',
        'aria-label': `${THEME_ROLE_LABELS[role]} on ${SLOT_LABELS[slot]}`, title: SLOT_LABELS[slot],
        onclick: () => this.setGround(role, slot),
      }));
      const custom = h('input', { type: 'color', class: 'ground-chip ground-custom', 'aria-label': `${THEME_ROLE_LABELS[role]} custom ground`, title: 'Any colour' });
      custom.addEventListener('input', () => this.setGround(role, custom.value, `theme:ground:${role}`));
      custom.addEventListener('change', () => this.store.breakCoalescing());
      const preview = h('span', { class: 'ground-preview' }, THEME_ROLE_LABELS[role]);
      const el = h('div', { class: 'ground-row', role: 'group', 'aria-label': `${THEME_ROLE_LABELS[role]} ground` }, preview, ...chips, custom);
      return [role, { el, chips, custom, preview }];
    }));

    const section = (title, ...body) => h('section', { class: 'scheme-section' }, h('h3', { class: 'scheme-label' }, title), ...body);
    this.panel.replaceChildren(
      h('div', { class: 'type-head' }, h('span', { class: 'type-title' }, 'Colour scheme'), this.reset),
      section('Palettes', h('div', { class: 'scheme-grid', role: 'group', 'aria-label': 'Palettes' }, this.presets)),
      section('Colours', h('div', { class: 'slot-grid' }, SLOTS.map((s) => this.slots[s].el))),
      section('Slide grounds',
        h('div', { class: 'rhythms', role: 'group', 'aria-label': 'Rhythm' }, this.rhythms),
        h('div', { class: 'ground-rows' }, THEME_ROLES.map((r) => this.rows[r].el))),
    );
  }

  // Reflect the deck: called on every store change, open or not, so the trigger always shows the live scheme.
  sync() {
    const deck = this.store.deck;
    if (!deck) return;
    const theme = runtime.normalizeDeckTheme(deck.theme);
    const t = runtime.resolveDeckTheme(deck.theme);
    const p = t.palette;
    this.trigger.classList.toggle('is-custom', Boolean(theme));
    this.trigger.querySelector('.colour-chips').replaceChildren(...['paper', 'a1', 'a2', 'ink'].filter((k) => p[k]).map((k) => h('i', { style: `background:${p[k]}` })));
    this.trigger.querySelector('.colour-name').textContent = t.name;
    this.trigger.dataset.tip = theme ? 'Colour scheme (changed)' : 'Colour scheme';
    this.trigger.setAttribute('aria-label', `Colour scheme: ${t.name}`);
    this.reset.hidden = !theme;
    if (!this.isOpen) return;

    const edited = theme?.palette || {};
    for (const b of this.presets) {
      const on = b.dataset.preset === t.preset;
      b.setAttribute('aria-pressed', String(on));
      b.title = on && Object.keys(edited).length ? 'Clear colour edits' : '';
    }
    for (const slot of SLOTS) {
      const { el, input, hex } = this.slots[slot];
      const v = p[slot];
      el.classList.toggle('is-empty', !v);
      el.classList.toggle('is-custom', slot in edited);
      if (v && input.value.toUpperCase() !== v) input.value = v.toLowerCase();
      hex.textContent = v ? v.slice(1) : 'None';
    }
    const grounds = t.grounds;
    for (const b of this.rhythms) {
      const want = runtime.rhythmGrounds(b.dataset.rhythm);
      b.setAttribute('aria-pressed', String(THEME_ROLES.every((r) => want[r] === grounds[r])));
    }
    for (const role of THEME_ROLES) {
      const { chips, custom, preview } = this.rows[role];
      const g = grounds[role];
      const c = t.roles[role];
      for (const b of chips) {
        const v = p[b.dataset.slot];
        b.disabled = !v;
        b.style.background = v || '';
        b.setAttribute('aria-pressed', String(b.dataset.slot === g));
      }
      const isHex = !SLOTS.includes(g);
      custom.classList.toggle('is-on', isHex);
      if (isHex && custom.value.toUpperCase() !== g) custom.value = g.toLowerCase();
      preview.style.background = c.bg;
      preview.style.color = c.fg;
    }
  }
}
