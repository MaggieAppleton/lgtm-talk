// Editor v2 element tree: the node schema, the token-constrained style vocabulary, conversion from today's slides
// (deriveTree, materialize) and pure tree operations. No DOM, so it runs in Node. docs/editor-v2/spec.md sections 3
// to 5 are the contract. tree.py mirrors the vocabulary, nodeCss, colourCss and deriveTree exactly (tested).

import { KINDS, BOX_RANGES, layoutOf, isInlineScene, cssNumber } from './slides.js';
import { parseHtml, serializeHtml, parseAttrs, decodeEntities, isWhitespace } from './html-tree.js';

export const TREE_VERSION = 1;
export const NODE_TYPES = ['frame', 'text', 'image', 'video', 'svg', 'media', 'embed'];
export const SLOTS = {
  frame: ['copy', 'pair'],
  text: ['title', 'sub', 'body', 'title-item', 'sub-item', 'body-item', 'body-item-title', 'body-item-desc'],
  media: ['media', 'media2'],
  embed: ['html'],
};
export const ITEM_SLOTS = ['title-item', 'sub-item', 'body-item', 'body-item-title', 'body-item-desc'];
// Scene hydration only binds these tags (SLOT_OPEN_RE in slides.js).
export const SLOT_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'span'];
export const TAGS = [
  'div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'figure', 'figcaption', 'blockquote',
  'section', 'article', 'header', 'footer', 'strong', 'em', 'b', 'i', 'small', 'code', 'pre', 'br', 'hr', 'img', 'video',
  'svg', 'label', 'dl', 'dt', 'dd', 'sup', 'sub', 'mark', 's', 'u', 'time', 'q', 'cite', 'abbr',
  'table', 'thead', 'tbody', 'tr', 'td', 'th', 'caption',
];
// Ids the layout nodes and the theme star use; conversion never gives them to anything else.
export const RESERVED_IDS = ['copy', 'title', 'sub', 'body', 'media', 'media2', 'pair', 'mark'];
export const NODE_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const ATTR_NAME = /^(?:data-(?!node)[a-z0-9_.:-]+|aria-[a-z]+|role|alt|title|lang|dir|id|width|height|viewbox|preserveaspectratio|fill|stroke|xmlns|loading|decoding|draggable|muted|loop|playsinline|autoplay|preload)$/;
// An svg root keeps its presentation attributes (stroke-opacity, fill-rule…); never handlers or links.
export const SVG_ATTR_NAME = /^(?!on)(?!(?:xlink:)?href$|src$|srcdoc$)[a-z][a-z0-9:-]*$/;
export const CLASS_WORDS = /^[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)*$/;
// Authored CSS and markup: the same exclusions as inline scenes, plus no CSS blocks, at-rules, escapes or url().
export const UNSAFE_CSS = /[<>{}@\\]|url\s*\(|expression\s*\(|javascript:|vbscript:/i;
export const UNSAFE_MARKUP = /<(?:script|style|iframe|object|embed|link|meta|base|form|foreignobject)\b|\son[a-z]+\s*=|\bsrcdoc\s*=|(?:javascript|vbscript):|data:text\/html/i;

// --- tokens ---------------------------------------------------------------------------------------------------

export const COLOUR_BASES = ['paper', 'ink', 'a1', 'a2', 'a3', 'fg', 'bg', 'label', 'mark'];
export const COLOUR_ALPHAS = [5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90];
export const TYPE_SCALE = [12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 56, 60, 64, 72, 80, 88, 96, 112, 120, 144, 160];
export const TYPE_ROLES = ['title', 'heading', 'sub', 'body', 'label', 'byline'];
export const WEIGHTS = [200, 300, 350, 400, 450, 500, 550, 600, 650, 700, 800, 900];
export const SHADOW_PRESETS = ['none', 'hairline', 'frame', 'soft', 'lifted'];
export const FONT_STACKS = { allo: 'var(--font-slide)', lyon: "'Lyon Text', Georgia, serif", family: "'Test Family', Georgia, serif" };
const COLOUR_VARS = {
  paper: 'var(--theme-paper)', ink: 'var(--theme-ink)', a1: 'var(--theme-a1)', a2: 'var(--theme-a2)',
  a3: 'var(--theme-a3-fill, var(--theme-a3))', fg: 'var(--slide-fg)', bg: 'var(--slide-bg)',
  label: 'var(--slide-label)', mark: 'var(--slide-mark)',
};
const ROLE_SIZES = {
  title: 'var(--heading-title-size)', heading: 'var(--heading-content-size)', sub: 'var(--sub-size)',
  body: 'var(--body-size)', label: 'var(--label-size)', byline: 'var(--byline-size)',
};
const FOCUS = {
  center: 'center', top: 'top', bottom: 'bottom', left: 'left', right: 'right',
  'top-left': 'left top', 'top-right': 'right top', 'bottom-left': 'left bottom', 'bottom-right': 'right bottom',
};
const SIDES = { all: (w) => w, top: (w) => `${w} 0 0`, bottom: (w) => `0 0 ${w}`, left: (w) => `0 0 0 ${w}`, right: (w) => `0 ${w} 0 0`, x: (w) => `0 ${w}`, y: (w) => `${w} 0` };
export const SHADOW_RANGES = { x: [-100, 100], y: [-100, 100], blur: [0, 200], spread: [-100, 100] };

const COLOUR_TOKEN = new RegExp(`^(${COLOUR_BASES.join('|')})(?:/(${COLOUR_ALPHAS.join('|')}))?$`);
export const isColourToken = (v) => typeof v === 'string' && COLOUR_TOKEN.test(v);

export function colourCss(token) {
  const m = isColourToken(token) ? COLOUR_TOKEN.exec(token) : null;
  if (!m) return null;
  const base = COLOUR_VARS[m[1]];
  return m[2] ? `color-mix(in srgb, ${base} ${m[2]}%, transparent)` : base;
}

// --- the style vocabulary ---------------------------------------------------------------------------------------
// Key order is emission order. Types: number (range, places), int (range), choice, colour, size, weight, padding,
// border, shadow.

const num = (group, lo, hi, places) => ({ group, type: 'number', range: [lo, hi], places });
const int = (group, lo, hi) => ({ group, type: 'int', range: [lo, hi] });
const choice = (group, ...choices) => ({ group, type: 'choice', choices });

export const STYLE_PROPS = {
  x: num('layout', -2560, 2560, 1),
  y: num('layout', -2560, 2560, 1),
  w: num('layout', 8, 2560, 1),
  h: num('layout', 8, 1440, 1),
  scale: num('layout', 0.25, 4, 2),
  rotate: num('layout', -180, 180, 1),
  position: choice('layout', 'static', 'relative', 'absolute'),
  left: num('layout', -2560, 2560, 1),
  top: num('layout', -2560, 2560, 1),
  z: int('layout', 0, 99),
  alignSelf: choice('layout', 'auto', 'start', 'center', 'end', 'stretch'),
  grow: int('layout', 0, 10),
  display: choice('flex', 'block', 'flex', 'grid', 'contents', 'none'),
  direction: choice('flex', 'row', 'column', 'row-reverse', 'column-reverse'),
  wrap: choice('flex', 'nowrap', 'wrap'),
  gap: num('flex', 0, 400, 1),
  rowGap: num('flex', 0, 400, 1),
  columnGap: num('flex', 0, 400, 1),
  align: choice('flex', 'start', 'center', 'end', 'stretch', 'baseline'),
  justify: choice('flex', 'start', 'center', 'end', 'space-between', 'space-around', 'space-evenly'),
  columns: int('flex', 1, 12),
  padding: { group: 'flex', type: 'padding', range: [0, 400], places: 1 },
  font: choice('type', 'allo', 'lyon', 'family'),
  fontSize: { group: 'type', type: 'size' },
  fontWeight: { group: 'type', type: 'weight' },
  lineHeight: num('type', 0.8, 2, 2),
  tracking: num('type', -0.08, 0.16, 3),
  textAlign: choice('type', 'left', 'center', 'right'),
  textWrap: choice('type', 'wrap', 'balance', 'pretty'),
  color: { group: 'type', type: 'colour' },
  bulletSize: num('list', 40, 200, 0),
  bulletColor: { group: 'list', type: 'colour' },
  bulletIndent: num('list', 0.6, 3, 2),
  itemGap: num('list', 0, 200, 1),
  background: { group: 'fill', type: 'colour' },
  borderWidth: { group: 'fill', type: 'border', range: [1, 16] },
  borderStyle: choice('fill', 'solid', 'dashed', 'dotted'),
  borderColor: { group: 'fill', type: 'colour' },
  borderSides: choice('fill', 'all', 'top', 'bottom', 'left', 'right', 'x', 'y'),
  radius: num('fill', 0, 999, 1),
  shadow: { group: 'fill', type: 'shadow' },
  fit: choice('image', 'contain', 'cover', 'fill', 'none'),
  focus: choice('image', ...Object.keys(FOCUS)),
  opacity: num('effects', 0, 100, 0),
  blur: num('effects', 0, 40, 1),
  blend: choice('effects', 'normal', 'multiply', 'screen', 'overlay', 'soft-light', 'darken', 'lighten'),
};

const GEOMETRY = ['x', 'y', 'w', 'scale'];
// On a bound media node these go on its image or video, not the frame.
const SURFACE = new Set(['background', 'borderWidth', 'borderStyle', 'borderColor', 'borderSides', 'radius', 'shadow', 'fit', 'focus']);
const DEFAULTS = { x: 0, y: 0, scale: 1, rotate: 0 };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, [lo, hi]) => isNum(v) && v >= lo && v <= hi;

function validShadow(v) {
  if (typeof v === 'string') return SHADOW_PRESETS.includes(v);
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'color') { if (!isColourToken(x)) return false; } else if (!SHADOW_RANGES[k] || !inRange(x, SHADOW_RANGES[k])) return false;
  }
  return true;
}

export function validStyleValue(key, v) {
  const spec = STYLE_PROPS[key];
  if (!spec) return false;
  switch (spec.type) {
    case 'number': return inRange(v, spec.range);
    case 'int': return Number.isInteger(v) && inRange(v, spec.range);
    case 'choice': return spec.choices.includes(v);
    case 'colour': return isColourToken(v);
    case 'size': return TYPE_ROLES.includes(v) || TYPE_SCALE.includes(v);
    case 'weight': return WEIGHTS.includes(v);
    case 'padding': return inRange(v, spec.range) || (Array.isArray(v) && v.length === 4 && v.every((p) => inRange(p, spec.range)));
    case 'border': return v === 'hairline' || (Number.isInteger(v) && inRange(v, spec.range));
    case 'shadow': return validShadow(v);
    default: return false;
  }
}

/** The valid part of a style object, in vocabulary order. */
export function styleOf(style) {
  const out = {};
  if (!style || typeof style !== 'object' || Array.isArray(style)) return out;
  for (const key of Object.keys(STYLE_PROPS)) if (key in style && validStyleValue(key, style[key])) out[key] = style[key];
  return out;
}

const px = (v) => `${cssNumber(v)}px`;

function shadowCss(v) {
  if (typeof v === 'string') return v === 'none' ? 'none' : `var(--shadow-${v})`;
  const n = (k) => px(v[k] ?? 0);
  return `${n('x')} ${n('y')} ${n('blur')} ${n('spread')} ${colourCss(v.color || 'fg/20')}`;
}

// One key's declarations. `st` is the whole (valid) style, for the border group.
function declsFor(key, st) {
  const v = st[key];
  switch (key) {
    case 'h': return [['height', px(v)]];
    case 'rotate': return [['rotate', `${cssNumber(v)}deg`]];
    case 'position': return [['position', v]];
    case 'left': return [['left', px(v)]];
    case 'top': return [['top', px(v)]];
    case 'z': return [['z-index', String(v)]];
    case 'alignSelf': return [['align-self', v]];
    case 'grow': return [['flex-grow', String(v)]];
    case 'display': return [['display', v]];
    case 'direction': return [['flex-direction', v]];
    case 'wrap': return [['flex-wrap', v]];
    case 'gap': return [['gap', px(v)]];
    case 'rowGap': return [['row-gap', px(v)]];
    case 'columnGap': return [['column-gap', px(v)]];
    case 'align': return [['align-items', v]];
    case 'justify': return [['justify-content', v]];
    case 'columns': return [['grid-template-columns', `repeat(${v}, minmax(0, 1fr))`]];
    case 'padding': return [['padding', Array.isArray(v) ? v.map(px).join(' ') : px(v)]];
    case 'font': return [['font-family', FONT_STACKS[v]]];
    case 'fontSize': return [['font-size', typeof v === 'string' ? ROLE_SIZES[v] : px(v)]];
    case 'fontWeight': return [['font-weight', String(v)]];
    case 'lineHeight': return [['line-height', cssNumber(v, 2)]];
    case 'tracking': return [['letter-spacing', `${cssNumber(v, 3)}em`]];
    case 'textAlign': return [['text-align', v]];
    case 'textWrap': return [['text-wrap', v]];
    case 'color': return [['color', colourCss(v)]];
    case 'bulletSize': return [['--slide-bullet-size', `${cssNumber(v / 100, 2)}em`]];
    case 'bulletColor': return [['--slide-small-mark', colourCss(v)]];
    case 'bulletIndent': return [['--bullet-indent', `${cssNumber(v, 2)}em`]];
    case 'itemGap': return [['--list-gap', px(v)]];
    case 'background': return [['background', colourCss(v)]];
    case 'borderWidth': {
      const w = v === 'hairline' ? '0.5px' : px(v);
      return [
        ['border-width', SIDES[st.borderSides || 'all'](w)],
        ['border-style', st.borderStyle || 'solid'],
        ['border-color', colourCss(st.borderColor || 'fg/20')],
      ];
    }
    case 'borderStyle': return 'borderWidth' in st ? [] : [['border-style', v]];
    case 'borderColor': return 'borderWidth' in st ? [] : [['border-color', colourCss(v)]];
    case 'borderSides': return [];
    case 'radius': return [['border-radius', px(v)]];
    case 'shadow': return [['box-shadow', shadowCss(v)]];
    case 'fit': return [['object-fit', v]];
    case 'focus': return [['object-position', FOCUS[v]]];
    case 'opacity': return [['opacity', cssNumber(v / 100, 2)]];
    case 'blur': return [['filter', `blur(${px(v)})`]];
    case 'blend': return [['mix-blend-mode', v]];
    default: return [];
  }
}

/**
 * What a style renders as: classes and --box-* custom properties for geometry (the same has-box mechanism as
 * slide.boxes), then real CSS declarations in vocabulary order. With `media`, surface keys go to `inner` (the
 * image or video inside a bound media frame).
 */
export function nodeCss(style, { media = false } = {}) {
  const st = styleOf(style);
  const classes = [];
  const vars = [];
  const decls = [];
  const inner = [];
  if (GEOMETRY.some((k) => k in st)) classes.push('has-box', ...('w' in st ? ['box-w'] : []));
  if ('z' in st) classes.push('box-z');
  if ('x' in st) vars.push(['--box-x', px(st.x)]);
  if ('y' in st) vars.push(['--box-y', px(st.y)]);
  if ('w' in st) vars.push(['--box-w', px(st.w)]);
  if ('scale' in st) vars.push(['--box-scale', cssNumber(st.scale, 2)]);
  for (const key of Object.keys(st)) {
    if (GEOMETRY.includes(key)) continue;
    (media && SURFACE.has(key) ? inner : decls).push(...declsFor(key, st));
  }
  return { classes, vars, decls, inner };
}

// --- writing styles -----------------------------------------------------------------------------------------------

const roundTo = (v, places) => { const f = 10 ** places; return Math.floor(v * f + 0.5) / f + 0; };
const clampTo = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const nearest = (list, v) => list.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), list[0]);

function normalise(key, raw) {
  const spec = STYLE_PROPS[key];
  const n = typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
  switch (spec.type) {
    case 'number': return isNum(n) ? roundTo(clampTo(n, spec.range), spec.places) : undefined;
    case 'int': return isNum(n) ? clampTo(Math.round(n), spec.range) : undefined;
    case 'size': return TYPE_ROLES.includes(raw) ? raw : isNum(n) ? nearest(TYPE_SCALE, n) : undefined;
    case 'weight': return isNum(n) ? nearest(WEIGHTS, n) : undefined;
    case 'padding': {
      if (isNum(n)) return roundTo(clampTo(n, spec.range), spec.places);
      if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(isNum)) return undefined;
      const p = raw.map((v) => roundTo(clampTo(v, spec.range), spec.places));
      return p.every((v) => v === p[0]) ? p[0] : p;
    }
    case 'border':
      if (raw === 'hairline') return raw;
      return isNum(n) ? (n < 1 ? null : clampTo(Math.round(n), spec.range)) : undefined;
    case 'shadow': {
      if (SHADOW_PRESETS.includes(raw)) return raw;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
      const out = {};
      for (const k of Object.keys(SHADOW_RANGES)) if (isNum(raw[k])) out[k] = roundTo(clampTo(raw[k], SHADOW_RANGES[k]), 1);
      if (isColourToken(raw.color)) out.color = raw.color;
      return out;
    }
    default: return validStyleValue(key, raw) ? raw : undefined;
  }
}

/**
 * A new style object with `patch` applied, or null when nothing is left. null or '' deletes a key; numbers are
 * clamped and rounded, sizes and weights snap to the scale, defaults (x/y 0, scale 1, rotate 0) are dropped and
 * invalid values are ignored. Keys come out in vocabulary order.
 */
export function patchStyle(style, patch) {
  const next = { ...styleOf(style) };
  for (const [key, raw] of Object.entries(patch || {})) {
    if (!STYLE_PROPS[key]) continue;
    if (raw == null || raw === '') { delete next[key]; continue; }
    const v = normalise(key, raw);
    if (v === undefined) continue;
    if (v === null || DEFAULTS[key] === v) delete next[key];
    else next[key] = v;
  }
  const out = styleOf(next);
  return Object.keys(out).length ? out : null;
}

export function patchNodeStyle(node, patch) {
  const style = patchStyle(node.style, patch);
  if (style) node.style = style;
  else delete node.style;
  return node;
}

// --- reading trees ---------------------------------------------------------------------------------------------

export const isTreeSlide = (slide) => Boolean(slide && slide.tree && typeof slide.tree === 'object'
  && slide.tree.v === TREE_VERSION && Array.isArray(slide.tree.nodes));

/** slide.tree when it is one, else the tree its fields describe (never stored), or null if it can't convert. */
export function treeOf(slide) {
  if (isTreeSlide(slide)) return slide.tree;
  try { return deriveTree(slide); } catch { return null; }
}

/** Visit every node depth first: fn(node, parent, index, depth); parent is null at the top level. */
export function walk(tree, fn) {
  const visit = (nodes, parent, depth) => nodes.forEach((node, i) => {
    fn(node, parent, i, depth);
    if (Array.isArray(node.children)) visit(node.children, node, depth + 1);
  });
  visit(tree?.nodes || [], null, 0);
}

/**
 * Whether a node, or anything inside it, carries its own Magic Move key: an authored data-id, a bound morph text,
 * media, an image or video (Reveal matches those by src), or SVG markup with a data-id. A frame over such a child
 * never emits its own data-id: Reveal would move both and double-translate the child. build.py mirrors this.
 */
export function carriesMatchKey(node) {
  if (!node || typeof node !== 'object') return false;
  if (typeof node.attrs?.['data-id'] === 'string' && node.attrs['data-id']) return true;
  if (node.morph === true || ['media', 'image', 'video'].includes(node.type)) return true;
  if (node.type === 'svg' && /\bdata-id\s*=/.test(node.markup || '')) return true;
  return (Array.isArray(node.children) ? node.children : []).some(carriesMatchKey);
}

/** A frame's attributes as rendered: without data-id when a child carries a match key (carriesMatchKey). */
export function frameAttrs(node) {
  const attrs = node.attrs || {};
  if (!('data-id' in attrs) || !(node.children || []).some(carriesMatchKey)) return attrs;
  const { 'data-id': _drop, ...rest } = attrs;
  return rest;
}

export function findNode(tree, id) {
  let found = null;
  walk(tree, (node, parent, index) => { if (!found && node.id === id) found = { node, parent, index }; });
  return found;
}

const siblingsOf = (tree, parent) => (parent ? parent.children : tree.nodes);

export function newNodeId(tree, base = 'node') {
  const taken = new Set(RESERVED_IDS);
  walk(tree, (n) => taken.add(n.id));
  const word = String(base).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'node';
  if (!taken.has(word)) return word;
  for (let n = 2; ; n++) if (!taken.has(`${word}-${n}`)) return `${word}-${n}`;
}

// --- tree operations (editor) -------------------------------------------------------------------------------------

export function insertNode(tree, parentId, index, node) {
  const parent = parentId == null ? null : findNode(tree, parentId)?.node;
  if (parentId != null && (!parent || parent.type !== 'frame')) return false;
  if (parent && !Array.isArray(parent.children)) parent.children = [];
  const list = siblingsOf(tree, parent);
  list.splice(Math.max(0, Math.min(list.length, index ?? list.length)), 0, node);
  return true;
}

export function removeNode(tree, id) {
  const hit = findNode(tree, id);
  if (!hit) return null;
  siblingsOf(tree, hit.parent).splice(hit.index, 1);
  return hit.node;
}

export function moveNode(tree, id, parentId, index) {
  const hit = findNode(tree, id);
  if (!hit) return false;
  if (parentId != null) {
    let inside = false;
    walk({ nodes: [hit.node] }, (n) => { if (n.id === parentId) inside = true; });
    if (inside) return false;
  }
  const node = removeNode(tree, id);
  if (!insertNode(tree, parentId, index, node)) { insertNode(tree, hit.parent?.id ?? null, hit.index, node); return false; }
  return true;
}

/** Wrap sibling nodes in a new frame at the first one's place, keeping their order. Returns the frame's id or null. */
export function groupNodes(tree, ids, { id = null, style = null } = {}) {
  const hits = ids.map((i) => findNode(tree, i));
  if (!hits.length || hits.some((h) => !h) || hits.some((h) => h.parent !== hits[0].parent)) return null;
  const parent = hits[0].parent;
  const list = siblingsOf(tree, parent);
  const order = [...new Set(hits.map((h) => h.index))].sort((a, b) => a - b);
  const frame = { id: id && !findNode(tree, id) && !RESERVED_IDS.includes(id) ? id : newNodeId(tree, 'group'), type: 'frame', children: order.map((i) => list[i]) };
  const st = patchStyle(null, style || { display: 'flex', direction: 'column' });
  if (st) frame.style = st;
  for (const i of [...order].reverse()) list.splice(i, 1);
  list.splice(order[0], 0, frame);
  return frame.id;
}

/** Put a frame's children where the frame was. Returns their ids, or null. */
export function ungroupNode(tree, id) {
  const hit = findNode(tree, id);
  if (!hit || hit.node.type !== 'frame' || hit.node.slot) return null;
  const kids = hit.node.children || [];
  siblingsOf(tree, hit.parent).splice(hit.index, 1, ...kids);
  return kids.map((k) => k.id);
}

// --- conversion -------------------------------------------------------------------------------------------------

class IdPool {
  constructor() { this.taken = new Set(RESERVED_IDS); }
  take(base) {
    const word = NODE_ID.test(base) ? base : 'node';
    if (!this.taken.has(word)) { this.taken.add(word); return word; }
    for (let n = 2; ; n++) {
      const id = `${word}-${n}`;
      if (NODE_ID.test(id) && !this.taken.has(id)) { this.taken.add(id); return id; }
    }
  }
}

// A legacy slide.boxes entry as a node style (geometry only, already validated by deck.py).
function boxStyle(slide, key) {
  const box = slide.boxes && typeof slide.boxes === 'object' ? slide.boxes[key] : null;
  if (!box || typeof box !== 'object') return null;
  const out = {};
  for (const k of GEOMETRY) if (inRange(box[k], BOX_RANGES[k])) out[k] = box[k];
  return Object.keys(out).length ? out : null;
}

const withStyle = (node, style) => (style ? { ...node, style } : node);

// Element children in order. Whitespace before a child (after the first) sets its `space`, so inline layouts keep
// their gaps.
function sceneNodes(children, ids, slide, boxed) {
  const nodes = [];
  let gap = false;
  for (const child of children) {
    if (child.comment !== undefined) continue;
    if (child.text !== undefined) {
      if (!isWhitespace(child.text)) throw new Error('Text outside an element');
      gap = true;
      continue;
    }
    const node = sceneNode(child, ids, slide, boxed);
    if (gap && nodes.length) node.space = true;
    gap = false;
    nodes.push(node);
  }
  return nodes;
}

function sceneNode(el, ids, slide, boxed) {
  const tag = el.name;
  if (!TAGS.includes(tag)) throw new Error(`<${tag}> can't be converted`);
  const node = { id: '', type: 'frame', tag };
  const attrs = {};
  let cls = null;
  let css = null;
  let slot = null;
  let item = null;
  let src = null;
  const seen = new Set();
  for (const [name, raw] of parseAttrs(el.attrs)) {
    if (seen.has(name)) continue;
    seen.add(name);
    const value = decodeEntities(raw ?? '');
    if (name === 'class') cls = value.split(/[ \t\n\r\f]+/).filter(Boolean).join(' ');
    else if (name === 'style') css = value.trim();
    else if (name === 'src' && (tag === 'img' || tag === 'video')) src = value;
    else if (name === 'data-slot') slot = value;
    else if (name === 'data-item-index') item = value;
    else if (tag === 'svg' ? SVG_ATTR_NAME.test(name) : ATTR_NAME.test(name)) attrs[name] = value;
    else throw new Error(`The ${name} attribute can't be converted`);
  }
  if (cls && !CLASS_WORDS.test(cls)) throw new Error(`Class "${cls}" can't be converted`);
  if (css && UNSAFE_CSS.test(css)) throw new Error('Inline style can\'t be converted');
  const bound = slot !== null && SLOT_TAGS.includes(tag) && SLOTS.text.includes(slot);
  // data-slot and data-item-index stay as attributes (CSS reads them); a bound node also records its slot.
  if (slot !== null) attrs['data-slot'] = slot;
  if (item !== null) attrs['data-item-index'] = item;
  const dataId = attrs['data-id'];
  let base;
  if (bound) {
    node.type = 'text';
    node.slot = slot;
    if (ITEM_SLOTS.includes(slot)) node.item = /^\d+$/.test(item ?? '') ? Number(item) : 0;
    base = ITEM_SLOTS.includes(slot) ? `${slot}-${node.item}` : slot;
  } else if (tag === 'img') {
    node.type = 'image';
    if (el.children.length) throw new Error('<img> with content');
  } else if (tag === 'video') {
    node.type = 'video';
    if (el.children.some((c) => c.text === undefined || !isWhitespace(c.text))) throw new Error('<video> with sources');
  } else if (tag === 'svg') {
    node.type = 'svg';
    node.markup = serializeHtml(el.children);
    if (UNSAFE_MARKUP.test(node.markup)) throw new Error('SVG content can\'t be converted');
  } else if (el.children.some((c) => c.text !== undefined && !isWhitespace(c.text))) {
    node.type = 'text';
    node.html = serializeHtml(el.children);
    if (UNSAFE_MARKUP.test(node.html)) throw new Error('Text content can\'t be converted');
  }
  node.id = ids.take(dataId && NODE_ID.test(dataId) ? dataId : base || tag);
  if (cls) node.class = cls;
  if (Object.keys(attrs).length) node.attrs = attrs;
  if (css) node.css = css;
  if (src !== null) node.src = src;
  if (bound && ['title', 'sub', 'body'].includes(slot) && !boxed.has(slot)) {
    boxed.add(slot);
    const st = boxStyle(slide, slot);
    if (st) node.style = st;
  }
  if (node.type === 'frame') node.children = sceneNodes(el.children, ids, slide, boxed);
  return node;
}

/**
 * The tree a slide's fields describe today. Throws when an inline scene uses something the tree can't hold; that
 * slide stays on its fields. Ids: layout nodes are copy, title, sub, body, media, media2 and pair; scene nodes take
 * a valid data-id, else their slot, else their tag, made unique in document order.
 */
export function deriveTree(slide) {
  const kind = KINDS.includes(slide.kind) ? slide.kind : 'text';
  const ids = new IdPool();
  const text = (slot) => withStyle({ id: slot, type: 'text', slot, morph: true }, boxStyle(slide, slot));
  const nodes = [];
  if (kind === 'divider') {
    nodes.push(text('sub'), text('title'));
  } else {
    nodes.push({ id: 'copy', type: 'frame', slot: 'copy', children: [text('title'), text('sub'), text('body')] });
    const media = (suffix) => {
      if (!suffix && slide.html) {
        if (!isInlineScene(slide.html)) return withStyle({ id: 'media', type: 'embed', slot: 'html' }, boxStyle(slide, 'media'));
        const root = parseHtml(slide.html.trim());
        const frame = withStyle({ id: 'media', type: 'frame', class: 'custom-html ft-inline' }, boxStyle(slide, 'media'));
        frame.children = sceneNodes(root.children, ids, slide, new Set());
        return frame;
      }
      return withStyle({ id: `media${suffix}`, type: 'media', slot: `media${suffix}` }, boxStyle(slide, `media${suffix}`));
    };
    if (layoutOf({ ...slide, kind }) === 'two-up') nodes.push({ id: 'pair', type: 'frame', slot: 'pair', children: [media(''), media('2')] });
    else nodes.push(media(''));
  }
  const tree = { v: TREE_VERSION, nodes };
  const mark = boxStyle(slide, 'mark');
  if (mark) tree.mark = { style: mark };
  return tree;
}

/**
 * Convert a slide in place: slide.tree from its fields, slide.boxes folded in and removed. An inline scene keeps
 * slide.html as its original source (the theme role and slot defaults read it; Reset to layout returns to it), but
 * the tree is what renders. Returns the tree, or throws if the slide can't convert.
 */
export function materialize(slide) {
  if (isTreeSlide(slide)) return slide.tree;
  slide.tree = deriveTree(slide);
  delete slide.boxes;
  return slide.tree;
}

/** Back to the slide's fields: the tree and every edit in it are dropped. */
export function resetToLayout(slide) {
  delete slide.tree;
}
