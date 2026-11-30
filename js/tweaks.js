// Fine tuning for one slide: writing slide.style and slide.boxes, and the geometry behind direct manipulation in
// focus mode. Pure (no DOM), so tests/box-snap.test.mjs can run it in Node. All coordinates are 1280x720 slide px.

import { STYLE_NUMBERS, STYLE_CHOICES, STYLE_HEX, BOX_KEYS, BOX_RANGES, isHexColor } from './slides.js';

export const SNAP_X = [88, 640, 1192]; // content margins and the horizontal centre
export const SNAP_Y = [360]; // the vertical centre
export const SNAP_DISTANCE = 8;
export const TEXT_WIDTH = [120, 1120];
export const NUDGE = 4;
export const NUDGE_BIG = 16;
export const TEXT_BOXES = ['title', 'sub', 'body'];

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, places) => { const f = 10 ** places; return Math.floor(v * f + 0.5) / f + 0; };

// A screen-pixel distance in slide px, at camera zoom z.
export const screenToSlide = (d, z) => d / z;

// Set or clear style keys on a slide in place. null or '' removes a key; numbers are clamped and rounded.
// An empty style object is removed.
export function patchStyle(slide, patch) {
  const style = { ...(slide.style || {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value == null || value === '') delete style[key];
    else if (STYLE_NUMBERS[key]) style[key] = round(clamp(Number(value), ...STYLE_NUMBERS[key]), 1);
    else if (STYLE_CHOICES[key]?.includes(value)) style[key] = value;
    else if (STYLE_HEX.includes(key) && isHexColor(value)) style[key] = value.toLowerCase();
  }
  if (Object.keys(style).length) slide.style = style;
  else delete slide.style;
}

// Set or clear one element's box in place. Offsets of 0 and a scale of 1 are the defaults and are dropped, as are
// empty boxes and an empty boxes object. Offsets and widths keep 0.1px; scale keeps two decimals.
export function patchBox(slide, key, patch) {
  if (!BOX_KEYS.includes(key)) return;
  const boxes = { ...(slide.boxes || {}) };
  const box = { ...(boxes[key] || {}) };
  for (const [prop, value] of Object.entries(patch)) {
    if (!BOX_RANGES[prop]) continue;
    const v = value == null ? null : round(clamp(Number(value), ...BOX_RANGES[prop]), prop === 'scale' ? 2 : 1);
    if (v == null || !Number.isFinite(v) || (prop !== 'w' && v === (prop === 'scale' ? 1 : 0))) delete box[prop];
    else box[prop] = v;
  }
  if (Object.keys(box).length) boxes[key] = box;
  else delete boxes[key];
  if (Object.keys(boxes).length) slide.boxes = boxes;
  else delete slide.boxes;
}

// Clear every tweak on a slide.
export function resetTweaks(slide) {
  delete slide.style;
  delete slide.boxes;
}

export function hasTweaks(slide) {
  return Boolean(slide && ((slide.style && Object.keys(slide.style).length) || (slide.boxes && Object.keys(slide.boxes).length)));
}

// The nearest guide within `distance` of any of the given positions: { d, at } or null. d is the correction.
function nearest(positions, guides, distance) {
  let best = null;
  for (const at of guides) {
    for (const p of positions) {
      const d = at - p;
      if (Math.abs(d) <= distance && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at };
    }
  }
  return best;
}

/**
 * Snap a block being moved by (dx, dy) from `rect` ({ x, y, w, h }): its left edge, centre or right edge to the
 * vertical guides, and its top, centre or bottom to the horizontal ones. Returns the corrected delta and the guides
 * it snapped to, as [{ axis: 'x' | 'y', at }].
 */
export function snapMove(rect, dx, dy, { distance = SNAP_DISTANCE, guidesX = SNAP_X, guidesY = SNAP_Y, off = false } = {}) {
  if (off) return { dx, dy, guides: [] };
  const left = rect.x + dx;
  const top = rect.y + dy;
  const sx = nearest([left, left + rect.w / 2, left + rect.w], guidesX, distance);
  const sy = nearest([top, top + rect.h / 2, top + rect.h], guidesY, distance);
  const guides = [];
  if (sx) guides.push({ axis: 'x', at: sx.at });
  if (sy) guides.push({ axis: 'y', at: sy.at });
  return { dx: dx + (sx?.d ?? 0), dy: dy + (sy?.d ?? 0), guides };
}

/**
 * New width for a text block whose left or right edge is dragged by d slide px. The dragged edge snaps to the
 * vertical guides. Returns { w, left, guide }: `left` is where the block's left edge should now be, so the
 * opposite edge stays put.
 */
export function resizeText(rect, edge, d, { distance = SNAP_DISTANCE, guides = SNAP_X, off = false, range = TEXT_WIDTH } = {}) {
  const right = rect.x + rect.w;
  let moving = edge === 'right' ? right + d : rect.x + d;
  const s = off ? null : nearest([moving], guides, distance);
  if (s) moving += s.d;
  let w = edge === 'right' ? moving - rect.x : right - moving;
  w = round(clamp(w, ...range), 1);
  return { w, left: edge === 'right' ? rect.x : right - w, guide: s ? { axis: 'x', at: s.at } : null };
}

// Scale after dragging a corner from `from` to `to`, about the block's centre.
export function scaleFromDrag(center, from, to, startScale = 1) {
  const d0 = Math.hypot(from.x - center.x, from.y - center.y);
  if (!d0) return startScale;
  const d1 = Math.hypot(to.x - center.x, to.y - center.y);
  return round(clamp((startScale * d1) / d0, ...BOX_RANGES.scale), 2);
}
