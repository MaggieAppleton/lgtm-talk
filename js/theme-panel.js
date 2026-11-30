// Colour scheme popover: the deck's palette preset, per-scheme colour edits and the ground for each slide role,
// beside the heading type controls. Values live in deck.theme (see js/theme-runtime.js); editor.js applies them
// live with runtime.applyDeckTheme(), so the canvas recolours without repainting slides.

import { runtime, THEME_ROLES, THEME_ROLE_LABELS } from './theme.js';
import { ColourPicker } from './colour-picker.js';

const { SLOTS, SLOT_LABELS, PRESETS, RHYTHMS } = runtime;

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
const stripChildren = (palette) => SLOTS.filter((k) => palette[k]).map((k) => h('i', { style: `background:${palette[k]}` }));

export class ColourSchemePanel {
  constructor({ store, group, trigger, panel }) {
    Object.assign(this, { store, group, trigger, panel });
    this.picker = new ColourPicker({
      host: group,
      onInput: (hex, target) => this.handlePickerInput(hex, target),
      onCommit: () => this.commit(),
      onReset: (target) => this.handlePickerReset(target),
      onClose: () => this.syncPickerState(),
    });
    this.build();
    trigger.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    document.addEventListener('pointerdown', (e) => {
      if (!this.isOpen) return;
      if (!group.contains(e.target)) { this.close(); return; }
      if (this.picker.isOpen && !this.picker.contains(e.target) && !e.target.closest('.slot, .ground-custom')) {
        this.picker.close();
      }
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!this.isOpen || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (this.picker.isOpen) {
        this.picker.close({ refocus: true, cancel: true });
        return;
      }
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
    this.picker.close();
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.store.breakCoalescing();
    if (refocus) this.trigger.focus();
  }

  // Every edit goes through here: one undo step, or one per drag when `key` is set, and always the smallest
  // equivalent deck.theme (none at all for the approved default). Normalising before mutating migrates any
  // legacy `theme.palette` into `theme.palettes[preset]` so switching presets never loses existing edits.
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

  activePreset() {
    return runtime.resolveDeckTheme(this.store.deck?.theme).preset;
  }

  setPreset(key) {
    if (!this.store.deck) return;
    if (key === this.activePreset()) return;
    this.picker.close();
    this.update((t) => { t.preset = key; }, { save: true });
  }

  setSlot(slot, hex, key) {
    this.update((t) => {
      const preset = t.preset || 'default';
      t.palettes = { ...t.palettes, [preset]: { ...t.palettes?.[preset], [slot]: hex } };
    }, { key });
  }

  resetSlot(slot) {
    this.update((t) => {
      const preset = t.preset || 'default';
      if (t.palettes?.[preset]) delete t.palettes[preset][slot];
    }, { save: true });
  }

  resetSchemeColours() {
    this.picker.close();
    this.update((t) => {
      const preset = t.preset || 'default';
      if (t.palettes) delete t.palettes[preset];
    }, { save: true });
  }

  setGround(role, value, { key = null, save = false } = {}) {
    this.update((t) => { t.grounds = { ...t.grounds, [role]: value }; }, { key, save });
  }

  resetGround(role) {
    this.update((t) => {
      if (t.grounds) delete t.grounds[role];
    }, { save: true });
  }

  setRhythm(key) {
    this.picker.close();
    this.update((t) => {
      if (RHYTHMS[key].grounds) t.grounds = { ...RHYTHMS[key].grounds };
      else delete t.grounds;
    }, { save: true });
  }

  setSmallMark(choice) {
    this.picker.close();
    this.update((t) => {
      if (!choice || choice === 'a3') delete t.smallMark;
      else t.smallMark = choice;
    }, { save: true });
  }

  openSlotPicker(slot) {
    const id = `slot:${slot}`;
    if (this.picker.targetId === id) { this.picker.close({ refocus: true }); return; }
    const deck = this.store.deck;
    if (!deck) return;
    const t = runtime.resolveDeckTheme(deck.theme);
    const theme = runtime.normalizeDeckTheme(deck.theme);
    const edited = theme?.palettes?.[t.preset] || {};
    const initial = t.palette[slot] || t.palette.a2 || t.palette.a1 || '#888888';
    this.picker.open({
      id,
      kind: 'slot',
      slot,
      label: SLOT_LABELS[slot],
      hex: initial,
      canReset: slot in edited,
      anchor: this.slots[slot].el,
      panel: this.panel,
    });
    this.syncPickerState();
  }

  openGroundPicker(role) {
    const id = `ground:${role}`;
    if (this.picker.targetId === id) { this.picker.close({ refocus: true }); return; }
    const deck = this.store.deck;
    if (!deck) return;
    const t = runtime.resolveDeckTheme(deck.theme);
    const g = t.grounds[role];
    const isHex = !SLOTS.includes(g);
    this.picker.open({
      id,
      kind: 'ground',
      role,
      label: `${THEME_ROLE_LABELS[role]} ground`,
      hex: t.roles[role].bg,
      canReset: isHex,
      anchor: this.rows[role].custom,
      panel: this.panel,
    });
    this.syncPickerState();
  }

  handlePickerInput(hex, target) {
    if (target.kind === 'slot') this.setSlot(target.slot, hex, `theme:palette:${target.slot}`);
    else if (target.kind === 'ground') this.setGround(target.role, hex, { key: `theme:ground:${target.role}` });
  }

  handlePickerReset(target) {
    if (target.kind === 'slot') {
      const preset = this.activePreset();
      this.resetSlot(target.slot);
      const base = runtime.presetPalette(preset)[target.slot];
      if (!base) this.picker.close({ refocus: true });
      else this.picker.sync({ hex: base, canReset: false });
    } else if (target.kind === 'ground') {
      this.resetGround(target.role);
      this.picker.close({ refocus: true });
    }
  }

  syncPickerState() {
    const activeId = this.picker.targetId;
    for (const slot of SLOTS) {
      const { el } = this.slots[slot];
      const on = activeId === `slot:${slot}`;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-expanded', String(on));
    }
    for (const role of THEME_ROLES) {
      const { custom } = this.rows[role];
      const on = activeId === `ground:${role}`;
      custom.classList.toggle('is-active', on);
      custom.setAttribute('aria-expanded', String(on));
    }
  }

  build() {
    this.reset = h('button', {
      type: 'button', class: 'type-reset',
      onclick: () => {
        this.picker.close();
        this.update((t) => { delete t.preset; delete t.palettes; delete t.grounds; }, { save: true });
      },
    }, 'Reset');

    this.resetColours = h('button', {
      type: 'button', class: 'scheme-reset', hidden: true,
      onclick: () => this.resetSchemeColours(),
    }, 'Reset colours');

    this.presets = Object.entries(PRESETS).map(([key, p]) => {
      const stripEl = h('span', { class: 'scheme-strip', 'aria-hidden': 'true' }, stripChildren(runtime.presetPalette(key)));
      const btn = h('button', {
        type: 'button', class: 'scheme', 'data-preset': key, 'aria-pressed': 'false', onclick: () => this.setPreset(key),
      }, stripEl, h('span', { class: 'scheme-name' }, p.name));
      btn._strip = stripEl;
      return btn;
    });

    this.slots = Object.fromEntries(SLOTS.map((slot) => {
      const swatch = h('span', { class: 'slot-swatch', 'aria-hidden': 'true' });
      const hex = h('span', { class: 'slot-hex' });
      const el = h('button', {
        type: 'button', class: 'slot', 'data-slot': slot, 'aria-expanded': 'false',
        'aria-label': `${SLOT_LABELS[slot]} colour`,
        onclick: () => this.openSlotPicker(slot),
      }, swatch, h('span', { class: 'slot-name' }, SLOT_LABELS[slot]), hex);
      return [slot, { el, swatch, hex }];
    }));

    this.rhythms = Object.entries(RHYTHMS).map(([key, r]) => h('button', {
      type: 'button', 'data-rhythm': key, 'aria-pressed': 'false', onclick: () => this.setRhythm(key),
    }, r.name));

    this.rows = Object.fromEntries(THEME_ROLES.map((role) => {
      const chips = SLOTS.map((slot) => h('button', {
        type: 'button', class: 'ground-chip', 'data-slot': slot, 'aria-pressed': 'false',
        'aria-label': `${THEME_ROLE_LABELS[role]} on ${SLOT_LABELS[slot]}`, title: SLOT_LABELS[slot],
        onclick: () => { this.picker.close(); this.setGround(role, slot, { save: true }); },
      }));
      const custom = h('button', {
        type: 'button', class: 'ground-chip ground-custom', 'data-role': role, 'aria-expanded': 'false',
        'aria-label': `${THEME_ROLE_LABELS[role]} custom ground`, title: 'Custom colour',
        onclick: () => this.openGroundPicker(role),
      });
      const preview = h('span', { class: 'ground-preview' }, THEME_ROLE_LABELS[role]);
      const el = h('div', { class: 'ground-row', role: 'group', 'aria-label': `${THEME_ROLE_LABELS[role]} ground` }, preview, ...chips, custom);
      return [role, { el, chips, custom, preview }];
    }));

    this.smallMarkPills = [
      ['a3', 'Accent 3'],
      ['match', 'Match big'],
    ].map(([value, text]) => h('button', {
      type: 'button', class: 'small-mark-pill', 'data-small-mark': value, 'aria-pressed': 'false',
      onclick: () => this.setSmallMark(value),
    }, text));
    this.smallMarkChips = SLOTS.map((slot) => h('button', {
      type: 'button', class: 'ground-chip', 'data-slot': slot, 'aria-pressed': 'false',
      'aria-label': `Small stars in ${SLOT_LABELS[slot]}`, title: SLOT_LABELS[slot],
      onclick: () => this.setSmallMark(slot),
    }));

    const section = (title, extra, ...body) => h('section', { class: 'scheme-section' },
      extra ? h('div', { class: 'scheme-section-head' }, h('h3', { class: 'scheme-label' }, title), extra)
        : h('h3', { class: 'scheme-label' }, title),
      ...body);
    this.panel.replaceChildren(
      h('div', { class: 'type-head' }, h('span', { class: 'type-title' }, 'Colour scheme'), this.reset),
      section('Palettes', null, h('div', { class: 'scheme-grid', role: 'group', 'aria-label': 'Palettes' }, this.presets)),
      section('Colours', this.resetColours, h('div', { class: 'slot-grid' }, SLOTS.map((s) => this.slots[s].el))),
      section('Slide grounds', null,
        h('div', { class: 'rhythms', role: 'group', 'aria-label': 'Rhythm' }, this.rhythms),
        h('div', { class: 'ground-rows' }, THEME_ROLES.map((r) => this.rows[r].el))),
      section('Small stars', null,
        h('div', { class: 'small-mark-row', role: 'group', 'aria-label': 'Small stars colour' },
          h('div', { class: 'small-mark-modes' }, ...this.smallMarkPills),
          h('div', { class: 'small-mark-chips' }, ...this.smallMarkChips))),
    );
  }

  // Reflect the deck: called on every store change, open or not, so the trigger always shows the live scheme.
  sync() {
    const deck = this.store.deck;
    if (!deck) return;
    const theme = runtime.normalizeDeckTheme(deck.theme);
    const t = runtime.resolveDeckTheme(deck.theme);
    const p = t.palette;
    const allPalettes = theme?.palettes || {};
    const edited = allPalettes[t.preset] || {};
    const colourCustom = t.preset !== 'default' || Object.keys(edited).length > 0 || Boolean(theme?.grounds && Object.keys(theme.grounds).length > 0);
    const anyColourOverride = Boolean(theme && (theme.preset || theme.palettes || theme.grounds));
    this.trigger.classList.toggle('is-custom', colourCustom);
    this.trigger.querySelector('.colour-chips').replaceChildren(...['paper', 'a1', 'a2', 'ink'].filter((k) => p[k]).map((k) => h('i', { style: `background:${p[k]}` })));
    this.trigger.querySelector('.colour-name').textContent = t.name;
    this.trigger.dataset.tip = colourCustom ? 'Colour scheme (changed)' : 'Colour scheme';
    this.trigger.setAttribute('aria-label', `Colour scheme: ${t.name}`);
    this.reset.hidden = !anyColourOverride;
    if (!this.isOpen) return;

    this.resetColours.hidden = !Object.keys(edited).length;

    for (const b of this.presets) {
      const key = b.dataset.preset;
      const on = key === t.preset;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-edited', Boolean(allPalettes[key] && Object.keys(allPalettes[key]).length));
      b._strip.replaceChildren(...stripChildren(runtime.schemePalette(key, deck.theme)));
    }
    for (const slot of SLOTS) {
      const { el, swatch, hex } = this.slots[slot];
      const v = p[slot];
      el.classList.toggle('is-empty', !v);
      el.classList.toggle('is-custom', slot in edited);
      swatch.style.background = v || '';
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
      custom.style.background = isHex ? g : '';
      preview.style.background = c.bg;
      preview.style.color = c.fg;
    }

    const sm = t.smallMark || 'a3';
    const a3Fill = runtime.accentFill(p);
    for (const b of this.smallMarkPills) {
      b.setAttribute('aria-pressed', String(b.dataset.smallMark === sm));
    }
    for (const b of this.smallMarkChips) {
      const slot = b.dataset.slot;
      const v = slot === 'a3' ? (p.a3 || a3Fill) : p[slot];
      b.disabled = !v;
      b.style.background = v || '';
      b.setAttribute('aria-pressed', String(slot === sm));
    }

    if (this.picker.isOpen) {
      const target = this.picker.target;
      if (target.kind === 'slot') {
        const v = p[target.slot];
        if (v) this.picker.sync({ hex: v, canReset: target.slot in edited });
        else this.picker.sync({ canReset: false });
      } else if (target.kind === 'ground') {
        const g = grounds[target.role];
        this.picker.sync({ hex: t.roles[target.role].bg, canReset: !SLOTS.includes(g) });
      }
    }
    this.syncPickerState();
  }
}
