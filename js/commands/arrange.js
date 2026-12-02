// Arrange (z-order) for selected elements up close: ⌘] forward, ⌘[ backward, ⌥⌘] to front, ⌥⌘[ to back.
// Elements stack among their siblings, and their enclosing frames among theirs (see planSelection). Absolutely
// positioned siblings reorder in the tree (DOM order is stacking order, as in Figma); anything in flow gets a `z`
// instead, so the layout never moves. The theme star is
// in the decor, under all content, and never arranges. Each command is one undo step.
//
// planArrange() is pure (tests/arrange.test.mjs); measureSiblings() reads the rendered slide.

import { registerCommand } from '../commands.js';
import { editTree, nodeKey } from '../edit.js';
import { findNode } from '../tree.js';
import { nodeEl, slideBox } from '../tree-dom.js';
import { intersects } from '../transform.js';

export const OPS = ['forward', 'backward', 'front', 'back'];
// The painting layer of something in flow that isn't positioned: under every positioned sibling.
export const IN_FLOW = -0.5;
const Z_MAX = 99;

/**
 * Where a sibling paints, from its computed style: its z-index when that applies, 0 when it's positioned or
 * otherwise paints like a positioned box (a transform, opacity, filter or blend), else IN_FLOW. Siblings paint by
 * (layer, document order).
 */
export function layerOf(cs, { flexItem = false } = {}) {
  const positioned = cs.position && cs.position !== 'static';
  const z = cs.zIndex === 'auto' || cs.zIndex === '' || cs.zIndex == null ? null : parseInt(cs.zIndex, 10);
  if (z != null && Number.isFinite(z) && (positioned || flexItem)) return z;
  const stacks = positioned
    || [cs.transform, cs.translate, cs.rotate, cs.scale, cs.filter].some((v) => v && v !== 'none')
    || (cs.opacity != null && cs.opacity !== '' && Number(cs.opacity) < 1)
    || (cs.mixBlendMode && cs.mixBlendMode !== 'normal');
  return stacks ? 0 : IN_FLOW;
}

const before = (a, b) => a.layer < b.layer || (a.layer === b.layer && a.dom < b.dom);

// Paint order, bottom to top.
export const paintOrder = (siblings) => [...siblings].sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));

/**
 * The stacking order after an arrange op. `order` is sibling records bottom to top; `ids` the selected ones.
 * Forward and backward step each selected element past the next sibling it overlaps (else the next one), as in
 * Keynote; front and back move the selection to the top or bottom, keeping its own order.
 */
export function arrangedOrder(order, ids, op) {
  const picked = new Set(ids);
  const list = [...order];
  if (op === 'front') return [...list.filter((s) => !picked.has(s.id)), ...list.filter((s) => picked.has(s.id))];
  if (op === 'back') return [...list.filter((s) => picked.has(s.id)), ...list.filter((s) => !picked.has(s.id))];
  const up = op === 'forward';
  // The selected ones nearest the way they move go first, so they never block each other.
  const queue = list.filter((s) => picked.has(s.id));
  if (up) queue.reverse();
  for (const s of queue) {
    const i = list.indexOf(s);
    const ahead = up ? list.slice(i + 1) : list.slice(0, i).reverse();
    const others = ahead.filter((o) => !picked.has(o.id));
    if (!others.length) continue;
    const past = others.find((o) => s.rect && o.rect && intersects(s.rect, o.rect)) || others[0];
    list.splice(i, 1);
    const j = list.indexOf(past);
    list.splice(up ? j + 1 : j, 0, s);
  }
  return list;
}

const sameOrder = (a, b) => a.length === b.length && a.every((s, i) => s.id === b[i].id);

/**
 * Plan an arrange among one parent's rendered children. siblings: [{ id, dom, layer, natural, z, absolute, rect }]
 * - dom: index among the rendered siblings; layer: as layerOf(); natural: the layer it would have without its own z
 * - z: its stored style.z (or undefined); absolute: position absolute
 * Returns null (nothing changes), { reorder: [ids in their new document order] }, or { z: { id: value | null } }.
 */
export function planArrange(siblings, ids, op) {
  const picked = new Set(ids.filter((id) => siblings.some((s) => s.id === id)));
  if (!picked.size || !OPS.includes(op)) return null;
  const order = paintOrder(siblings);
  const next = arrangedOrder(order, [...picked], op);
  if (sameOrder(order, next)) return null;

  // Every pair whose order flips involves a selected element. When all of those are absolutely positioned and
  // stack at layer 0 (no z), reordering the document is enough and nothing gets a z.
  const rank = new Map(order.map((s, i) => [s.id, i]));
  const rankNext = new Map(next.map((s, i) => [s.id, i]));
  const involved = new Set();
  for (const a of order) for (const b of order) {
    if (rank.get(a.id) < rank.get(b.id) && rankNext.get(a.id) > rankNext.get(b.id)) { involved.add(a); involved.add(b); }
  }
  const plain = (s) => s.absolute && s.layer === 0 && s.z == null;
  if ([...involved].every(plain)) {
    // The plain absolute siblings swap document slots among themselves; everything else keeps its place.
    const slots = siblings.filter(plain).sort((a, b) => a.dom - b.dom);
    const queue = next.filter(plain);
    const slotOf = new Map(slots.map((s, i) => [s.id, queue[i]]));
    const docOrder = [...siblings].sort((a, b) => a.dom - b.dom).map((s) => (slotOf.get(s.id) || s).id);
    return { reorder: docOrder };
  }
  return { z: zPlan(next, picked) };
}

/**
 * The fewest z changes that make `next` (bottom to top) the paint order. Walking up, each sibling keeps how it
 * paints when it is already above the one below; a selected one prefers dropping its z when that's enough, so
 * Send to back can undo an earlier Bring forward. Others get the smallest z that puts them above.
 */
function zPlan(next, picked) {
  const out = {};
  let prev = null;
  const above = (k) => !prev || before(prev, k);
  const lift = (s) => ({ layer: !prev || prev.layer < 0 ? 0 : s.dom > prev.dom ? prev.layer : Math.floor(prev.layer) + 1, dom: s.dom });
  for (const s of next) {
    const now = { layer: s.layer, dom: s.dom };
    const natural = { layer: s.natural ?? s.layer, dom: s.dom };
    let key;
    if (picked.has(s.id) && s.z != null && above(natural)) { key = natural; out[s.id] = null; }
    else if (above(now)) key = now;
    else { key = lift(s); out[s.id] = key.layer; }
    prev = key;
  }
  // Out of range: number them all from 0 up instead.
  if (Object.values(out).some((v) => v != null && v > Z_MAX)) {
    for (const k of Object.keys(out)) delete out[k];
    next.forEach((s, i) => { out[s.id] = Math.min(i, Z_MAX); });
  }
  for (const s of next) if (s.id in out && out[s.id] === (s.z ?? null)) delete out[s.id];
  return out;
}

// --- reading the slide -----------------------------------------------------------------------------------------

function cssOf(el) {
  const cs = getComputedStyle(el);
  return {
    position: cs.position, zIndex: cs.zIndex, transform: cs.transform, translate: cs.translate, rotate: cs.rotate,
    scale: cs.scale, filter: cs.filter, opacity: cs.opacity, mixBlendMode: cs.mixBlendMode,
  };
}

// How an element would paint without its own z (the box-z class and its z-index), measured by taking them off.
function naturalLayer(el, flexItem) {
  const hadClass = el.classList.contains('box-z');
  const z = el.style.getPropertyValue('z-index');
  if (hadClass) el.classList.remove('box-z');
  if (z) el.style.removeProperty('z-index');
  const layer = layerOf(cssOf(el), { flexItem });
  if (hadClass) el.classList.add('box-z');
  if (z) el.style.setProperty('z-index', z);
  return layer;
}

/** The rendered children of a parent node (null: the slide's top level), measured for planArrange. */
export function measureSiblings(section, tree, parentId) {
  const list = parentId ? findNode(tree, parentId)?.node.children || [] : tree.nodes;
  const out = [];
  for (const node of list) {
    const el = nodeEl(section, node.id);
    if (!el) continue;
    const parentDisplay = el.parentElement ? getComputedStyle(el.parentElement).display : '';
    const flexItem = /flex|grid/.test(parentDisplay);
    const cs = cssOf(el);
    const rect = slideBox(section, el);
    out.push({
      id: node.id, dom: out.length, layer: layerOf(cs, { flexItem }), natural: naturalLayer(el, flexItem),
      z: node.style?.z, absolute: cs.position === 'absolute' || cs.position === 'fixed',
      rect: rect.w > 0 && rect.h > 0 ? rect : null,
    });
  }
  return out;
}

// Selected ids grouped by their parent node (null for the top level), skipping the star.
function byParent(tree, ids) {
  const groups = new Map();
  for (const id of ids) {
    if (id === 'mark' || !findNode(tree, id)) continue;
    const parent = findNode(tree, id).parent?.id ?? null;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(id);
  }
  return groups;
}

/**
 * Plan an op for the current selection: [{ parentId, plan }] for each parent whose stacking changes.
 * A frame paints its children as one layer among its own siblings, so an element in a layout's column could never
 * rise over the slide's image. To front and To back therefore also move each enclosing frame to the front or back
 * of its own siblings; Forward and Backward step the nearest enclosing frame when the element is already at the
 * end of its siblings.
 */
export function planSelection({ section, tree, selection }, op) {
  if (!section || !tree) return [];
  const plans = [];
  const seen = new Set();
  const parentOf = (id) => findNode(tree, id)?.parent?.id ?? null;
  for (const [parentId, ids] of byParent(tree, selection.ids)) {
    let level = parentId;
    let picked = ids;
    for (;;) {
      const key = `${level}|${picked.join(',')}`;
      if (seen.has(key)) break;
      seen.add(key);
      const plan = planArrange(measureSiblings(section, tree, level), picked, op);
      if (plan) plans.push({ parentId: level, plan });
      const climb = op === 'front' || op === 'back' || !plan;
      if (!climb || level == null) break;
      picked = [level];
      level = parentOf(level);
    }
  }
  return plans;
}

// Put the rendered children of a parent in a new order, leaving unrendered ones (an empty bound field) in place.
function reorderChildren(tree, parentId, docOrder) {
  const list = parentId ? findNode(tree, parentId)?.node.children : tree.nodes;
  if (!list) return;
  const byId = new Map(list.map((n) => [n.id, n]));
  const wanted = new Set(docOrder);
  const queue = docOrder.map((id) => byId.get(id)).filter(Boolean);
  for (let i = 0; i < list.length; i++) if (wanted.has(list[i].id)) list[i] = queue.shift();
}

export function arrange(ctx, op) {
  const { store, slide, selection } = ctx;
  const plans = planSelection(ctx, op);
  if (!plans.length) return false;
  store.breakCoalescing?.();
  const changed = editTree(store, slide.id, (tree) => {
    for (const { parentId, plan } of plans) {
      if (plan.reorder) reorderChildren(tree, parentId, plan.reorder);
      for (const [id, z] of Object.entries(plan.z || {})) {
        const node = findNode(tree, id)?.node;
        if (!node) continue;
        const style = { ...(node.style || {}) };
        if (z == null) delete style.z; else style.z = z;
        if (Object.keys(style).length) node.style = style; else delete node.style;
      }
    }
  }, { key: nodeKey(slide.id, selection.ids, `arrange-${op}`), detail: { nodes: [...selection.ids] } });
  store.breakCoalescing?.();
  return changed;
}

const arrangeable = (ctx) => Boolean(ctx.slide && ctx.tree && ctx.selection?.ids.some((id) => id !== 'mark'));

const COMMANDS = [
  ['forward', 'Bring forward', 'Mod+]'],
  ['backward', 'Send backward', 'Mod+['],
  ['front', 'Bring to front', 'Alt+Mod+]'],
  ['back', 'Send to back', 'Alt+Mod+['],
];
for (const [op, label, key] of COMMANDS) {
  registerCommand(`arrange.${op}`, { label, keys: [key], enabled: arrangeable, run: (ctx) => arrange(ctx, op) });
}

