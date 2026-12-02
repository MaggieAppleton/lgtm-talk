// Geometry for moving and resizing slide elements up close. Pure (no DOM), so tests/transform.test.mjs runs it in
// Node. Every rect is { x, y, w, h } in 1280x720 slide px; screen distances are converted by the caller.

export const SLIDE_W = 1280;
export const SLIDE_H = 720;
// Slide edges and centres, and the content margins.
export const SLIDE_GUIDES = { x: [0, 88, 640, 1192, 1280], y: [0, 56, 360, 672, 720] };
export const SNAP_SCREEN_PX = 6;
export const MIN_SIZE = 8;
export const NUDGE = 4;
export const NUDGE_BIG = 16;
export const NUDGE_FINE = 1;

const round1 = (v) => Math.floor(v * 10 + 0.5) / 10 + 0;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// The box round several rects; a turned rect counts by the box round its corners.
export function unionRect(rects) {
  const list = rects.filter(Boolean).map((r) => (r.rotate ? rotatedBounds(r) : r));
  if (!list.length) return null;
  const x = Math.min(...list.map((r) => r.x));
  const y = Math.min(...list.map((r) => r.y));
  const right = Math.max(...list.map((r) => r.x + r.w));
  const bottom = Math.max(...list.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
}

export const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// A rect from two corners in any order (a marquee).
export const rectFromPoints = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

/**
 * Snap lines from the slide and from other elements' rects. Each target is { at, lo, hi }: a position on its axis
 * and the extent of the thing that made it along the other axis (null for slide guides, which span the slide).
 */
export function snapTargets(rects = [], { slide = true } = {}) {
  const x = [];
  const y = [];
  if (slide) {
    for (const at of SLIDE_GUIDES.x) x.push({ at, lo: null, hi: null });
    for (const at of SLIDE_GUIDES.y) y.push({ at, lo: null, hi: null });
  }
  for (const r of rects) {
    if (!r || !(r.w > 0) || !(r.h > 0)) continue;
    for (const at of [r.x, r.x + r.w / 2, r.x + r.w]) x.push({ at, lo: r.y, hi: r.y + r.h });
    for (const at of [r.y, r.y + r.h / 2, r.y + r.h]) y.push({ at, lo: r.x, hi: r.x + r.w });
  }
  return { x, y };
}

// The nearest target to any of `positions` within `distance`: { d, at, targets } (every target at that spot).
function nearest(positions, targets, distance) {
  let best = null;
  for (const t of targets) {
    for (const p of positions) {
      const d = t.at - p;
      if (Math.abs(d) > distance) continue;
      if (!best || Math.abs(d) < Math.abs(best.d) - 1e-6) best = { d, at: t.at, targets: [t] };
      else if (Math.abs(t.at - best.at) < 1e-6) best.targets.push(t);
    }
  }
  return best;
}

// A guide line for a snap: across the slide for slide guides, else spanning the moved rect and what it met.
function guideFor(axis, hit, rect) {
  const [lo, hi] = axis === 'x' ? [rect.y, rect.y + rect.h] : [rect.x, rect.x + rect.w];
  if (hit.targets.some((t) => t.lo == null)) return { axis, at: hit.at, lo: null, hi: null };
  return {
    axis, at: hit.at,
    lo: Math.min(lo, ...hit.targets.map((t) => t.lo)),
    hi: Math.max(hi, ...hit.targets.map((t) => t.hi)),
  };
}

/**
 * Move `rect` by (dx, dy), snapping its edges or centre to the targets within `distance` (slide px). Returns the
 * corrected delta and the guides it snapped to: [{ axis, at, lo, hi }].
 */
export function snapMove(rect, dx, dy, { targets = snapTargets(), distance = SNAP_SCREEN_PX, off = false } = {}) {
  if (off) return { dx, dy, guides: [] };
  const left = rect.x + dx;
  const top = rect.y + dy;
  const sx = nearest([left, left + rect.w / 2, left + rect.w], targets.x, distance);
  const sy = nearest([top, top + rect.h / 2, top + rect.h], targets.y, distance);
  const out = { dx: dx + (sx?.d ?? 0), dy: dy + (sy?.d ?? 0), guides: [] };
  const moved = { ...rect, x: rect.x + out.dx, y: rect.y + out.dy };
  if (sx) out.guides.push(guideFor('x', sx, moved));
  if (sy) out.guides.push(guideFor('y', sy, moved));
  return out;
}

// Which edges a handle moves: -1 the left or top edge, 1 the right or bottom one, 0 neither.
export const HANDLES = {
  n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0],
  ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1],
};
export const isCorner = (handle) => handle?.length === 2;

/**
 * The rect after dragging a handle by (dx, dy) slide px.
 * - aspect: keep the start rect's proportions (corners on images, and every corner that scales text).
 * - fromCenter: grow or shrink about the centre (Option).
 * - Moving edges snap to the targets unless `off`.
 * Returns { rect, guides }. Sizes never go below MIN_SIZE.
 */
export function resizeRect(start, handle, dx, dy, {
  aspect = false, fromCenter = false, targets = snapTargets(), distance = SNAP_SCREEN_PX, off = false, min = MIN_SIZE,
} = {}) {
  const [hx, hy] = HANDLES[handle] || [0, 0];
  const k = fromCenter ? 2 : 1;
  // Snap the moving edges first, so the guide shows where they land.
  const guides = [];
  if (!off) {
    if (hx) {
      const edge = (hx > 0 ? start.x + start.w : start.x) + dx;
      const s = nearest([edge], targets.x, distance);
      if (s && !(aspect && hy && Math.abs(dy) * start.w > Math.abs(dx) * start.h)) { dx += s.d; guides.push(s); s.axis = 'x'; }
    }
    if (hy) {
      const edge = (hy > 0 ? start.y + start.h : start.y) + dy;
      const s = nearest([edge], targets.y, distance);
      if (s && !(aspect && hx && Math.abs(dx) * start.h >= Math.abs(dy) * start.w)) { dy += s.d; guides.push(s); s.axis = 'y'; }
    }
  }
  let w = hx ? start.w + hx * dx * k : start.w;
  let h = hy ? start.h + hy * dy * k : start.h;
  if (aspect && start.w > 0 && start.h > 0) {
    const sw = w / start.w;
    const sh = h / start.h;
    // The axis dragged further decides; a side handle drives its own axis.
    const s = !hy ? sw : !hx ? sh : Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh;
    const smin = Math.max(min / start.w, min / start.h);
    const sc = Math.max(s, smin);
    w = start.w * sc;
    h = start.h * sc;
  } else {
    w = Math.max(min, w);
    h = Math.max(min, h);
  }
  let x;
  let y;
  if (fromCenter) {
    x = start.x + (start.w - w) / 2;
    y = start.y + (start.h - h) / 2;
  } else {
    x = hx < 0 ? start.x + start.w - w : hx > 0 ? start.x : start.x + (start.w - w) / 2;
    y = hy < 0 ? start.y + start.h - h : hy > 0 ? start.y : start.y + (start.h - h) / 2;
    // With aspect on a side handle the other axis grows about its centre, as in Keynote.
    if (!hx) x = start.x + (start.w - w) / 2;
    if (!hy) y = start.y + (start.h - h) / 2;
  }
  const rect = { x, y, w, h };
  return { rect, guides: guides.map((s) => guideFor(s.axis, s, rect)) };
}

// The point of a rect a handle drag keeps still: the opposite edge or corner, or the centre with fromCenter.
export function anchorOf(rect, handle, fromCenter = false) {
  const [hx, hy] = HANDLES[handle] || [0, 0];
  if (fromCenter) return { fx: 0.5, fy: 0.5 };
  return { fx: hx < 0 ? 1 : hx > 0 ? 0 : 0.5, fy: hy < 0 ? 1 : hy > 0 ? 0 : 0.5 };
}

export const pointIn = (rect, { fx, fy }) => ({ x: rect.x + rect.w * fx, y: rect.y + rect.h * fy });

/**
 * How a node's style changes when its rendered rect goes from `start` to `next`, for a resize of `kind`:
 * - 'scale' (text corners, the star): scale = startScale * next.w / start.w
 * - 'size' (everything else): w and/or h in the node's own px (rendered px / (parent scale * own scale))
 * `info` is { scale, parentScale, w, h } as measured at the start, with w and h the CSS box size.
 * The position is corrected afterwards by measuring (see positionFix), since flow can move a resized node.
 */
export function sizePatch(kind, handle, start, next, info) {
  const [hx, hy] = HANDLES[handle] || [0, 0];
  if (kind === 'scale') return { scale: Math.round((info.scale || 1) * (next.w / start.w) * 100) / 100 };
  const k = (info.parentScale || 1) * (info.scale || 1);
  const patch = {};
  // The dragged axes, and the other axis too when an aspect lock changed it.
  if (hx || next.w !== start.w) patch.w = round1(next.w / k);
  if (hy || next.h !== start.h) patch.h = round1(next.h / k);
  return patch;
}

/**
 * The x/y offset that puts a node's anchor point back where it should be: `want` and `got` are slide px points,
 * `parentScale` converts slide px to the node's translate px.
 */
export function positionFix(style, want, got, parentScale = 1) {
  return {
    x: round1((style.x || 0) + (want.x - got.x) / (parentScale || 1)),
    y: round1((style.y || 0) + (want.y - got.y) / (parentScale || 1)),
  };
}

// The x/y after moving by (dx, dy) slide px.
export function movedOffset(style, dx, dy, parentScale = 1) {
  return { x: round1((style.x || 0) + dx / (parentScale || 1)), y: round1((style.y || 0) + dy / (parentScale || 1)) };
}

// Arrow key nudges: 4px, 16 with Shift, 1 with Option.
export function nudgeStep(e) {
  return e.altKey ? NUDGE_FINE : e.shiftKey ? NUDGE_BIG : NUDGE;
}

// --- rotation (slice 3) ------------------------------------------------------------------------------------------

export const ROTATE_STEP = 15;
// Without Shift, the right angles still catch within this many degrees.
export const ROTATE_CATCH = 3;

// An angle in (-180, 180].
export function normAngle(deg) {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return a + 0;
}

/**
 * The angle a rotate drag lands on: whole degrees, 15° steps with Shift, else caught by 0, 90, 180 and 270 within 3°.
 */
export function snapAngle(deg, { shift = false } = {}) {
  let a = normAngle(deg);
  if (shift) a = Math.round(a / ROTATE_STEP) * ROTATE_STEP;
  else {
    const right = Math.round(a / 90) * 90;
    a = Math.abs(a - right) <= ROTATE_CATCH ? right : Math.round(a);
  }
  return normAngle(a);
}

// The direction from `c` to `p` in degrees (clockwise on screen, 0 pointing right).
export const angleOf = (c, p) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;

// The angle after turning a node about its centre `c` from pointer `from` to pointer `to`, starting at `start`.
export function rotateBy(start, c, from, to, opts = {}) {
  return snapAngle((start || 0) + angleOf(c, to) - angleOf(c, from), opts);
}

const rad = (deg) => (deg * Math.PI) / 180;

// A point turned by `deg` about `c`.
export function rotatePoint(p, c, deg) {
  if (!deg) return { x: p.x, y: p.y };
  const cos = Math.cos(rad(deg));
  const sin = Math.sin(rad(deg));
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

// A screen-axis drag delta in a node's own axes, for a node turned by `deg`.
export function toLocal(dx, dy, deg) {
  if (!deg) return { dx, dy };
  const p = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -deg);
  return { dx: p.x, dy: p.y };
}

export const centreOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// Where a point of a rect ({ fx, fy } fractions, as anchorOf) is on the slide once the rect turns about its centre.
export function rotatedPoint(rect, anchor, deg = rect.rotate || 0) {
  return rotatePoint(pointIn(rect, anchor), centreOf(rect), deg);
}

// The axis-aligned box round a rect turned about its centre by `deg` (rect.rotate when not given).
export function rotatedBounds(rect, deg = rect.rotate || 0) {
  if (!deg) return { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  const c = centreOf(rect);
  const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([fx, fy]) => rotatePoint(pointIn(rect, { fx, fy }), c, deg));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// The resize cursor for a handle on a node turned by `deg`: the handle's own direction, turned with it.
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
const HANDLE_ANGLE = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
export function resizeCursor(handle, deg = 0) {
  const a = (((HANDLE_ANGLE[handle] ?? 0) + deg) % 180 + 180) % 180;
  return RESIZE_CURSORS[Math.round(a / 45) % 4];
}
