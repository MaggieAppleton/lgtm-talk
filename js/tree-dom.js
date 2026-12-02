// The rendered tree of the focused slide: finding, hit testing and measuring addressed nodes (data-node), and
// previewing a style on one without repainting. Rects are in 1280x720 slide px.

import { nodeCss } from './tree.js';

const SLIDE_W = 1280;
const SLIDE_H = 720;
// Frames hit by their own empty area must paint something and be smaller than this share of the slide.
const MAX_FRAME_AREA = 0.6;
// The star is small and under the content: give it a comfortable pad.
const MARK_PAD = 28;

const sel = (id) => `[data-node="${String(id).replace(/["\\]/g, '')}"]`;

export function nodeEl(section, id) {
  if (!section || !id) return null;
  return section.querySelector(sel(id));
}

export const nodeIdOf = (el) => el?.getAttribute?.('data-node') || null;

// The addressed node an element belongs to, inside this section.
function ownerNode(section, el) {
  const hit = el?.closest?.('[data-node]');
  return hit && section.contains(hit) ? hit : null;
}

export function parentNodeId(section, id) {
  const el = nodeEl(section, id);
  if (!el || id === 'mark') return null;
  return nodeIdOf(ownerNode(section, el.parentElement));
}

// Ancestor node ids from the nearest up, not including id.
export function ancestorIds(section, id) {
  const out = [];
  for (let p = parentNodeId(section, id); p; p = parentNodeId(section, p)) out.push(p);
  return out;
}

/** A frame made with Group (no tag, slot or class of its own): it is picked as a whole, like a Figma group. */
export const isGroupNode = (node) => Boolean(node && node.type === 'frame' && !node.tag && !node.slot && !node.class);

function paintsBox(el) {
  const cs = getComputedStyle(el);
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c && c !== 'transparent' ? 1 : 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  return alpha(cs.backgroundColor) > 0 || (cs.backgroundImage && cs.backgroundImage !== 'none')
    || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none');
}

function sectionScale(section) {
  const r = section.getBoundingClientRect();
  return { r, k: r.width / SLIDE_W || 1 };
}

// An element's bounding box in slide px (axis aligned, after transforms).
export function slideBox(section, el) {
  const { r: s, k } = sectionScale(section);
  const r = el.getBoundingClientRect();
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}

const isHiddenMark = (el) => !el || el.classList.contains('is-cleared');

// Shown at all: not display none, visibility hidden or opacity 0 (a carousel's resting items), itself or above.
export function isShown(el) {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
  }
  return true;
}

/**
 * The node under a screen point, content first: the innermost text, image, SVG or media under the pointer, even
 * inside a scene's wrappers. A frame is only hit by its own empty area when it paints a fill, border or shadow and
 * isn't most of the slide. Groups (opts.groups, ids of frames made with Group) are picked whole, unless `deep`
 * (innermost) or the click is inside `within` (an entered group: pick the next level down). Falls back to the
 * theme star ('mark'). Returns a node id or null.
 */
export function nodeAt(section, clientX, clientY, { deep = false, groups = null, within = null } = {}) {
  if (!section) return null;
  const doc = section.ownerDocument;
  let hit = null;
  let svgBox = null;
  for (const el of doc.elementsFromPoint(clientX, clientY)) {
    if (!section.contains(el) || el === section) continue;
    if (el.closest('.theme-decor, aside.notes')) continue;
    const owner = ownerNode(section, el);
    if (!owner || owner.getAttribute('data-node') === 'mark' || !isShown(owner)) continue;
    // An SVG counts where it paints (its shapes); its empty box only when nothing else is there, since diagram
    // overlays often sit over text.
    if (owner.getAttribute('data-node-type') === 'svg' && el === owner) { svgBox ||= owner; continue; }
    if (owner.getAttribute('data-node-type') === 'frame' && el === owner) {
      const b = slideBox(section, owner);
      if (!paintsBox(owner) || (b.w * b.h) / (SLIDE_W * SLIDE_H) > MAX_FRAME_AREA) continue;
    }
    hit = owner;
    break;
  }
  hit ||= svgBox;
  if (!hit) return markAt(section, clientX, clientY) ? 'mark' : null;
  let id = nodeIdOf(hit);
  if (deep || !groups || !groups.size) return id;
  // Climb to the outermost group, or the outermost one inside the entered group.
  const chain = [id, ...ancestorIds(section, id)];
  const stop = within ? chain.indexOf(within) : -1;
  const candidates = stop >= 0 ? chain.slice(0, stop) : chain;
  for (const a of candidates) if (groups.has(a)) id = a;
  return id;
}

export function markAt(section, clientX, clientY) {
  const mark = nodeEl(section, 'mark');
  if (isHiddenMark(mark)) return false;
  const r = mark.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const pad = Math.max(4, (MARK_PAD - Math.min(r.width, r.height)) / 2);
  return clientX >= r.left - pad && clientX <= r.right + pad && clientY >= r.top - pad && clientY <= r.bottom + pad;
}

const parseAngle = (v) => {
  const m = /(-?[\d.]+)deg/.exec(String(v || ''));
  return m ? parseFloat(m[1]) : 0;
};
const parseScale = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

/**
 * Measure a node: its rect in slide px (unrotated, about its centre), rotation, own scale and the scale its
 * ancestors apply (so slide px convert to its own translate px).
 */
export function measureNode(section, id) {
  const el = nodeEl(section, id);
  if (!el || !el.isConnected) return null;
  const box = slideBox(section, el);
  if (!box.w && !box.h && getComputedStyle(el).display === 'none') return null;
  const cs = getComputedStyle(el);
  const rotate = parseAngle(cs.rotate);
  const scale = parseScale(cs.scale);
  let parentScale = 1;
  for (let p = el.parentElement; p && p !== section; p = p.parentElement) parentScale *= parseScale(getComputedStyle(p).scale);
  let rect = box;
  if (rotate) {
    const lw = el.offsetWidth ?? parseFloat(cs.width);
    const lh = el.offsetHeight ?? parseFloat(cs.height);
    const w = lw * scale * parentScale;
    const h = lh * scale * parentScale;
    rect = { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
  }
  return { el, rect, rotate, scale, parentScale };
}

export function nodeRect(section, id) {
  const m = measureNode(section, id);
  return m ? { ...m.rect, rotate: m.rotate } : null;
}

/**
 * The nodes a marquee can pick: content (not frames), groups as a whole, and frames that paint a box, never the
 * star or anything hidden. Returns [{ id, rect }].
 */
export function pickableNodes(section, { groups = null } = {}) {
  const out = [];
  if (!section) return out;
  for (const el of section.querySelectorAll('[data-node]')) {
    const id = nodeIdOf(el);
    if (id === 'mark' || el.closest('.slide-copy.is-hidden') || !isShown(el)) continue;
    const chain = ancestorIds(section, id);
    if (groups && chain.some((a) => groups.has(a))) continue;
    const isFrame = el.getAttribute('data-node-type') === 'frame';
    if (isFrame && !(groups && groups.has(id)) && !paintsBox(el)) continue;
    const rect = slideBox(section, el);
    if (!(rect.w > 0 && rect.h > 0)) continue;
    if (isFrame && !(groups && groups.has(id)) && (rect.w * rect.h) / (SLIDE_W * SLIDE_H) > MAX_FRAME_AREA) continue;
    out.push({ id, rect });
  }
  return out;
}

// Rects of a node's siblings on the slide (snap targets), leaving out `exclude` ids.
export function siblingRects(section, id, exclude = []) {
  const el = nodeEl(section, id);
  if (!el) return [];
  const parent = id === 'mark' ? null : ownerNode(section, el.parentElement);
  const scope = parent || section;
  const skip = new Set(exclude);
  const out = [];
  for (const other of scope.querySelectorAll('[data-node]')) {
    const oid = nodeIdOf(other);
    if (oid === id || skip.has(oid) || oid === 'mark') continue;
    // Direct children of the same parent node only.
    if (ownerNode(section, other.parentElement) !== parent) continue;
    if (other.closest('.slide-copy.is-hidden')) continue;
    const r = slideBox(section, other);
    if (r.w > 0 && r.h > 0) out.push(r);
  }
  if (parent) out.push(slideBox(section, parent));
  return out;
}

// --- live preview --------------------------------------------------------------------------------------------------

const OWN_CLASSES = ['has-box', 'box-w', 'box-z'];
const bases = new WeakMap();

function parseDecls(css) {
  const out = new Map();
  for (const part of String(css || '').split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
  }
  return out;
}

function baseOf(el, node) {
  let base = bases.get(el);
  if (base) return base;
  const prev = node ? nodeCss(node.style, { media: node.type === 'media' }) : { vars: [], decls: [], inner: [] };
  base = {
    authored: parseDecls(node?.css),
    authoredClasses: new Set(String(node?.class || '').split(' ').filter(Boolean)),
    touched: new Set([...prev.vars, ...prev.decls].map(([k]) => k)),
    innerTouched: new Set(prev.inner.map(([k]) => k)),
  };
  bases.set(el, base);
  return base;
}

/**
 * Show a style on a rendered node without repainting: `css` is nodeCss(style) for the new style, `node` the node as
 * it was rendered (its previous style and authored css), so the element ends up as the renderer would draw it.
 */
export function applyNodeCss(el, css, node = null) {
  if (!el) return;
  const base = baseOf(el, node);
  for (const prop of base.touched) {
    if (base.authored.has(prop)) el.style.setProperty(prop, base.authored.get(prop));
    else el.style.removeProperty(prop);
  }
  for (const c of OWN_CLASSES) if (!base.authoredClasses.has(c)) el.classList.remove(c);
  if (css.classes?.length) el.classList.add(...css.classes);
  for (const [k, v] of [...(css.vars || []), ...(css.decls || [])]) {
    el.style.setProperty(k, v);
    base.touched.add(k);
  }
  const media = [...(el.children || [])].filter((c) => /^(img|video)$/i.test(c.tagName || ''));
  for (const child of media) {
    for (const prop of base.innerTouched) child.style.removeProperty(prop);
    for (const [k, v] of css.inner || []) child.style.setProperty(k, v);
  }
  for (const [k] of css.inner || []) base.innerTouched.add(k);
}

// Preview a node's style: the renderer's own CSS for it.
export function previewNodeStyle(el, node, style, { media = node?.type === 'media' } = {}) {
  applyNodeCss(el, nodeCss(style, { media }), node);
}
