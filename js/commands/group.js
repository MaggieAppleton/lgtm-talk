// Group and ungroup (slice 5). ⌘G wraps the selected siblings in a flex frame whose direction, gap and alignment
// are measured from where they sit; ⇧⌘G puts a frame's children back in its place. Either way the slide is measured
// before and after, and anything flow moved is put back with x/y offsets (and a pinned size where flow changed one),
// so nothing on the slide moves. A change that still moves something is undone. One undo step per action.

import { registerCommand } from '../commands.js';
import { editTree } from '../edit.js';
import { findNode, groupNodes, ungroupNode, moveNode, patchNodeStyle, walk } from '../tree.js';
import { measureNode } from '../tree-dom.js';

// Slide px: closer than this counts as unmoved.
const TOL = 0.5;
// After settling, anything further off than this undoes the change.
const LIMIT = 1;
const MAX_PASSES = 8;

const round1 = (v) => Math.round(v * 10) / 10;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/**
 * How some rects are arranged, as flex would lay them out. items: [{ id, rect: {x,y,w,h}, margin: {top,right,bottom,
 * left} }] in document order (slide px). `scale` converts slide px to the frame's own px. Returns { direction, gap,
 * align, order }: `order` is the ids along the main axis, `align` the cross-axis alignment (null for the default).
 */
export function arrangement(items, scale = 1) {
  const ids = items.map((i) => i.id);
  if (items.length < 2) return { direction: 'column', gap: 0, align: null, order: ids };
  const along = (axis) => [...items].sort((a, b) => (axis === 'x' ? a.rect.x - b.rect.x || a.rect.y - b.rect.y : a.rect.y - b.rect.y || a.rect.x - b.rect.x));
  const separate = (list, axis) => list.every((it, i) => i === 0
    || (axis === 'x' ? it.rect.x >= list[i - 1].rect.x + list[i - 1].rect.w - 1 : it.rect.y >= list[i - 1].rect.y + list[i - 1].rect.h - 1));
  const byX = along('x');
  const byY = along('y');
  const sepX = separate(byX, 'x');
  const sepY = separate(byY, 'y');
  let direction = 'column';
  if (sepX && !sepY) direction = 'row';
  else if (sepX && sepY) {
    // Diagonal: the axis the centres spread along more.
    const cs = items.map((i) => centre(i.rect));
    const spread = (k) => Math.max(...cs.map((c) => c[k])) - Math.min(...cs.map((c) => c[k]));
    direction = spread('x') > spread('y') ? 'row' : 'column';
  }
  const clean = direction === 'row' ? sepX : sepY;
  const list = clean ? (direction === 'row' ? byX : byY) : items;
  const m = (it, side) => it.margin?.[side] || 0;
  const gaps = clean ? list.slice(1).map((it, i) => {
    const prev = list[i];
    return direction === 'row'
      ? it.rect.x - (prev.rect.x + prev.rect.w) - m(prev, 'right') - m(it, 'left')
      : it.rect.y - (prev.rect.y + prev.rect.h) - m(prev, 'bottom') - m(it, 'top');
  }) : [0];
  const gap = Math.max(0, Math.round(median(gaps) / (scale || 1)));
  // Cross axis: start, centre or end when the items line up that way (a column of equal widths stretches).
  const r = list.map((it) => it.rect);
  const lineUp = (f) => r.every((x) => near(f(x), f(r[0])));
  let align = null;
  if (direction === 'row') {
    if (lineUp((x) => x.y)) align = 'start';
    else if (lineUp((x) => x.y + x.h / 2)) align = 'center';
    else if (lineUp((x) => x.y + x.h)) align = 'end';
    else align = 'start';
  } else if (!lineUp((x) => x.w)) {
    // Different widths: they aren't all stretched, so line them up the way they sit.
    if (lineUp((x) => x.x)) align = 'start';
    else if (lineUp((x) => x.x + x.w / 2)) align = 'center';
    else if (lineUp((x) => x.x + x.w)) align = 'end';
    else align = 'start';
  }
  return { direction, gap, align, order: list.map((it) => it.id) };
}

// --- measuring the slide -------------------------------------------------------------------------------------------

const parsePx = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

/**
 * Every addressed node on a rendered slide: id → { rect, flow, rotate, scale, parentScale, margin }. `flow` is the
 * rect without the node's own x/y offset (where flow puts it). The star is left out.
 */
export function snapshot(section) {
  const out = new Map();
  if (!section) return out;
  for (const el of section.querySelectorAll('[data-node]')) {
    const id = el.getAttribute('data-node');
    if (id === 'mark' || out.has(id)) continue;
    const m = measureNode(section, id);
    if (!m) continue;
    const cs = getComputedStyle(el);
    const [tx = 0, ty = 0] = String(cs.translate || '').split(/\s+/).map(parsePx);
    const k = m.parentScale || 1;
    out.set(id, {
      rect: m.rect, flow: { ...m.rect, x: m.rect.x - tx * k, y: m.rect.y - ty * k },
      rotate: m.rotate, scale: m.scale, parentScale: m.parentScale,
      margin: { top: parsePx(cs.marginTop), right: parsePx(cs.marginRight), bottom: parsePx(cs.marginBottom), left: parsePx(cs.marginLeft) },
    });
  }
  return out;
}

/**
 * The style patches that put moved nodes back, one level at a time: walking the tree from the top, a node whose size
 * changed gets it pinned (w, and h unless it is text), else one whose centre moved gets its x/y offset corrected, and
 * either way its subtree waits for the next pass (fixing a parent moves its children). `lead` maps a new frame's id
 * to the ids of its children: it moves so their union lands where it was. `loose` ids only compare centres (their
 * rotation changed). Returns [[id, patch]].
 */
export function corrections(tree, before, after, { lead = {}, loose = new Set() } = {}) {
  const out = [];
  const settled = new Set();
  walk(tree, (node, parent) => {
    if (parent && settled.has(parent.id)) { settled.add(node.id); return; }
    const a = after.get(node.id);
    if (!a) return;
    const st = node.style || {};
    const k = a.parentScale || 1;
    let want = null;
    if (lead[node.id]) {
      const kids = lead[node.id].filter((id) => before.has(id) && after.has(id));
      if (!kids.length) return;
      const u = (m) => ({ x: Math.min(...kids.map((id) => m.get(id).rect.x)), y: Math.min(...kids.map((id) => m.get(id).rect.y)) });
      const ub = u(before); const ua = u(after);
      want = { dx: ub.x - ua.x, dy: ub.y - ua.y };
    } else {
      const b = before.get(node.id);
      if (!b) return;
      if (!loose.has(node.id)) {
        const own = (a.scale || 1) * k;
        const patch = {};
        // Text rounds up, so a width that fits its words exactly doesn't wrap them.
        if (Math.abs(b.rect.w - a.rect.w) > TOL) patch.w = node.type === 'text' ? Math.ceil((b.rect.w / own) * 10) / 10 : round1(b.rect.w / own);
        if (Math.abs(b.rect.h - a.rect.h) > TOL && node.type !== 'text') patch.h = round1(b.rect.h / own);
        if (Object.keys(patch).length) { out.push([node.id, patch]); settled.add(node.id); return; }
      }
      const cb = centre(b.rect); const ca = centre(a.rect);
      want = { dx: cb.x - ca.x, dy: cb.y - ca.y };
    }
    if (Math.abs(want.dx) <= TOL && Math.abs(want.dy) <= TOL) return;
    out.push([node.id, { x: round1((st.x || 0) + want.dx / k), y: round1((st.y || 0) + want.dy / k) }]);
    settled.add(node.id);
  });
  return out;
}

/** Ids whose box differs between two snapshots by more than `limit` slide px (centres only for `loose` ids). */
export function movedIds(before, after, { limit = LIMIT, loose = new Set() } = {}) {
  const out = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) { out.push(id); continue; }
    const cb = centre(b.rect); const ca = centre(a.rect);
    const off = Math.max(Math.abs(cb.x - ca.x), Math.abs(cb.y - ca.y),
      loose.has(id) ? 0 : Math.abs(b.rect.w - a.rect.w), loose.has(id) ? 0 : Math.abs(b.rect.h - a.rect.h));
    if (off > limit) out.push(id);
  }
  return out;
}

// --- the structural edit, settled -------------------------------------------------------------------------------------

let seq = 0;

/**
 * Change a slide's tree (fn(tree) → result, or null to do nothing) and keep everything where it was. `section()`
 * returns the slide's rendered section (repainted after each change). Returns the result, or null when nothing
 * changed or the change was undone because something moved.
 */
export function settledEdit({ store, slideId, section, fn, adjust = null, lead = () => ({}), loose = () => new Set(), refused = null }) {
  const before = snapshot(section());
  const key = `structure:${slideId}:${++seq}`;
  store.breakCoalescing?.();
  let result = null;
  const changed = editTree(store, slideId, (tree) => { result = fn(tree); }, { key, detail: { source: 'group' } });
  if (!changed) return null;
  if (result == null) { revert(store); return null; }
  const opts = { lead: lead(result), loose: loose(result) };
  const tweaks = adjust ? adjust(result, before, snapshot(section())) : [];
  if (tweaks.length) {
    editTree(store, slideId, (t) => {
      for (const [id, patch] of tweaks) { const hit = findNode(t, id); if (hit) patchNodeStyle(hit.node, patch); }
    }, { key, detail: { source: 'group' } });
  }
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const tree = store.find(slideId)?.tree;
    const fixes = tree ? corrections(tree, before, snapshot(section()), opts) : [];
    if (!fixes.length) break;
    editTree(store, slideId, (t) => {
      for (const [id, patch] of fixes) { const hit = findNode(t, id); if (hit) patchNodeStyle(hit.node, patch); }
    }, { key, detail: { source: 'group' } });
  }
  // Nodes the change removed (an ungrouped frame) aren't on the slide to compare.
  const kept = new Set();
  walk(store.find(slideId)?.tree || { nodes: [] }, (n) => kept.add(n.id));
  const moved = movedIds(new Map([...before].filter(([id]) => kept.has(id))), snapshot(section()), { loose: opts.loose });
  store.breakCoalescing?.();
  if (moved.length) {
    revert(store);
    console.warn(`${refused || 'Undone'}: it would move ${moved.slice(0, 5).join(', ')}${moved.length > 5 ? '…' : ''}`);
    if (refused) notice(refused);
    return null;
  }
  return result;
}

// One undo restores the slide; the redo entry goes too, so the change can't come back.
function revert(store) {
  store.undo();
  store.redoStack?.pop();
}

// The editor's toast (#toast), when there is one.
let noticeTimer;
function notice(message) {
  const el = typeof document !== 'undefined' && document.getElementById?.('toast');
  if (!el) return;
  const text = document.createElement('span');
  text.textContent = message;
  el.replaceChildren(text);
  el.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.remove('visible'), 4000);
}

// --- group and ungroup ---------------------------------------------------------------------------------------------

/** The selected nodes, if they can be grouped: all siblings in the tree (never the star). */
export function groupable(tree, ids) {
  if (!tree || !ids?.length || ids.includes('mark')) return false;
  const hits = ids.map((id) => findNode(tree, id));
  return hits.every(Boolean) && hits.every((h) => h.parent === hits[0].parent);
}

/** The selected frames that can be ungrouped (not bound slots, not a scene's own wrapper). */
export function ungroupable(tree, ids) {
  if (!tree || !ids?.length) return [];
  return ids.map((id) => (id === 'mark' ? null : findNode(tree, id)?.node))
    .filter((n) => n && n.type === 'frame' && !n.slot && !/\bcustom-html\b/.test(n.class || '') && n.children?.length);
}

/** The frame style for grouping `ids`, measured from a snapshot. Returns { style, order }. */
export function groupStyle(snap, ids) {
  // Measured where flow puts each one: the children keep their own offsets inside the frame.
  const items = ids.filter((id) => snap.has(id)).map((id) => { const m = snap.get(id); return { id, rect: m.flow || m.rect, margin: m.margin, parentScale: m.parentScale }; });
  const scale = items[0]?.parentScale || 1;
  const { direction, gap, align, order } = arrangement(items, scale);
  const style = { display: 'flex', direction };
  if (gap) style.gap = gap;
  if (align) style.align = align;
  return { style, order: order.length === ids.length ? order : ids };
}

/**
 * Where children sit along a new frame's main axis, as justify-content: `frame` is the frame's rect, `union` the
 * children's (slide px). Centred or flush to the far end reads as center or end; otherwise null (start).
 */
export function placement(frame, union, direction) {
  const [pos, size] = /column/.test(direction) ? ['y', 'h'] : ['x', 'w'];
  if (!frame || !union || frame[size] - union[size] <= 2) return null;
  if (near(union[pos] + union[size] / 2, frame[pos] + frame[size] / 2, 1.5)) return 'center';
  if (near(union[pos] + union[size], frame[pos] + frame[size], 1.5)) return 'end';
  return null;
}

/**
 * The new frame's gap when the spacing between its children changed by the same amount everywhere (in flow, along
 * the frame's direction), else null. `order` is the children along the axis; before/after are snapshots.
 */
export function gapShift(order, before, after, style) {
  const ids = order.filter((i) => before.has(i) && after.has(i));
  if (ids.length < 2) return null;
  const column = /column/.test(style.direction);
  const space = (snap) => ids.slice(1).map((id, i) => {
    const a = snap.get(ids[i]).flow; const b = snap.get(id).flow;
    return column ? b.y - (a.y + a.h) : b.x - (a.x + a.w);
  });
  const was = space(before); const now = space(after);
  const shifts = was.map((v, i) => v - now[i]);
  const d = median(shifts);
  if (Math.abs(d) <= TOL || shifts.some((v) => Math.abs(v - d) > TOL)) return null;
  const k = before.get(ids[0]).parentScale || 1;
  return Math.max(0, Math.round((style.gap || 0) + d / k));
}

const unionOf = (rects) => {
  const x = Math.min(...rects.map((r) => r.x)); const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
};

/** Group the selection in place. Returns the new frame's id, or null. */
export function groupSelection({ store, canvas, selection }) {
  const slideId = selection.slideId;
  const ids = [...selection.ids];
  const section = () => canvas.focusedSection;
  const { style, order } = groupStyle(snapshot(section()), ids);
  const frameId = settledEdit({
    store, slideId, section,
    fn: (tree) => {
      if (!groupable(tree, ids)) return null;
      const id = groupNodes(tree, ids, { style });
      // Flex lays children out in tree order: put them in the order they sit along the axis.
      if (id) order.forEach((child, i) => moveNode(tree, child, id, i));
      return id;
    },
    // Children centred (or flush right) in the space the frame takes stay there through justify, not an offset.
    // A spacing change that is the same between every pair (a margin that only applied in the old parent, like a
    // layout body's top margin) goes into the gap, rather than leaving offsets and a pinned size behind.
    adjust: (id, before, after) => {
      const rects = ids.filter((i) => before.has(i)).map((i) => before.get(i).rect);
      const justify = rects.length && placement(after.get(id)?.rect, unionOf(rects), style.direction);
      const patch = {};
      if (justify) patch.justify = justify;
      const gap = gapShift(order, before, after, style);
      if (gap != null) patch.gap = gap;
      return Object.keys(patch).length ? [[id, patch]] : [];
    },
    lead: (id) => ({ [id]: ids }),
    refused: "Can't group these without moving them",
  });
  if (frameId) selection.set(slideId, [frameId]);
  return frameId;
}

const wrapAngle = (a) => { let v = ((a + 180) % 360 + 360) % 360 - 180; if (v === -180) v = 180; return round1(v); };

/** Ungroup the selected frames, folding their scale and rotation into the children. Returns the children's ids. */
export function ungroupSelection({ store, canvas, selection, tree }) {
  const slideId = selection.slideId;
  const frames = ungroupable(tree, selection.ids).map((n) => n.id);
  if (!frames.length) return null;
  const turned = new Set();
  const kids = settledEdit({
    store, slideId, section: () => canvas.focusedSection,
    fn: (t) => {
      const out = [];
      for (const id of frames) {
        const frame = findNode(t, id)?.node;
        if (!frame) continue;
        const { scale = 1, rotate = 0 } = frame.style || {};
        for (const child of frame.children || []) {
          const st = child.style || {};
          const patch = {};
          if (scale !== 1) patch.scale = Math.round((st.scale || 1) * scale * 100) / 100;
          if (rotate) { patch.rotate = wrapAngle((st.rotate || 0) + rotate); turned.add(child.id); }
          if (Object.keys(patch).length) patchNodeStyle(child, patch);
        }
        out.push(...(ungroupNode(t, id) || []));
      }
      return out.length ? out : null;
    },
    loose: () => turned,
    refused: "Can't ungroup this without moving things",
  });
  if (kids) selection.set(slideId, kids);
  return kids;
}

const hasSelection = (ctx) => Boolean(ctx.slide && ctx.canvas && ctx.selection?.ids.length);

registerCommand('group', {
  label: 'Group',
  keys: ['Mod+G'],
  enabled: (ctx) => hasSelection(ctx) && groupable(ctx.tree, ctx.selection.ids),
  run: (ctx) => groupSelection(ctx),
});

registerCommand('ungroup', {
  label: 'Ungroup',
  keys: ['Mod+Shift+G'],
  enabled: (ctx) => hasSelection(ctx) && ungroupable(ctx.tree, ctx.selection.ids).length > 0,
  run: (ctx) => ungroupSelection(ctx),
});
