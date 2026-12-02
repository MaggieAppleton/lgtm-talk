// Element mode of the inspector: panels that edit the selected nodes' style (docs/editor-v2/spec.md 6.2).
// Panels register themselves (registerPanel) so later slices add Flex and List without editing this file. Each
// control reads the selection's shared value, shows Mixed when nodes differ and the computed value when unset,
// and writes canonical values through editTree (one undo step per gesture).

import { STYLE_PROPS, COLOUR_BASES, COLOUR_ALPHAS, colourCss, findNode, isTreeSlide, patchNodeStyle, patchStyle, resetToLayout, treeOf, walk } from './tree.js';

// --- registry ------------------------------------------------------------------------------------------------------

const PANELS = [];

/** Add or replace a panel. { id, title, order, applies(ctx), render(ctx) → Element, sync?(ctx, el), open? } */
export function registerPanel(panel) {
  if (!panel || typeof panel.id !== 'string' || typeof panel.render !== 'function') throw new TypeError('registerPanel needs an id and render()');
  const i = PANELS.findIndex((p) => p.id === panel.id);
  if (i >= 0) PANELS.splice(i, 1);
  PANELS.push({ order: 100, applies: () => true, ...panel });
  PANELS.sort((a, b) => a.order - b.order);
}

export const registeredPanels = () => PANELS.slice();

// Panels that live in their own files, loaded by the inspector. flex and list come from slices 5 and 6; a file that
// isn't there yet is skipped.
export const PANEL_FILES = ['layout', 'flex', 'type', 'list', 'fill', 'effects', 'css'];

export function loadPanels(base = './panels/') {
  return Promise.all(PANEL_FILES.map((name) => import(`${base}${name}.js`).catch(() => null)));
}

// --- reading the selection -------------------------------------------------------------------------------------------

export const MIXED = Symbol('mixed');
export const MARK_ID = 'mark';

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** undefined when no node sets it, MIXED when nodes differ (set on some only counts as different), else the value. */
export function sharedValue(styles, key) {
  if (!styles.length) return undefined;
  const first = styles[0]?.[key];
  return styles.every((st) => same(st?.[key], first)) ? first : MIXED;
}

/** The selected nodes, in pick order. The theme star reads as a node of type 'mark' holding tree.mark.style. */
export function selectedNodes(tree, ids) {
  const out = [];
  for (const id of ids || []) {
    if (id === MARK_ID) out.push({ id: MARK_ID, type: 'mark', style: tree?.mark?.style });
    else {
      const hit = tree && findNode(tree, id);
      if (hit) out.push(hit.node);
    }
  }
  return out;
}

/** Apply a style patch to every selected node in `tree` (in place). */
export function patchSelection(tree, ids, patch) {
  for (const id of ids) {
    if (id === MARK_ID) {
      const style = patchStyle(tree.mark?.style, patch);
      if (style) tree.mark = { ...(tree.mark || {}), style };
      else if (tree.mark) { delete tree.mark.style; if (!Object.keys(tree.mark).length) delete tree.mark; }
      continue;
    }
    const hit = findNode(tree, id);
    if (hit) patchNodeStyle(hit.node, patch);
  }
}

/** Remove every style from the selected nodes (Reset node). */
export function clearSelection(tree, ids) {
  for (const id of ids) {
    if (id === MARK_ID) { delete tree.mark; continue; }
    const hit = findNode(tree, id);
    if (hit) delete hit.node.style;
  }
}

/** Ancestors of a node, outermost first, then the node itself. */
export function pathOf(tree, id) {
  if (id === MARK_ID) return [{ id: MARK_ID, type: 'mark' }];
  const parents = new Map();
  walk(tree, (node, parent) => parents.set(node.id, { node, parent }));
  const chain = [];
  for (let cur = parents.get(id); cur; cur = cur.parent ? parents.get(cur.parent.id) : null) chain.unshift(cur.node);
  return chain;
}

const SLOT_LABELS = {
  copy: 'Column', title: 'Title', sub: 'Subtitle', body: 'Body', media: 'Media', media2: 'Media 2', pair: 'Two-up', html: 'Embed',
  'title-item': 'Title', 'sub-item': 'Subtitle', 'body-item': 'Item', 'body-item-title': 'Item title', 'body-item-desc': 'Item text',
};
const TYPE_LABELS = { frame: 'Group', text: 'Text', image: 'Image', video: 'Video', svg: 'SVG', media: 'Media', embed: 'Embed', mark: 'Star' };
const TAG_LABELS = { h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading', ul: 'List', ol: 'List', li: 'Item', figure: 'Figure', figcaption: 'Caption', blockquote: 'Quote' };

export function nodeLabel(node) {
  if (!node) return '';
  if (node.slot && SLOT_LABELS[node.slot]) return SLOT_LABELS[node.slot];
  if (node.type === 'frame' && /\bcustom-html\b/.test(node.class || '')) return 'Scene';
  if (node.tag && TAG_LABELS[node.tag]) return TAG_LABELS[node.tag];
  return TYPE_LABELS[node.type] || node.type;
}

// --- colour tokens ---------------------------------------------------------------------------------------------------

export const COLOUR_LABELS = { paper: 'Paper', ink: 'Ink', a1: 'Accent 1', a2: 'Accent 2', a3: 'Accent 3', fg: 'Text', bg: 'Ground', label: 'Label', mark: 'Mark' };

export function splitColour(token) {
  if (typeof token !== 'string') return null;
  const [base, alpha] = token.split('/');
  return COLOUR_BASES.includes(base) ? { base, alpha: alpha ? Number(alpha) : 100 } : null;
}

export const joinColour = (base, alpha) => (alpha >= 100 ? base : `${base}/${alpha}`);

export function colourLabel(token) {
  const c = splitColour(token);
  return c ? `${COLOUR_LABELS[c.base]}${c.alpha < 100 ? ` ${c.alpha}%` : ''}` : '';
}

// --- computed values (what an unset property shows) ---------------------------------------------------------------

const px = (s) => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
const round = (v, places = 1) => { const f = 10 ** places; return Math.round(v * f) / f; };

// Surface keys of a bound media node render on its image or video.
const SURFACE = new Set(['background', 'borderWidth', 'borderStyle', 'borderColor', 'borderSides', 'radius', 'shadow', 'fit', 'focus']);

function fontKey(family = '') {
  if (/Lyon/i.test(family)) return 'lyon';
  if (/Test Family/i.test(family)) return 'family';
  return 'allo';
}

/**
 * What a key reads as in the browser for an element whose style doesn't set it, in the vocabulary's own units
 * (px, %, em, a choice). Colours come back as the computed CSS colour string.
 */
export function computedValue(key, el, cs) {
  if (!el || !cs) return undefined;
  const size = px(cs.fontSize) || 16;
  switch (key) {
    case 'x': case 'y': return 0;
    case 'scale': return 1;
    case 'w': return round(el.offsetWidth ?? px(cs.width) ?? 0);
    case 'h': return round(el.offsetHeight ?? px(cs.height) ?? 0);
    case 'rotate': { const v = px(cs.rotate); return v == null ? 0 : round(v); }
    case 'position': return cs.position;
    case 'left': return round(px(cs.left) ?? 0);
    case 'top': return round(px(cs.top) ?? 0);
    case 'z': return cs.zIndex === 'auto' ? 'auto' : Number(cs.zIndex);
    case 'alignSelf': return { 'flex-start': 'start', 'flex-end': 'end', normal: 'auto' }[cs.alignSelf] || cs.alignSelf;
    case 'grow': return Number(cs.flexGrow) || 0;
    case 'font': return fontKey(cs.fontFamily);
    case 'fontSize': return round(size);
    case 'fontWeight': return Number(cs.fontWeight) || 400;
    case 'lineHeight': return cs.lineHeight === 'normal' ? 'normal' : round(px(cs.lineHeight) / size, 2);
    case 'tracking': return cs.letterSpacing === 'normal' ? 0 : round(px(cs.letterSpacing) / size, 3);
    case 'textAlign': return { start: 'left', end: 'right', justify: 'left' }[cs.textAlign] || cs.textAlign;
    case 'textWrap': { const v = cs.textWrapStyle || cs.textWrap || 'wrap'; return v === 'auto' ? 'wrap' : v.split(' ').pop(); }
    case 'color': return cs.color;
    case 'background': return cs.backgroundColor;
    case 'borderColor': return cs.borderTopColor;
    case 'bulletColor': return cs.getPropertyValue?.('--slide-small-mark')?.trim() || undefined;
    case 'borderWidth': { const v = px(cs.borderTopWidth); return !v || cs.borderTopStyle === 'none' ? 0 : v; }
    case 'borderStyle': return cs.borderTopStyle === 'none' ? 'solid' : cs.borderTopStyle;
    case 'borderSides': return 'all';
    case 'radius': return round(px(cs.borderTopLeftRadius) ?? 0);
    case 'shadow': return cs.boxShadow === 'none' ? 'none' : 'custom';
    case 'fit': return cs.objectFit;
    case 'focus': return 'center';
    case 'opacity': return Math.round((Number(cs.opacity) || 0) * 100);
    case 'blur': { const m = /blur\(([\d.]+)px\)/.exec(cs.filter || ''); return m ? Number(m[1]) : 0; }
    case 'blend': return cs.mixBlendMode;
    case 'display': return cs.display;
    default: return undefined;
  }
}

// --- DOM helpers -------------------------------------------------------------------------------------------------------

export const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
};

const isFocused = (el) => typeof document !== 'undefined' && document.activeElement === el;
const setClass = (el, cls, on) => (on ? el.classList.add(cls) : el.classList.remove(cls));

function resetButton(label, onclick) {
  return h('button', { type: 'button', class: 'ei-reset', 'aria-label': `Reset ${label}`, 'data-tip': 'Reset', onclick }, '×');
}

/** The state every control shows: the shared value, whether it's set, mixed, and what it computes to. */
export function readKey(ctx, key) {
  const value = ctx.value(key);
  return { value, mixed: value === MIXED, set: value !== undefined && value !== MIXED, computed: ctx.computedValue(key) };
}

// A labelled row: label, control, reset (shown on hover while the key is set). sync() updates its state classes.
export function row(label, control, { keys = [], hint = null } = {}) {
  let last = null;
  const reset = keys.length ? resetButton(label, () => last?.edit(Object.fromEntries(keys.map((k) => [k, null])), { key: null })) : null;
  const el = h('div', { class: 'ei-row', title: hint }, h('span', { class: 'ei-label' }, label), control.el, reset);
  return {
    el,
    sync(ctx) {
      last = ctx;
      const states = keys.map((k) => readKey(ctx, k));
      setClass(el, 'is-set', states.some((s) => s.set));
      setClass(el, 'is-mixed', states.some((s) => s.mixed));
      control.sync(ctx);
    },
  };
}

// --- controls --------------------------------------------------------------------------------------------------------
// Every control is { el, sync(ctx) } and is created with a ctx() getter, so events act on the current selection.

const fmtNumber = (v, places = 1) => (typeof v === 'number' ? String(round(v, places)) : v == null ? '' : String(v));

/**
 * A number input. `prefix` is a short label (X, W, °) that also scrubs the value when dragged sideways. Arrow keys
 * step (Shift ×10). An empty entry resets the key.
 */
export function numberField(ctx, { key, prefix = '', unit = '', step = 1, places, scrub = true, label = key, alt = null, patchFor = null }) {
  const spec = STYLE_PROPS[key];
  const dp = places ?? spec?.places ?? 0;
  const keyNow = () => (alt && alt.when(ctx()) ? alt.key : key);
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-label': label, 'data-key': key, 'data-alt-key': alt?.key });
  const pre = h('span', { class: `ei-prefix${scrub ? ' can-scrub' : ''}`, 'aria-hidden': 'true' }, prefix);
  const post = unit ? h('span', { class: 'ei-unit', 'aria-hidden': 'true' }, unit) : null;
  const reset = h('button', { type: 'button', class: 'ei-field-reset', 'aria-label': `Reset ${label}`, tabindex: '-1', onclick: () => ctx().edit({ [keyNow()]: null }, { key: null }) }, '×');
  const el = h('label', { class: 'ei-num' }, prefix ? pre : null, input, post, reset);

  const base = () => {
    const s = readKey(ctx(), keyNow());
    if (s.set && typeof s.value === 'number') return s.value;
    return typeof s.computed === 'number' ? s.computed : 0;
  };
  const write = (v, coalesce) => ctx().edit(patchFor && v != null ? patchFor(v, ctx()) : { [keyNow()]: v }, { key: coalesce });

  input.addEventListener('change', () => {
    const raw = input.value.trim();
    if (raw === '') { write(null, null); return; }
    const v = Number(raw.replace(/[^\d.+-]/g, ''));
    if (Number.isFinite(v)) write(v, null);
    else input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { input.blur(); return; }
    if (e.key === 'Escape') { input.value = ''; input.blur(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
    write(round(base() + d, dp), `${keyNow()}-step`);
  });

  if (scrub && prefix) {
    pre.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const start = base();
      const x0 = e.clientX;
      pre.setPointerCapture?.(e.pointerId);
      const move = (ev) => write(round(start + Math.round((ev.clientX - x0) / 2) * step * (ev.shiftKey ? 10 : 1), dp), `${keyNow()}-scrub`);
      const up = () => { pre.removeEventListener('pointermove', move); pre.removeEventListener('pointerup', up); ctx().store?.breakCoalescing?.(); };
      pre.addEventListener('pointermove', move);
      pre.addEventListener('pointerup', up);
    });
  }

  return {
    el,
    input,
    sync(c) {
      const s = readKey(c, keyNow());
      setClass(el, 'is-set', s.set);
      setClass(el, 'is-mixed', s.mixed);
      input.placeholder = s.mixed ? 'Mixed' : fmtNumber(s.computed, dp);
      if (!isFocused(input)) input.value = s.set ? fmtNumber(s.value, dp) : '';
    },
  };
}

/** Segmented chips for a choice. options: [[value, label]]; a value of null resets the key. */
export function chips(ctx, { key, options, label = key, write = null, current = null }) {
  const buttons = options.map(([value, text]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': 'false',
    onclick: () => (write ? write(value) : ctx().edit({ [key]: value }, { key: null })),
  }, text));
  const el = h('div', { class: 'ei-chips', role: 'radiogroup', 'aria-label': label, 'data-key': key }, buttons);
  return {
    el,
    sync(c) {
      const s = current ? current(c) : readKey(c, key);
      setClass(el, 'is-mixed', s.mixed);
      options.forEach(([value], i) => {
        const on = !s.mixed && s.set && same(s.value, value);
        buttons[i].setAttribute('aria-checked', String(on));
        setClass(buttons[i], 'is-computed', !s.set && !s.mixed && same(s.computed, value));
      });
    },
  };
}

/**
 * A select. options: [[value, label]] or { group: label, options: [...] }. The first entry stands for unset and
 * reads "Auto (computed)"; Mixed shows when nodes differ.
 */
export function selectField(ctx, { key, options, label = key, autoLabel = (c) => (c == null ? 'Auto' : `Auto (${c})`), parse = (v) => v }) {
  const auto = h('option', { value: '' }, 'Auto');
  const mixed = h('option', { value: '__mixed', disabled: true, hidden: true }, 'Mixed');
  const values = [];
  const opt = ([value, text]) => { values.push(value); return h('option', { value: String(value) }, text); };
  const children = options.map((o) => (Array.isArray(o) ? opt(o) : h('optgroup', { label: o.group }, o.options.map(opt))));
  const select = h('select', { 'aria-label': label, 'data-key': key }, auto, mixed, children);
  select.addEventListener('change', () => {
    if (select.value === '__mixed') return;
    ctx().edit({ [key]: select.value === '' ? null : parse(select.value) }, { key: null });
  });
  const el = h('div', { class: 'ei-select' }, select);
  return {
    el,
    select,
    sync(c) {
      const s = readKey(c, key);
      setClass(el, 'is-set', s.set);
      auto.textContent = autoLabel(s.computed);
      if (isFocused(select)) return;
      select.value = s.mixed ? '__mixed' : s.set && values.some((v) => same(v, s.value)) ? String(s.value) : '';
    },
  };
}

/** A two-state switch (Hide, aspect lock). */
export function toggle(ctx, { label, isOn, set, icon = null }) {
  const btn = h('button', { type: 'button', class: 'ei-toggle', 'aria-pressed': 'false', 'aria-label': label, 'data-tip': label, onclick: () => set(!isOn(ctx())) }, icon || label);
  return {
    el: btn,
    sync(c) { btn.setAttribute('aria-pressed', String(Boolean(isOn(c)))); },
  };
}

/**
 * A colour token control: the current token (swatch and name), opening a strip of the nine bases and the alpha
 * steps. Never a free colour.
 */
export function colourField(ctx, { key, label = key, fallback = 'fg' }) {
  const chip = h('span', { class: 'ei-swatch', 'aria-hidden': 'true' });
  const name = h('span', { class: 'ei-colour-name' });
  const trigger = h('button', { type: 'button', class: 'ei-colour', 'aria-expanded': 'false', 'aria-label': label, onclick: () => setOpen(!open) }, chip, name);
  const swatches = COLOUR_BASES.map((base) => h('button', {
    type: 'button', class: 'ei-swatch-btn', role: 'radio', 'aria-checked': 'false', 'aria-label': COLOUR_LABELS[base], 'data-tip': COLOUR_LABELS[base], 'data-base': base,
    onclick: () => {
      const cur = splitColour(readKey(ctx(), key).value);
      ctx().edit({ [key]: joinColour(base, cur?.alpha ?? 100) }, { key: null });
    },
  }));
  const alpha = h('select', { class: 'ei-alpha', 'aria-label': `${label} opacity` },
    [100, ...COLOUR_ALPHAS.slice().reverse()].map((a) => h('option', { value: String(a) }, `${a}%`)));
  alpha.addEventListener('change', () => {
    const s = readKey(ctx(), key);
    const cur = splitColour(s.value) || { base: ctx().matchColour?.(s.computed) || fallback };
    ctx().edit({ [key]: joinColour(cur.base, Number(alpha.value)) }, { key: null });
  });
  const strip = h('div', { class: 'ei-colour-strip', hidden: true }, h('div', { class: 'ei-swatches', role: 'radiogroup', 'aria-label': label }, swatches), alpha);
  const el = h('div', { class: 'ei-colour-field', 'data-key': key }, trigger);
  let open = false;
  const setOpen = (v) => { open = v; strip.hidden = !v; trigger.setAttribute('aria-expanded', String(v)); };
  return {
    el,
    strip,
    sync(c) {
      const s = readKey(c, key);
      const tok = splitColour(s.value);
      for (const b of swatches) {
        b.style.setProperty('--swatch', c.tokenColour?.(b.dataset.base) || colourCss(b.dataset.base));
        b.setAttribute('aria-checked', String(Boolean(tok && tok.base === b.dataset.base)));
      }
      if (s.mixed) { chip.style.setProperty('--swatch', 'transparent'); chip.classList.add('is-mixed'); name.textContent = 'Mixed'; }
      else if (s.set) {
        chip.classList.remove('is-mixed');
        chip.style.setProperty('--swatch', c.tokenColour?.(s.value) || colourCss(s.value));
        name.textContent = colourLabel(s.value);
      } else {
        chip.classList.remove('is-mixed');
        chip.style.setProperty('--swatch', s.computed || 'transparent');
        const match = c.matchColour?.(s.computed);
        name.textContent = match ? COLOUR_LABELS[match] : transparentColour(s.computed) ? 'None' : 'Inherited';
      }
      setClass(el, 'is-set', s.set);
      if (!isFocused(alpha)) alpha.value = String(tok?.alpha ?? 100);
    },
  };
}

const transparentColour = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);

/** A colour row: label, token control and reset, with the swatch strip opening beneath. */
export function colourRow(ctx, label, key, opts = {}) {
  const field = colourField(ctx, { key, label, ...opts });
  const r = row(label, field, { keys: [key] });
  const el = h('div', { class: 'ei-colour-row' }, r.el, field.strip);
  return { el, sync: (c) => r.sync(c) };
}

/** Sub-heading inside a panel (same size, muted weight). */
export const subhead = (text) => h('div', { class: 'ei-subhead' }, text);

// --- the element inspector --------------------------------------------------------------------------------------------

const OPEN_KEY = 'lgtm:element-panels';
const loadOpen = () => { try { return JSON.parse(globalThis.localStorage?.getItem(OPEN_KEY) || '{}') || {}; } catch { return {}; } };
const saveOpen = (state) => { try { globalThis.localStorage?.setItem(OPEN_KEY, JSON.stringify(state)); } catch { /* ignore */ } };

export class ElementInspector {
  /**
   * root: the element to fill. store: the deck store. canvas: exposes selection and focusedSection.
   * editTree: js/edit.js editTree. resolveSection(slideId): optional, the rendered section of a slide.
   * runCommand(name), hasCommand(name): optional, run registered commands (the arrange buttons).
   */
  constructor({ root, store, canvas = null, editTree, resolveSection = null, runCommand = null, hasCommand = null }) {
    this.root = root;
    this.store = store;
    this.canvas = canvas;
    this.editTree = editTree;
    this.resolveSection = resolveSection;
    this.runCommand = runCommand;
    this.hasCommand = hasCommand || (() => false);
    this.slideId = null;
    this.ids = [];
    this.mounted = [];
    this.openState = loadOpen();
    this.ctx = null;
    this.pathEl = h('nav', { class: 'ei-path', 'aria-label': 'Element path' });
    this.panelsEl = h('div', { class: 'ei-panels' });
    this.resetNodeBtn = h('button', { type: 'button', class: 'ei-action', onclick: () => this.resetNode() }, 'Reset element');
    this.resetLayoutBtn = h('button', { type: 'button', class: 'ei-action', onclick: () => this.resetLayout() }, 'Reset to layout');
    this.foot = h('div', { class: 'ei-foot' }, this.resetNodeBtn, this.resetLayoutBtn);
    this.root.replaceChildren(this.pathEl, this.panelsEl, this.foot);
  }

  get active() { return Boolean(this.slideId && this.ids.length); }

  /** Show a selection ({ slideId, ids }) or nothing. Rebuilds the panels. */
  show(sel) {
    const slideId = sel?.slideId ?? null;
    const ids = sel?.ids?.length ? [...sel.ids] : [];
    if (slideId !== this.slideId || !same(ids, this.ids)) this.store.breakCoalescing?.();
    this.slideId = ids.length ? slideId : null;
    this.ids = this.slideId ? ids : [];
    this.mounted = [];
    this.panelsEl.replaceChildren();
    if (!this.active) return;
    this.refresh(true);
  }

  section() {
    if (this.resolveSection) return this.resolveSection(this.slideId);
    const s = this.canvas?.focusedSection;
    return s && (!s.closest || s.closest('[data-id]')?.dataset.id === this.slideId || !s.closest('[data-id]')) ? s : null;
  }

  context() {
    const slide = this.store.find(this.slideId);
    if (!slide) return null;
    const tree = treeOf(slide);
    const nodes = selectedNodes(tree, this.ids);
    if (!nodes.length) return null;
    const section = this.section();
    const els = nodes.map((n) => section?.querySelector(`[data-node="${n.id}"]`) || null);
    const view = typeof getComputedStyle === 'function' ? getComputedStyle : null;
    const primaryEl = els[els.length - 1];
    const inner = primaryEl?.querySelector?.('img, video') || null;
    const cs = primaryEl && view ? view(primaryEl) : null;
    const innerCs = inner && view ? view(inner) : null;
    const primary = nodes[nodes.length - 1];
    const styles = nodes.map((n) => n.style || {});
    const tokenCache = new Map();
    const self = this;
    const ctx = {
      store: this.store,
      canvas: this.canvas,
      slideId: this.slideId,
      slide,
      tree,
      ids: this.ids,
      nodes,
      primary,
      els,
      section,
      computed: cs,
      value: (key) => sharedValue(styles, key),
      computedValue: (key) => (primary.type === 'media' && SURFACE.has(key) && inner
        ? computedValue(key, inner, innerCs) : computedValue(key, primaryEl, cs)),
      edit: (patch, opts) => self.edit(patch, opts),
      select: (ids) => self.select(ids),
      runCommand: this.runCommand,
      hasCommand: this.hasCommand,
      // The live colour of a token in this slide's scheme, read through a probe inside the section.
      tokenColour: (token) => {
        if (!tokenCache.has(token)) tokenCache.set(token, probeColour(section, colourCss(token)));
        return tokenCache.get(token);
      },
      matchColour: (cssColour) => {
        if (!cssColour || transparentColour(cssColour)) return null;
        return COLOUR_BASES.find((b) => ctx.tokenColour(b) === cssColour) || null;
      },
    };
    return ctx;
  }

  /** Re-read the selection and update every control. `rebuild` re-renders the panels. */
  refresh(rebuild = false) {
    if (!this.active) return;
    const ctx = this.context();
    if (!ctx) { this.show(null); return; }
    this.ctx = ctx;
    const applicable = registeredPanels().filter((p) => { try { return p.applies(ctx); } catch { return false; } });
    if (rebuild || !same(applicable.map((p) => p.id), this.mounted.map((m) => m.panel.id))) this.mount(ctx, applicable);
    this.renderPath(ctx);
    for (const m of this.mounted) {
      for (const c of m.controls) c.sync(ctx);
      m.panel.sync?.(ctx, m.body);
    }
    this.resetNodeBtn.disabled = !ctx.nodes.some((n) => n.style && Object.keys(n.style).length);
    this.resetLayoutBtn.hidden = !isTreeSlide(ctx.slide);
  }

  mount(ctx, panels) {
    this.mounted = panels.map((panel) => {
      const controls = [];
      const bodyCtx = { ...ctx, ctx: () => this.ctx, add: (control) => { controls.push(control); return control.el; } };
      const body = panel.render(bodyCtx);
      const open = this.openState[panel.id] ?? panel.open ?? true;
      const trigger = h('button', { type: 'button', class: 'ei-panel-head', 'aria-expanded': String(open) }, panel.title);
      const content = h('div', { class: 'ei-panel-body', hidden: !open }, body);
      const el = h('section', { class: 'ei-panel', 'data-panel': panel.id, 'aria-label': panel.title }, trigger, content);
      trigger.addEventListener('click', () => {
        const next = trigger.getAttribute('aria-expanded') !== 'true';
        trigger.setAttribute('aria-expanded', String(next));
        content.hidden = !next;
        this.openState[panel.id] = next;
        saveOpen(this.openState);
      });
      return { panel, el, body, controls };
    });
    this.panelsEl.replaceChildren(...this.mounted.map((m) => m.el));
  }

  renderPath(ctx) {
    const parts = [h('button', { type: 'button', class: 'ei-crumb', onclick: () => this.select([]) }, 'Slide')];
    if (ctx.ids.length === 1) {
      for (const node of pathOf(ctx.tree, ctx.ids[0])) {
        parts.push(h('span', { class: 'ei-sep', 'aria-hidden': 'true' }, '›'));
        parts.push(h('button', { type: 'button', class: `ei-crumb${node.id === ctx.ids[0] ? ' is-current' : ''}`, title: node.id, onclick: () => this.select([node.id]) }, nodeLabel(node)));
      }
      const tag = ctx.primary.tag || ctx.els[ctx.els.length - 1]?.tagName?.toLowerCase();
      const type = ctx.primary.type === 'text' || ctx.primary.type === 'frame' ? tag || ctx.primary.type : ctx.primary.type;
      parts.push(h('span', { class: 'ei-type' }, type));
    } else {
      parts.push(h('span', { class: 'ei-sep', 'aria-hidden': 'true' }, '›'));
      parts.push(h('span', { class: 'ei-crumb is-current' }, `${ctx.ids.length} elements`));
    }
    this.pathEl.replaceChildren(...parts);
  }

  select(ids) {
    const sel = this.canvas?.selection;
    if (!sel) return;
    if (ids.length) sel.set(this.slideId, ids);
    else sel.clear();
  }

  edit(patch, { key = null } = {}) {
    if (!this.active || !this.editTree) return;
    const ids = [...this.ids];
    const what = key || Object.keys(patch).join('-');
    this.editTree(this.store, this.slideId, (tree) => patchSelection(tree, ids, patch), {
      key: key ? `node:${this.slideId}:${[...ids].sort().join(',')}:${what}` : null,
      detail: { ids: [this.slideId], source: 'inspector' },
    });
  }

  resetNode() {
    if (!this.active) return;
    const ids = [...this.ids];
    this.editTree(this.store, this.slideId, (tree) => clearSelection(tree, ids), { key: null, detail: { ids: [this.slideId], source: 'inspector' } });
  }

  resetLayout() {
    const id = this.slideId;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (s) resetToLayout(s);
    }, { key: null, detail: { ids: [id], source: 'inspector' } });
  }
}

// The computed colour of a CSS colour expression in a section's scheme (null outside a browser).
function probeColour(section, css) {
  if (!section || !css || typeof getComputedStyle !== 'function') return null;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  probe.style.color = css;
  section.append(probe);
  const out = getComputedStyle(probe).color;
  probe.remove();
  return out;
}
