// The inspector: a docked panel that edits the selected slide's fields.
// It never re-renders the field being typed into; other fields follow the deck.

import { ANIMATE_MAX, KINDS, KIND_LABELS, LAYOUTS, LAYOUT_LABELS, TEXTLESS_LAYOUTS, STYLE_NUMBERS, animateOf, animateRunAt, bodyFontOf, headingFontOf, isAutoAnimated, isSlottedScene, isSplitPanel, layoutOf, mediaTypeOf, slottedDefaultSize, textHidden } from './slides.js';
import { patchStyle, resetTweaks, hasTweaks } from './tweaks.js';
import { sampleImageEdge } from './edge-colour.js';
import { icon, layoutIcon } from './icons.js';
import { PALETTE_SLOTS, THEME_ROLES, THEME_ROLE_LABELS, THEME_SHAPES, THEME_SHAPE_LABELS, activeTheme, defaultRole, isLegacyBackground, runtime, themeOf } from './theme.js';
import { ColourPicker } from './colour-picker.js';
import { ElementInspector, loadPanels } from './element-inspector.js';
import { editTree } from './edit.js';
import { commands, runCommand } from './commands.js';
import { isTreeSlide, resetToLayout } from './tree.js';
import { convertAll, convertSummary } from './convert-all.js';

// Default follows the theme role. The old white and teal values still stored on some slides also read as Default.
// The other swatches are the deck's active palette (deck.theme), refreshed by syncBackground().
const SWATCHES = [
  { slot: '', label: 'Default' },
  { slot: 'paper', label: 'Paper' },
  { slot: 'ink', label: 'Ink' },
  { slot: 'a1', label: 'Accent 1' },
  { slot: 'a2', label: 'Accent 2' },
  { slot: 'a3', label: 'Accent 3' },
];
const MEDIA_BG_SWATCHES = [
  { slot: '', value: '', label: 'None' },
  { slot: 'white', value: '#ffffff', label: 'White' },
  { slot: 'paper', label: 'Paper' },
  { slot: 'ink', label: 'Ink' },
  { slot: 'a1', label: 'Accent 1' },
  { slot: 'a2', label: 'Accent 2' },
  { slot: 'a3', label: 'Accent 3' },
];
const SLOT_SWATCHES = [
  { slot: 'paper', label: 'Paper' },
  { slot: 'ink', label: 'Ink' },
  { slot: 'a1', label: 'Accent 1' },
  { slot: 'a2', label: 'Accent 2' },
  { slot: 'a3', label: 'Accent 3' },
];
const COLOUR_TWEAKS = [
  { key: 'smallMarkColor', label: 'Small stars', autoTip: 'Deck default (Accent 3)' },
  { key: 'labelColor', label: 'Subtitle', autoTip: 'Role default' },
  { key: 'bodyColor', label: 'Body text', autoTip: 'Role default (Accent 1 on light grounds)' },
];

// What each tweak reads as when the slide doesn't set it, from the composition, #app deck tokens and css/talk.css.
const cssPx = (name, fallback) => {
  const host = typeof document !== 'undefined' ? (document.getElementById('app') || document.documentElement) : null;
  const v = host ? parseFloat(getComputedStyle(host).getPropertyValue(name)) : NaN;
  return Number.isFinite(v) ? v : fallback;
};
export const TWEAK_DEFAULTS = {
  titleSize: (s) => slottedDefaultSize(s, 'title') ?? (s.kind === 'title' || s.kind === 'divider' ? cssPx('--heading-title-size', 96) : cssPx('--heading-content-size', 60)),
  subSize: (s) => slottedDefaultSize(s, 'sub') ?? (s.kind === 'title' ? cssPx('--byline-size', 22) : s.kind === 'divider' ? cssPx('--body-size', 24) : cssPx('--sub-size', 24)),
  bodySize: (s) => slottedDefaultSize(s, 'body') ?? (layoutOf(s) === 'cards' ? 19 : cssPx('--body-size', 24)),
  splitRatio: (s) => (isSplitPanel(s) ? 50 : layoutOf(s) === 'split-left' ? 55 : 45),
  mediaPad: (s) => (isSplitPanel(s) ? 48 : 0),
  bodyOpacity: () => 100,
  copyOpacity: () => 100,
  bulletSize: () => 60,
  align: (s) => (layoutOf(s) === 'center' ? 'center' : 'left'),
  bodyAlign: () => '',
  valign: (s) => (layoutOf(s) === 'two-up' || layoutOf(s) === 'media-overlay' || layoutOf(s) === 'cards' || (layoutOf(s) === 'stack' && (s.media || s.mediaSrc || s.html)) ? 'top' : 'center'),
  mediaFit: (s) => (layoutOf(s) === 'media-bleed' || layoutOf(s) === 'media-overlay' ? 'cover' : 'contain'),
  titleFont: () => '',
  bodyFont: () => '',
  markShape: () => '',
  mark: () => '',
  mediaStyle: () => '',
  mediaEdge: () => '',
};

export function visibleTweaks(s) {
  const divider = s.kind === 'divider';
  const slotted = isSlottedScene(s.html);
  const textOn = !divider && (slotted || !textHidden(s));
  const layout = layoutOf(s);
  const isSplit = !divider && (layout === 'split-right' || layout === 'split-left');
  return {
    titleFont: divider || textOn,
    bodyFont: textOn,
    titleSize: divider || textOn,
    subSize: (divider || textOn) && Boolean(s.sub),
    bodySize: textOn && Boolean(s.body),
    align: textOn && !slotted,
    bodyAlign: textOn && !slotted && Boolean(s.body),
    valign: textOn && !slotted,
    splitRatio: isSplit,
    mediaBg: isSplit,
    mediaFit: !divider && Boolean(mediaTypeOf(s) || (layout === 'two-up' && mediaTypeOf(s, '2'))),
    mediaPad: !divider && Boolean(mediaTypeOf(s) || s.html || (layout === 'two-up' && mediaTypeOf(s, '2'))),
    markShape: true,
    mark: true,
    mediaStyle: !divider && Boolean(mediaTypeOf(s)),
    mediaEdge: isSplit && Boolean(mediaTypeOf(s)),
    smallMarkColor: true,
    labelColor: divider || textOn,
    bodyColor: textOn && Boolean(s.body),
    bodyOpacity: textOn && Boolean(s.body),
    copyOpacity: textOn && !slotted,
    bulletSize: textOn && /^\s*[-*] /m.test(s.body || ''),
  };
}
const SLIDERS = [
  { key: 'titleSize', label: 'Title', unit: 'px' },
  { key: 'subSize', label: 'Subtitle', unit: 'px' },
  { key: 'bodySize', label: 'Body', unit: 'px' },
  { key: 'bodyOpacity', label: 'Body opacity', unit: '%' },
  { key: 'copyOpacity', label: 'Text opacity', unit: '%' },
  { key: 'bulletSize', label: 'Bullet stars', unit: '%' },
  { key: 'splitRatio', label: 'Split', unit: '%' },
  { key: 'mediaPad', label: 'Padding', unit: 'px' },
];
const FONT_LABELS = { allo: 'Allo', lyon: 'Lyon', family: 'Family' };
const FONT_OPTIONS = [['', 'Deck'], ['allo', 'Allo'], ['lyon', 'Lyon'], ['family', 'Family']];
const SHAPE_OPTIONS = [['', 'Auto'], ...THEME_SHAPES.map((s) => [s, THEME_SHAPE_LABELS[s] || s])];
const CHOICES = [
  { key: 'titleFont', label: 'Title font', options: FONT_OPTIONS, font: true },
  { key: 'bodyFont', label: 'Body font', options: FONT_OPTIONS, font: true },
  { key: 'align', label: 'Align', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
  { key: 'bodyAlign', label: 'Body align', options: [['', 'Auto'], ['left', 'Left'], ['center', 'Center'], ['right', 'Right']], toggle: true, fit: true },
  { key: 'valign', label: 'Vertical', options: [['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']] },
  { key: 'mediaFit', label: 'Fit', options: [['contain', 'Contain'], ['cover', 'Cover']] },
  { key: 'markShape', label: 'Star mark', options: SHAPE_OPTIONS, toggle: true, fit: true },
  { key: 'mark', label: 'Mark', options: [['', 'Show'], ['none', 'Hide']], toggle: true, fit: true },
  { key: 'mediaStyle', label: 'Image', options: [['', 'Plain'], ['framed', 'Framed']], toggle: true, fit: true },
  { key: 'mediaEdge', label: 'Edge', options: [['', 'Inset'], ['bleed', 'Bleed']], toggle: true, fit: true },
];

const MEDIA_TYPES = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|m4v)(\?|#|$)/i;

export const SECTION_STORAGE_KEY = 'lgtm:inspector-sections';
export const SECTION_DEFAULTS = Object.freeze({
  content: true,
  layout: true,
  tweaks: true,
  media: true,
  transition: true,
  theme: false,
  markup: false,
});

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function loadSectionState(storage = defaultStorage()) {
  const state = { ...SECTION_DEFAULTS };
  if (!storage) return state;
  try {
    const raw = storage.getItem(SECTION_STORAGE_KEY);
    if (!raw) return state;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return state;
    for (const key of Object.keys(SECTION_DEFAULTS)) {
      if (typeof parsed[key] === 'boolean') state[key] = parsed[key];
    }
  } catch { /* ignore unreadable or malformed storage */ }
  return state;
}

export function saveSectionState(state, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    const out = {};
    for (const key of Object.keys(SECTION_DEFAULTS)) {
      out[key] = typeof state?.[key] === 'boolean' ? state[key] : SECTION_DEFAULTS[key];
    }
    storage.setItem(SECTION_STORAGE_KEY, JSON.stringify(out));
    return true;
  } catch {
    return false;
  }
}

export function validMediaSrc(src) {
  if (!src) return true;
  if (src.startsWith('//')) return false;
  const scheme = src.match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || /^https?$/i.test(scheme[1]);
}

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
};

function autosize(ta) {
  if (CSS.supports('field-sizing', 'content')) return;
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight + 2}px`;
}

export class Inspector {
  constructor({ root, store, canvas = null, onUpload, onDuplicate, onDelete }) {
    this.root = root;
    this.store = store;
    this.canvas = canvas;
    this.onUpload = onUpload;
    this.onDuplicate = onDuplicate;
    this.onDelete = onDelete;
    this.id = null;
    this.fields = {};
    this.sections = {};
    this.sectionState = loadSectionState();
    this.build();
    this.buildElementMode();
    store.addEventListener('change', (e) => {
      if (!e.detail.ids || e.detail.ids.includes(this.id) || e.detail.reorder) this.refresh();
      this.refreshElement();
    });
    store.addEventListener('replace', (e) => { this.refresh(e.detail?.source === 'remote'); this.refreshElement(); });
  }

  // --- element mode: a non-empty canvas selection swaps the slide form for the element panels ------------------

  buildElementMode() {
    this.elementRoot = h('div', { class: 'el-insp', 'aria-label': 'Selected elements' });
    this.root.append(this.elementRoot);
    if (!this.canvas) return;
    this.element = new ElementInspector({
      root: this.elementRoot, store: this.store, canvas: this.canvas, editTree,
      runCommand: (name) => runCommand(name, this.canvas.commandCtx()),
      hasCommand: (name) => commands.has(name),
    });
    this.canvas.addEventListener('selection', () => this.syncMode());
    loadPanels().then(() => this.element.refresh(true));
  }

  syncMode() {
    const sel = this.canvas?.selection;
    const on = Boolean(sel && sel.slideId && sel.ids?.length);
    this.element?.show(on ? { slideId: sel.slideId, ids: sel.ids } : null);
    this.root.classList.toggle('is-element', on && Boolean(this.element?.active));
  }

  // After the canvas has redrawn for the same change, so computed values read the new DOM.
  refreshElement() {
    if (!this.element?.active || this.elementQueued) return;
    this.elementQueued = true;
    queueMicrotask(() => {
      this.elementQueued = false;
      this.element.refresh();
      this.root.classList.toggle('is-element', this.element.active);
    });
  }

  get slide() { return this.id ? this.store.find(this.id) : null; }

  show(id) {
    if (id !== this.id) {
      this.mediaBgPicker?.close();
      this.store.breakCoalescing();
    }
    this.id = id;
    this.refresh(true);
  }

  set(field, value, { coalesce = true } = {}) {
    const id = this.id;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (!s) return;
      if (value === '' || value == null) {
        // Optional fields disappear when cleared; required ones stay as empty text.
        if (field === 'title' || field === 'notes') s[field] = '';
        else delete s[field];
      } else s[field] = value;
    }, { key: coalesce ? `field:${id}:${field}` : null, detail: { ids: [id], source: 'inspector' } });
  }

  // --- construction -------------------------------------------------------------

  textField(name, label, { multiline = false, rows = 1, placeholder = '', mono = false } = {}) {
    const id = `f-${name}`;
    const input = multiline
      ? h('textarea', { id, rows, placeholder, spellcheck: mono ? 'false' : 'true', class: mono ? 'mono' : null })
      : h('input', { id, type: 'text', placeholder, autocomplete: 'off' });
    input.addEventListener('input', () => {
      this.set(name, input.value);
      if (multiline) autosize(input);
    });
    input.addEventListener('blur', () => this.store.breakCoalescing());
    const labelEl = h('label', { for: id }, label);
    const group = h('div', { class: 'field' }, labelEl, input);
    this.fields[name] = { input, group, label: labelEl };
    return group;
  }

  collapsibleSection(key, title, children, { action = null, className = '', ariaLabel = null } = {}) {
    const panelId = `insp-section-${key}`;
    const open = Boolean(this.sectionState[key]);
    const trigger = h('button', {
      type: 'button',
      class: 'disclosure-trigger',
      'aria-expanded': String(open),
      'aria-controls': panelId,
      onclick: () => this.setSectionOpen(key, !this.sectionState[key]),
    }, icon('chevron'), h('span', { class: 'disclosure-title' }, title));
    const head = h('div', { class: 'disclosure-head' }, trigger, action);
    const content = h('div', { class: 'disclosure-content' }, children);
    const panel = h('div', { id: panelId, class: 'disclosure-panel', inert: !open }, content);
    const cls = ['insp-section', 'disclosure', open ? 'is-open' : '', className].filter(Boolean).join(' ');
    const el = h('section', { class: cls, 'data-section': key, 'aria-label': ariaLabel || title }, head, panel);
    this.sections[key] = { el, trigger, panel, content };
    return el;
  }

  setSectionOpen(key, open, { persist = true } = {}) {
    const next = Boolean(open);
    this.sectionState[key] = next;
    const sec = this.sections[key];
    if (sec) {
      sec.trigger.setAttribute('aria-expanded', String(next));
      sec.panel.inert = !next;
      sec.el.classList.toggle('is-open', next);
      if (next) {
        for (const ta of sec.content.querySelectorAll('textarea')) autosize(ta);
      }
    }
    if (key === 'tweaks' && !next) this.mediaBgPicker?.close();
    if (persist) saveSectionState(this.sectionState);
  }

  build() {
    this.empty = h('div', { class: 'insp-empty' },
      h('div', { class: 'field' },
        h('label', { for: 'f-deck-title' }, 'Deck title'),
        this.deckTitle = h('input', { id: 'f-deck-title', type: 'text', autocomplete: 'off' })),
      this.emptyNote = h('p', { class: 'muted' }),
      h('div', { class: 'field convert-all' },
        h('div', { class: 'field-head' },
          this.treeCount = h('span', { class: 'label' }),
          this.convertBtn = h('button', { type: 'button', class: 'link-btn', onclick: () => this.convertAll() }, 'Convert all slides')),
        this.convertNote = h('p', { class: 'muted hint', 'aria-live': 'polite', hidden: true })));
    this.deckTitle.addEventListener('input', () => {
      const v = this.deckTitle.value;
      this.store.change((d) => { d.title = v; }, { key: 'deck-title', detail: { ids: [] } });
    });

    // Header: position and slide actions.
    this.position = h('span', { class: 'insp-position' });
    this.dupBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Duplicate slide', 'data-tip': 'Duplicate  ⌘D', onclick: () => this.onDuplicate(this.id) }, icon('duplicate'));
    this.delBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Delete slide', 'data-tip': 'Delete  ⌫', onclick: () => this.onDelete(this.id) }, icon('trash'));
    const head = h('div', { class: 'insp-head' }, this.position, h('div', { class: 'insp-actions' }, this.dupBtn, this.delBtn));

    // Speaker notes: always visible directly below the slide header.
    const notes = h('section', { class: 'insp-section notes-section', 'aria-label': 'Speaker notes' },
      this.textField('notes', 'Speaker notes', { multiline: true, rows: 5, placeholder: 'What you want to say on this slide…' }));

    this.kindGroup = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Kind' },
      KINDS.map((k) => h('button', {
        type: 'button', role: 'radio', 'data-kind': k,
        onclick: () => this.set('kind', k, { coalesce: false }),
      }, KIND_LABELS[k])));
    this.kindGroup.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const i = KINDS.indexOf(this.slide?.kind);
      const next = KINDS[(i + (e.key === 'ArrowRight' ? 1 : KINDS.length - 1)) % KINDS.length];
      this.set('kind', next, { coalesce: false });
      this.kindGroup.querySelector(`[data-kind="${next}"]`).focus();
    });

    // Composition: where text and media sit. Stack is the default and is stored as no layout.
    this.layoutGroup = h('div', { class: 'segmented layouts', role: 'radiogroup', 'aria-label': 'Composition' },
      LAYOUTS.map((l) => h('button', {
        type: 'button', role: 'radio', 'data-layout': l,
        onclick: () => this.set('layout', l === 'stack' ? '' : l, { coalesce: false }),
      }, layoutIcon(l), h('span', { class: 'layout-label' }, LAYOUT_LABELS[l]))));
    this.layoutGroup.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
      if (!step) return;
      e.preventDefault();
      const i = LAYOUTS.indexOf(layoutOf(this.slide || {}));
      const next = LAYOUTS[(i + step + LAYOUTS.length) % LAYOUTS.length];
      this.set('layout', next === 'stack' ? '' : next, { coalesce: false });
      this.layoutGroup.querySelector(`[data-layout="${next}"]`).focus();
    });
    this.hideText = h('input', { type: 'checkbox', id: 'f-hideText' });
    this.hideText.addEventListener('change', () => this.set('hideText', this.hideText.checked || '', { coalesce: false }));
    this.treeNote = h('div', { class: 'tree-note', hidden: true },
      h('p', { class: 'muted hint' }, 'Free-form slide'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => this.resetToLayout() }, 'Reset to layout'));
    this.layoutField = h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Composition'), this.layoutGroup, this.treeNote,
      h('label', { class: 'check', for: 'f-hideText' }, this.hideText, 'Hide text on slide'));

    this.contentSection = this.collapsibleSection('content', 'Content', [
      this.textField('title', 'Title', { multiline: true, rows: 1, placeholder: 'Newline for a break; *phrase* for lighter emphasis.' }),
      this.textField('sub', 'Subtitle', { multiline: true, rows: 1 }),
      this.textField('body', 'Body', { multiline: true, rows: 3, placeholder: 'Blank line starts a paragraph. Start a line with “- ” for a bullet.' }),
    ]);

    this.layoutSection = this.collapsibleSection('layout', 'Layout', [
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Kind'), this.kindGroup),
      this.layoutField,
    ]);

    this.tweaks = this.buildTweaks();
    this.media = this.buildMedia();

    this.bgGroup = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Background' },
      SWATCHES.map((s) => h('button', {
        type: 'button', role: 'radio', class: 'swatch', 'data-slot': s.slot, 'data-value': s.slot, 'aria-label': s.label, 'data-tip': s.label,
        onclick: (e) => this.set('background', e.currentTarget.dataset.slot, { coalesce: false }),
      })),
      this.bgCustom = h('input', { type: 'color', class: 'swatch custom', 'aria-label': 'Custom background', 'data-tip': 'Custom' }));
    this.bgCustom.addEventListener('input', () => this.set('background', this.bgCustom.value));
    // Theme role: Auto follows the layout; a fixed role (e.g. Transition) picks its ground, text and marks.
    this.roleSelect = h('select', { id: 'f-themeRole' },
      h('option', { value: '' }, 'Auto'),
      THEME_ROLES.map((r) => h('option', { value: r }, THEME_ROLE_LABELS[r])));
    this.roleSelect.addEventListener('change', () => this.set('themeRole', this.roleSelect.value, { coalesce: false }));
    // Match image: take the ground from the image's edge so it continues past the frame.
    this.matchBtn = h('button', { type: 'button', class: 'link-btn', onclick: () => this.matchImage() }, 'Match image');
    this.matchHint = h('p', { class: 'muted hint', 'aria-live': 'polite', hidden: true });
    this.themeSection = this.collapsibleSection('theme', 'Theme & ground', [
      h('div', { class: 'field' }, h('label', { for: 'f-themeRole' }, 'Theme role'), this.roleSelect),
      h('div', { class: 'field' },
        h('div', { class: 'field-head' }, h('span', { class: 'label' }, 'Background'), this.matchBtn),
        this.bgGroup, this.matchHint),
    ]);

    // Smooth transition (Reveal.js auto-animate / Magic Move): on by default; uncheck for a crisp cut, or set a
    // shared Group name to morph text and custom scenes across a multi-slide sequence.
    this.morphPrev = h('input', { type: 'checkbox', id: 'f-morphPrev' });
    this.morphPrev.addEventListener('change', () => this.toggleAutoAnimate(this.morphPrev.checked));
    this.morphBadge = h('span', { class: 'morph-pill', hidden: true });
    this.animateInput = h('input', {
      id: 'f-animate', type: 'text', maxlength: String(ANIMATE_MAX),
      placeholder: 'Group name (optional)', autocomplete: 'off', spellcheck: 'false',
    });
    const commitAnimate = () => {
      const cleaned = this.animateInput.value.trim().replace(/[\x00-\x1f\x7f]/g, '').slice(0, ANIMATE_MAX);
      if (this.animateInput.value !== cleaned) this.animateInput.value = cleaned;
      const cur = animateOf(this.slide) || '';
      if (cleaned === cur) return;
      this.set('animate', cleaned, { coalesce: false });
    };
    this.animateInput.addEventListener('change', commitAnimate);
    this.animateInput.addEventListener('blur', commitAnimate);
    this.animateInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitAnimate(); this.animateInput.blur(); }
    });
    this.transitionSection = this.collapsibleSection('transition', 'Smooth transition', [
      h('div', { class: 'field' },
        h('label', { class: 'check', for: 'f-morphPrev' }, this.morphPrev, 'Magic Move'),
        h('div', { class: 'morph-group-row' },
          h('label', { class: 'morph-group-label', for: 'f-animate' }, 'Group'),
          this.animateInput)),
    ], { action: this.morphBadge, className: 'morph-section' });

    this.htmlDetails = this.collapsibleSection('markup', 'Custom HTML or SVG', [
      this.textField('html', 'Markup', { multiline: true, rows: 6, mono: true, placeholder: '<svg viewBox="0 0 1200 500">…</svg>' }),
      h('p', { class: 'muted hint' }, 'HTML and SVG render in an isolated frame. Styles are supported; scripts cannot run.'),
    ]);
    this.htmlToggle = this.sections.markup.trigger;
    this.htmlPanel = this.sections.markup.panel;

    const sections = h('div', { class: 'insp-sections' },
      this.contentSection, this.layoutSection, this.tweaks, this.media, this.transitionSection, this.themeSection, this.htmlDetails);

    this.form = h('div', { class: 'insp-form' }, head, notes, sections);
    this.root.replaceChildren(this.empty, this.form);
  }

  // Convert every slide still drawn from its fields, after checking each one renders the same (js/convert-all.js).
  async convertAll() {
    if (this.converting) return;
    this.converting = true;
    this.convertBtn.disabled = true;
    this.convertNote.hidden = false;
    try {
      const result = await convertAll(this.store, {
        parent: this.root.closest('#app') || document.body,
        progress: (done, total) => { this.convertNote.textContent = `Checking ${done} of ${total}…`; },
      });
      this.convertNote.textContent = convertSummary(result);
    } catch (err) {
      this.convertNote.textContent = `Couldn't convert: ${err.message}`;
    } finally {
      this.converting = false;
      this.refresh();
    }
  }

  resetToLayout() {
    const id = this.id;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (s) resetToLayout(s);
    }, { key: null, detail: { ids: [id], source: 'inspector' } });
  }

  toggleAutoAnimate(enabled) {
    if (!this.slide) return;
    this.store.breakCoalescing();
    this.set('animate', enabled ? '' : false, { coalesce: false });
  }

  // --- typography and layout tweaks (slide.style) ------------------------------------------------------------

  setStyle(patch, coalesceKey = null) {
    const id = this.id;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (s) patchStyle(s, patch);
    }, { key: coalesceKey, detail: { ids: [id], source: 'inspector' } });
  }

  // A value equal to what the slide shows anyway is stored as nothing, so the slide keeps following its defaults.
  chooseStyle(key, value, coalesceKey = null) {
    const s = this.slide;
    if (!s) return;
    this.setStyle({ [key]: value === TWEAK_DEFAULTS[key](s) ? null : value }, coalesceKey);
  }

  buildTweaks() {
    this.sliders = {};
    this.choices = {};
    const rows = [];
    for (const { key, label, unit } of SLIDERS) {
      const [min, max] = STYLE_NUMBERS[key];
      const input = h('input', { type: 'range', id: `f-style-${key}`, min, max, step: 1 });
      const value = h('output', { class: 'tweak-value', for: `f-style-${key}` });
      const reset = h('button', {
        type: 'button', class: 'icon-btn tweak-reset', 'aria-label': `Reset ${label.toLowerCase()}${key === 'mediaPad' ? ' padding' : /Opacity$/.test(key) ? '' : ' size'}`,
        onclick: () => { this.store.breakCoalescing(); this.setStyle({ [key]: null }); },
      }, icon('reset'));
      input.addEventListener('input', () => this.chooseStyle(key, Number(input.value), `style:${this.id}:${key}`));
      input.addEventListener('change', () => this.store.breakCoalescing());
      const row = h('div', { class: 'tweak-row' }, h('label', { for: `f-style-${key}` }, label), input, value, reset);
      this.sliders[key] = { input, value, reset, row, unit };
      rows.push(row);
    }
    for (const { key, label, options, font, toggle, fit } of CHOICES) {
      const group = h('div', {
        class: `segmented tweak-choice${font ? ' tweak-font' : ''}${fit ? ' tweak-fit' : ''}`,
        role: 'radiogroup',
        'aria-label': label,
        style: fit ? undefined : `grid-template-columns: repeat(${options.length}, minmax(0, 1fr))`,
      },
        options.map(([value, text]) => h('button', {
          type: 'button', role: 'radio', 'data-value': value,
          onclick: () => {
            this.store.breakCoalescing();
            const current = this.slide?.style?.[key] ?? TWEAK_DEFAULTS[key](this.slide);
            const next = (font || toggle) && value && current === value ? '' : value;
            if (next === current) return;
            this.chooseStyle(key, next);
          },
        }, text)));
      group.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !this.slide) return;
        e.preventDefault();
        const values = options.map(([v]) => v);
        const i = values.indexOf(this.slide.style?.[key] ?? TWEAK_DEFAULTS[key](this.slide));
        const next = values[(i + (e.key === 'ArrowRight' ? 1 : values.length - 1)) % values.length];
        this.chooseStyle(key, next);
        group.querySelector(`[data-value="${next}"]`).focus();
      });
      const row = h('div', { class: 'tweak-row' }, h('span', { class: 'label' }, label), group);
      this.choices[key] = { group, row };
    }
    // Media half background for split compositions: None clears the panel; White, palette slots or ColourPicker set it.
    this.mediaBgPicker = new ColourPicker({
      host: document.body,
      onInput: (hex) => this.setStyle({ mediaBg: hex.toLowerCase() }, `style:${this.id}:mediaBg`),
      onCommit: () => this.store.breakCoalescing(),
      onReset: () => {
        this.store.breakCoalescing();
        this.setStyle({ mediaBg: null });
        this.mediaBgPicker.close();
      },
      onClose: () => this.mediaBgCustom?.setAttribute('aria-expanded', 'false'),
    });
    document.addEventListener('pointerdown', (e) => {
      if (!this.mediaBgPicker.isOpen) return;
      if (!this.mediaBgPicker.contains(e.target) && !this.mediaBgCustom.contains(e.target)) this.mediaBgPicker.close();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!this.mediaBgPicker.isOpen || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.mediaBgPicker.close({ refocus: true, cancel: true });
    }, true);
    this.mediaBgCustom = h('button', {
      type: 'button', role: 'radio', class: 'swatch custom-btn', 'aria-label': 'Custom media half colour',
      'aria-expanded': 'false', 'data-tip': 'Custom',
      onclick: () => {
        if (this.mediaBgPicker.isOpen) { this.mediaBgPicker.close(); return; }
        const cur = (this.slide?.style?.mediaBg || '').trim().toLowerCase();
        const hex = this.resolveMediaBgHex(cur);
        this.mediaBgCustom.setAttribute('aria-expanded', 'true');
        this.mediaBgPicker.open({
          id: 'mediaBg',
          label: 'Media half',
          hex,
          canReset: Boolean(cur),
          anchor: this.mediaBgCustom,
          panel: this.root,
        });
      },
    });
    this.mediaBgGroup = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Media half' },
      MEDIA_BG_SWATCHES.map((s) => h('button', {
        type: 'button', role: 'radio', class: 'swatch',
        'data-slot': s.slot, 'data-value': s.value ?? s.slot,
        'aria-label': s.label, 'data-tip': s.label,
        style: s.value ? `--swatch:${s.value}` : null,
        onclick: (e) => {
          this.mediaBgPicker.close();
          this.store.breakCoalescing();
          this.setStyle({ mediaBg: e.currentTarget.dataset.value || null });
        },
      })),
      this.mediaBgCustom);
    this.mediaBgRow = h('div', { class: 'tweak-row' }, h('span', { class: 'label' }, 'Media half'), this.mediaBgGroup);

    // Per-slide semantic colour slots: Auto follows deck/role defaults; palette swatches survive scheme switches.
    this.colourTweaks = {};
    for (const { key, label, autoTip } of COLOUR_TWEAKS) {
      const autoBtn = h('button', {
        type: 'button', role: 'radio', class: 'swatch-auto', 'data-slot': '', 'data-value': '',
        'aria-label': `${label}: Auto`, 'data-tip': autoTip,
        onclick: () => { this.store.breakCoalescing(); this.setStyle({ [key]: null }); },
      }, 'Auto');
      const slotBtns = SLOT_SWATCHES.map((sw) => h('button', {
        type: 'button', role: 'radio', class: 'swatch',
        'data-slot': sw.slot, 'data-value': sw.slot,
        'aria-label': `${label}: ${sw.label}`, 'data-tip': sw.label,
        onclick: () => { this.store.breakCoalescing(); this.setStyle({ [key]: sw.slot }); },
      }));
      const group = h('div', { class: 'swatches slot-swatches', role: 'radiogroup', 'aria-label': label }, autoBtn, ...slotBtns);
      group.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !this.slide) return;
        e.preventDefault();
        const values = ['', ...PALETTE_SLOTS];
        const cur = this.slide.style?.[key] || '';
        const i = Math.max(0, values.indexOf(cur));
        const next = values[(i + (e.key === 'ArrowRight' ? 1 : values.length - 1)) % values.length];
        this.store.breakCoalescing();
        this.setStyle({ [key]: next || null });
        group.querySelector(`[data-value="${next}"]`)?.focus();
      });
      const row = h('div', { class: 'tweak-row' }, h('span', { class: 'label' }, label), group);
      this.colourTweaks[key] = { group, row };
    }

    // Rows in reading order: per-slide typefaces, text sizes, alignment, then the composition's split, media and star.
    const order = [
      this.choices.titleFont, this.choices.bodyFont,
      this.sliders.titleSize, this.sliders.subSize, this.sliders.bodySize, this.sliders.bodyOpacity, this.sliders.copyOpacity, this.sliders.bulletSize,
      this.choices.align, this.choices.bodyAlign, this.choices.valign,
      this.sliders.splitRatio, { row: this.mediaBgRow }, this.choices.mediaFit, this.choices.mediaStyle, this.choices.mediaEdge, this.sliders.mediaPad,
      this.choices.markShape, this.choices.mark, this.colourTweaks.smallMarkColor, this.colourTweaks.labelColor, this.colourTweaks.bodyColor,
    ].map((r) => r.row);
    this.resetTweaksBtn = h('button', {
      type: 'button', class: 'link-btn disclosure-action',
      onclick: (e) => {
        e.stopPropagation();
        const id = this.id;
        this.mediaBgPicker.close();
        this.store.breakCoalescing();
        this.store.change((deck) => {
          const s = deck.slides.find((x) => x.id === id);
          if (s) resetTweaks(s);
        }, { detail: { ids: [id], source: 'inspector' } });
      },
    }, 'Reset tweaks');
    return this.collapsibleSection('tweaks', 'Typography & layout', [
      h('div', { class: 'tweak-rows' }, order),
    ], { action: this.resetTweaksBtn, className: 'tweaks', ariaLabel: 'Typography and layout' });
  }

  refreshTweaks(s) {
    const shown = visibleTweaks(s);
    const style = s.style || {};
    for (const [key, sl] of Object.entries(this.sliders)) {
      sl.row.hidden = !shown[key];
      const custom = typeof style[key] === 'number';
      const v = custom ? style[key] : TWEAK_DEFAULTS[key](s);
      if (document.activeElement !== sl.input) sl.input.value = String(v);
      sl.value.textContent = `${Math.round(v * 10) / 10}${sl.unit}`;
      sl.row.classList.toggle('is-custom', custom);
      sl.reset.hidden = !custom;
    }
    for (const [key, c] of Object.entries(this.choices)) {
      c.row.hidden = !shown[key];
      const value = style[key] ?? TWEAK_DEFAULTS[key](s);
      for (const b of c.group.children) {
        const on = b.dataset.value === value;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    }
    for (const [key, ct] of Object.entries(this.colourTweaks)) ct.row.hidden = !shown[key];
    this.mediaBgRow.hidden = !shown.mediaBg;
    if (!shown.mediaBg) this.mediaBgPicker.close();
    this.syncMediaBg();
    this.syncColourTweaks();
    this.syncHeadingFont();
    this.resetTweaksBtn.hidden = !hasTweaks(s);
    this.tweaks.hidden = !Object.values(shown).some(Boolean) && !hasTweaks(s);
  }

  syncColourTweaks() {
    const s = this.slide;
    if (!s || !this.colourTweaks) return;
    const palette = activeTheme().palette;
    const a3Fill = runtime.accentFill(palette)?.toLowerCase() || '';
    for (const [key, { group }] of Object.entries(this.colourTweaks)) {
      const cur = PALETTE_SLOTS.includes(s.style?.[key]) ? s.style[key] : '';
      for (const b of group.children) {
        const slot = b.dataset.slot;
        if (slot) {
          const colour = (slot === 'a3' ? (palette.a3 || a3Fill) : palette[slot])?.toLowerCase() || '';
          b.hidden = !colour;
          b.style.setProperty('--swatch', colour);
        }
        const on = b.dataset.value === cur;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    }
  }

  resolveMediaBgHex(cur) {
    if (PALETTE_SLOTS.includes(cur)) {
      const palette = activeTheme().palette;
      return (palette[cur] || palette.a1 || palette.paper || '#ffffff').toLowerCase();
    }
    return /^#[0-9a-f]{6}$/.test(cur) ? cur : '#ffffff';
  }

  // Media half swatches: None, White, active palette slots (stored as slot tokens), and Custom (ColourPicker).
  syncMediaBg() {
    const s = this.slide;
    if (!s || !this.mediaBgGroup) return;
    const palette = activeTheme().palette;
    for (const b of this.mediaBgGroup.querySelectorAll('[data-slot]')) {
      const slot = b.dataset.slot;
      if (!slot || slot === 'white') continue;
      const colour = palette[slot]?.toLowerCase() || '';
      b.dataset.value = slot;
      b.dataset.hex = colour;
      b.hidden = !colour;
      b.style.setProperty('--swatch', colour);
    }
    const cur = (s.style?.mediaBg || '').trim().toLowerCase();
    const isSlot = PALETTE_SLOTS.includes(cur);
    let matched = false;
    for (const b of this.mediaBgGroup.querySelectorAll('[data-slot]')) {
      const on = !b.hidden && !matched && (isSlot
        ? b.dataset.value === cur
        : (b.dataset.value === cur || (Boolean(b.dataset.hex) && b.dataset.hex === cur)));
      matched ||= on;
      b.setAttribute('aria-checked', String(on));
    }
    const isCustom = !matched && Boolean(cur) && !isSlot;
    this.mediaBgCustom.setAttribute('aria-checked', String(isCustom));
    if (isCustom) this.mediaBgCustom.style.setProperty('--swatch', cur);
    else this.mediaBgCustom.style.removeProperty('--swatch');
    if (this.mediaBgPicker.isOpen) this.mediaBgPicker.sync({ hex: this.resolveMediaBgHex(cur), canReset: Boolean(cur) });
  }

  // Keep the Deck option tooltips and untuned size defaults in step with the deck's current typography.
  syncHeadingFont() {
    const deckTitle = FONT_LABELS[headingFontOf(this.store.deck)] || 'Allo';
    const titleDeckBtn = this.choices.titleFont?.group.querySelector('[data-value=""]');
    if (titleDeckBtn) titleDeckBtn.title = `Inherit deck title font (${deckTitle})`;
    const deckBody = FONT_LABELS[bodyFontOf(this.store.deck)] || 'Allo';
    const bodyDeckBtn = this.choices.bodyFont?.group.querySelector('[data-value=""]');
    if (bodyDeckBtn) bodyDeckBtn.title = `Inherit deck body font (${deckBody})`;
    const s = this.slide;
    if (!s) return;
    const style = s.style || {};
    for (const key of ['titleSize', 'subSize', 'bodySize']) {
      const sl = this.sliders[key];
      if (!sl || typeof style[key] === 'number') continue;
      const v = TWEAK_DEFAULTS[key](s);
      if (document.activeElement !== sl.input) sl.input.value = String(v);
      sl.value.textContent = `${Math.round(v * 10) / 10}${sl.unit}`;
    }
  }

  // One media well per slot: '' is the main image or video, '2' the second one for two-up.
  buildWell(slot) {
    const w = {};
    w.fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime', hidden: true });
    w.fileInput.addEventListener('change', () => {
      const f = w.fileInput.files[0];
      w.fileInput.value = '';
      if (f) this.onUpload(this.id, f, slot);
    });

    w.preview = h('div', { class: 'media-preview' });
    w.srcInput = h('input', { type: 'text', id: `f-mediaSrc${slot}`, placeholder: 'Paste an image or video URL', autocomplete: 'off', spellcheck: 'false' });
    w.srcError = h('p', { class: 'field-error', role: 'alert', hidden: true });
    const commitSrc = () => {
      const v = w.srcInput.value.trim();
      const s = this.slide;
      if (!s || v === (s[`mediaSrc${slot}`] || '')) return;
      if (!validMediaSrc(v)) {
        w.srcError.textContent = 'Use a web address (https://…) or a path such as /assets/chart.png.';
        w.srcError.hidden = false;
        return;
      }
      w.srcError.hidden = true;
      this.setMedia(v, undefined, slot);
    };
    w.srcInput.addEventListener('change', commitSrc);
    w.srcInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitSrc(); } });

    w.uploadBtn = h('button', { type: 'button', class: 'btn', onclick: () => w.fileInput.click() }, icon('upload'), 'Upload');
    w.removeBtn = h('button', { type: 'button', class: 'btn quiet', onclick: () => this.setMedia('', undefined, slot) }, 'Remove');
    w.uploadState = h('p', { class: 'muted hint', 'aria-live': 'polite' });

    w.well = h('div', { class: 'media-well' },
      w.preview,
      h('div', { class: 'media-row' }, w.srcInput),
      h('div', { class: 'media-row' }, w.uploadBtn, w.removeBtn),
      w.uploadState, w.srcError, w.fileInput);

    // Drop a file anywhere on the well.
    w.well.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      w.well.classList.add('file-over');
    });
    w.well.addEventListener('dragleave', () => w.well.classList.remove('file-over'));
    w.well.addEventListener('drop', (e) => {
      e.preventDefault();
      w.well.classList.remove('file-over');
      const f = e.dataTransfer.files[0];
      if (f) this.onUpload(this.id, f, slot);
    });
    w.field = h('div', { class: 'field' }, h('label', { for: `f-mediaSrc${slot}` }, slot ? 'Second image or video' : 'Image or video'), w.well);
    return w;
  }

  buildMedia() {
    this.wells = { '': this.buildWell(''), 2: this.buildWell('2') };
    return this.collapsibleSection('media', 'Media', [
      this.textField('media', 'Placeholder', { multiline: true, rows: 1, placeholder: 'Describe the visual still to come' }),
      this.wells[''].field, this.wells[2].field,
      this.textField('mediaCaption', 'Caption', { multiline: true, rows: 1, placeholder: 'Small label above the image' }),
    ]);
  }

  setMedia(src, type, slot = '') {
    const id = this.id;
    const [srcKey, typeKey] = [`mediaSrc${slot}`, `mediaType${slot}`];
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (!s) return;
      if (!src) { delete s[srcKey]; delete s[typeKey]; return; }
      s[srcKey] = src;
      const t = type || (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src) ? 'video' : MEDIA_TYPES.test(src) ? 'image' : s[typeKey] || 'image');
      s[typeKey] = t;
    }, { detail: { ids: [id], source: 'inspector' } });
  }

  setUploadState(text, slot = '') {
    const w = this.wells[slot];
    w.uploadState.textContent = text || '';
    w.uploadState.classList.toggle('is-error', /couldn/i.test(text || ''));
  }

  async matchImage() {
    const s = this.slide;
    if (!s || mediaTypeOf(s) !== 'image') return;
    const { id } = s;
    const src = s.mediaSrc;
    this.matchHint.hidden = true;
    this.matchBtn.disabled = true;
    try {
      const colour = await sampleImageEdge(src);
      // Ignore a result for a slide or image that has since changed.
      if (this.id === id && this.slide?.mediaSrc === src) this.set('background', colour, { coalesce: false });
    } catch (err) {
      if (this.id === id) {
        this.matchHint.textContent = err.message;
        this.matchHint.hidden = false;
      }
    } finally {
      this.matchBtn.disabled = false;
    }
  }

  // --- refresh -----------------------------------------------------------------

  refresh(force = false) {
    const s = this.slide;
    this.root.classList.toggle('has-slide', Boolean(s));
    if (!s) {
      this.id = null;
      if (document.activeElement !== this.deckTitle) this.deckTitle.value = this.store.deck?.title || '';
      const n = this.store.deck?.slides.length || 0;
      this.emptyNote.textContent = `${n} slides. Select one to edit it, or double-click to work on it up close.`;
      const free = (this.store.deck?.slides || []).filter(isTreeSlide).length;
      this.treeCount.textContent = `${free} of ${n} free-form`;
      this.convertBtn.disabled = Boolean(this.converting) || free === n;
      return;
    }
    const i = this.store.indexOf(s.id);
    this.position.textContent = `Slide ${i + 1} of ${this.store.slides.length}`;
    this.delBtn.disabled = this.store.slides.length <= 1;

    for (const b of this.kindGroup.children) {
      const on = b.dataset.kind === s.kind;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }

    const layout = layoutOf(s);
    for (const b of this.layoutGroup.children) {
      const on = b.dataset.layout === layout;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    const tree = isTreeSlide(s);
    this.layoutGroup.hidden = tree;
    this.treeNote.hidden = !tree;
    const slotted = isSlottedScene(s.html);
    const textless = TEXTLESS_LAYOUTS.includes(layout) && !slotted;
    this.hideText.checked = textless || (!slotted && s.hideText === true);
    this.hideText.disabled = textless || slotted;

    const divider = s.kind === 'divider';
    this.layoutField.hidden = divider;
    this.fields.sub.label.textContent = divider ? 'Number' : 'Subtitle';
    this.fields.sub.input.placeholder = divider ? 'Shows the section number when empty' : '';
    this.fields.body.group.hidden = divider;
    this.media.hidden = divider;
    this.htmlDetails.hidden = divider && !s.html;

    for (const [name, f] of Object.entries(this.fields)) {
      if (document.activeElement === f.input && !force) continue;
      const v = s[name] ?? '';
      if (f.input.value !== v) f.input.value = v;
      if (f.input.tagName === 'TEXTAREA') autosize(f.input);
    }

    this.refreshTweaks(s);

    // Media
    if (force) { this.matchHint.hidden = true; }
    this.wells[2].field.hidden = layout !== 'two-up';
    for (const [slot, w] of Object.entries(this.wells)) {
      const src = s[`mediaSrc${slot}`] || '';
      if ((document.activeElement !== w.srcInput || force) && w.srcInput.value !== src) w.srcInput.value = src;
      if (force) { w.srcError.hidden = true; this.setUploadState('', slot); }
      w.removeBtn.hidden = !src;
      w.uploadBtn.lastChild.textContent = src ? 'Replace' : 'Upload';
      const type = mediaTypeOf(s, slot);
      const key = `${type}|${src}`;
      if (w.preview.dataset.key !== key) {
        w.preview.dataset.key = key;
        if (type === 'video') w.preview.replaceChildren(h('video', { src, muted: true, playsinline: true, preload: 'metadata', controls: true }));
        else if (type === 'image') w.preview.replaceChildren(h('img', { src, alt: '' }));
        else w.preview.replaceChildren(h('div', { class: 'media-drop' }, icon('image'), h('span', {}, 'Drop an image or video here')));
      }
    }
    this.matchBtn.hidden = divider || mediaTypeOf(s) !== 'image' || Boolean(s.html);

    // Theme role and background
    const role = THEME_ROLES.includes(s.themeRole) ? s.themeRole : '';
    if (this.roleSelect.value !== role) this.roleSelect.value = role;
    this.roleSelect.options[0].textContent = `Auto (${THEME_ROLE_LABELS[defaultRole(s)]})`;
    this.syncBackground();

    // Smooth transition (Magic Move: on by default unless animate === false)
    const animated = isAutoAnimated(s);
    const run = animateRunAt(this.store.slides, i);
    this.morphPrev.checked = animated;
    this.morphPrev.disabled = false;
    const animateVal = animateOf(s) || '';
    if ((document.activeElement !== this.animateInput || force) && this.animateInput.value !== animateVal) {
      this.animateInput.value = animateVal;
    }
    this.morphBadge.classList.toggle('is-cut', !animated);
    if (!animated) {
      this.morphBadge.textContent = 'Cut';
      this.morphBadge.hidden = false;
    } else if (run && run.length > 1) {
      this.morphBadge.textContent = `Stage ${run.stage} of ${run.length}`;
      this.morphBadge.hidden = false;
    } else if (run) {
      this.morphBadge.textContent = '1 slide';
      this.morphBadge.hidden = false;
    } else {
      this.morphBadge.hidden = true;
    }
  }

  // Background swatches: the active palette (stored as slot tokens), and which one (or the custom colour) the slide
  // uses. Matches both slot tokens and legacy hex colours. Called on every refresh and on colour-scheme changes.
  syncBackground() {
    const s = this.slide;
    if (!s) return;
    const palette = activeTheme().palette;
    for (const b of this.bgGroup.querySelectorAll('[data-slot]')) {
      if (!b.dataset.slot) continue;
      const colour = palette[b.dataset.slot]?.toLowerCase() || '';
      b.dataset.value = b.dataset.slot;
      b.dataset.hex = colour;
      b.hidden = !colour;
      b.style.setProperty('--swatch', colour);
    }
    const raw = (s.background || '').trim().toLowerCase();
    const bg = isLegacyBackground(raw) ? '' : raw;
    const isSlot = PALETTE_SLOTS.includes(bg);
    let matched = false;
    for (const b of this.bgGroup.querySelectorAll('[data-slot]')) {
      const on = !b.hidden && !matched && (isSlot
        ? b.dataset.slot === bg
        : (b.dataset.slot === '' ? bg === '' : Boolean(b.dataset.hex) && b.dataset.hex === bg));
      matched ||= on;
      b.setAttribute('aria-checked', String(on));
    }
    this.bgCustom.setAttribute('aria-checked', String(!matched && Boolean(bg) && !isSlot));
    const pickerHex = /^#[0-9a-f]{6}$/.test(bg) ? bg : isSlot ? (themeOf(s).background || '').toLowerCase() : '';
    if (/^#[0-9a-f]{6}$/.test(pickerHex)) this.bgCustom.value = pickerHex;
    this.syncMediaBg();
    this.syncColourTweaks();
  }

  focusTitle() {
    if (!this.sectionState.content) this.setSectionOpen('content', true);
    const t = this.fields.title.input;
    t.focus();
    t.select();
  }

  setMarkupOpen(open) {
    this.setSectionOpen('markup', open);
  }
}
