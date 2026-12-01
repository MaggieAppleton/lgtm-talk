// The canvas: every slide laid out in deck order, up to N per row, on a
// pannable, zoomable plane. Slides are rendered at their real 1280×720 size in
// world space; the camera scales the whole world.

import { renderSection, renderHeading, renderSubtitle, dividerNumbers, backgroundOf, boxOf, animateRunAt, SLIDE_W as W, SLIDE_H as H } from './slides.js';
import { settleMarks, themeOf } from './theme.js';
import { icon } from './icons.js';
import { snapMove, resizeText, scaleFromDrag, screenToSlide, patchBox, TEXT_BOXES, NUDGE, NUDGE_BIG } from './tweaks.js';

const GAP_X = 160;
const GAP_Y = 260; // room for the label above each slide
const PAD = 56; // screen px around the deck when fitting
const MIN_Z = 0.03;
const MAX_Z = 2;
const DRAG_THRESHOLD = 4;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeOut = (t) => 1 - (1 - t) ** 4;
const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

let plaintextOnly;
function editableValue() {
  if (plaintextOnly == null) {
    const probe = document.createElement('div');
    probe.contentEditable = 'plaintext-only';
    plaintextOnly = probe.contentEditable === 'plaintext-only';
  }
  return plaintextOnly ? 'plaintext-only' : 'true';
}

// Mark the elements of a rendered slide that can be selected and moved up close, by their slide.boxes key.
// Text hidden by the composition is left out.
function tagBoxes(section) {
  const tag = (el, key) => { if (el) el.dataset.box = key; };
  const copy = section.querySelector(':scope > .slide-copy:not(.is-hidden)');
  if (copy) {
    tag(copy.querySelector(':scope > :is(h1, h2)'), 'title');
    tag(copy.querySelector(':scope > .sub'), 'sub');
    tag(copy.querySelector(':scope > .body'), 'body');
  } else if (section.classList.contains('divider')) {
    tag(section.querySelector(':scope > h2'), 'title');
    tag(section.querySelector(':scope > .num'), 'sub');
  } else {
    // A slotted inline scene: its title, subtitle and body slots move like the copy they stand in for.
    const scene = section.querySelector('.custom-html.ft-inline');
    if (scene) for (const key of TEXT_BOXES) tag(scene.querySelector(`[data-slot="${key}"]`), key);
  }
  const pair = section.querySelector(':scope > .media-pair');
  if (pair) { tag(pair.children[0], 'media'); tag(pair.children[1], 'media2'); }
  else tag(section.querySelector(':scope > :is(.media, .media-frame, .custom-html)'), 'media');
  tag(section.querySelector('.theme-marks > .theme-mark'), 'mark');
}

export class Canvas extends EventTarget {
  constructor({ viewport, store, announce }) {
    super();
    this.viewport = viewport;
    this.store = store;
    this.announce = announce || (() => {});
    this.world = document.createElement('div');
    this.world.className = 'world';
    this.slot = document.createElement('div');
    this.slot.className = 'drop-slot';
    this.slot.setAttribute('aria-hidden', 'true');
    this.world.append(this.slot);
    viewport.append(this.world);

    this.cards = new Map(); // id -> { el, surface, label, key }
    this.cols = 8;
    this.cam = { x: 0, y: 0, z: 0.1 };
    this.autoFit = true;
    this.selectedId = null;
    this.focusedId = null;
    this.prevCam = null;
    this.spaceHeld = false;
    this.tween = null;
    this.box = null; // the selected element key on the focused slide: title, sub, body, media or media2
    this.boxDrag = null;
    this.overlay = this.createOverlay();

    this.bindPointer();
    this.bindKeys();
    this.bindInlineEditing();
    this.bindFileDrop();
    new ResizeObserver(() => {
      if (!this.store.deck) return;
      if (this.focusedId) this.fitCard(this.focusedId, false);
      else if (this.autoFit) this.fit(false);
    }).observe(viewport);
  }

  // --- layout -------------------------------------------------------------------

  get pitchX() { return W + GAP_X; }
  get pitchY() { return H + GAP_Y; }

  slotPos(i) {
    return { x: (i % this.cols) * this.pitchX, y: Math.floor(i / this.cols) * this.pitchY };
  }

  bounds() {
    const n = Math.max(1, this.store.deck?.slides.length || 0);
    const cols = Math.min(this.cols, n);
    const rows = Math.ceil(n / this.cols);
    // Labels sit above each row, so include the first label's height.
    return { x: 0, y: -GAP_Y * 0.4, w: cols * W + (cols - 1) * GAP_X, h: rows * H + (rows - 1) * GAP_Y + GAP_Y * 0.4 };
  }

  setCols(n) {
    this.cols = clamp(n, 1, 8);
    this.layout();
    if (this.focusedId) this.fitCard(this.focusedId, true);
    else if (this.autoFit) this.fit(true);
    else if (this.selectedId) this.reveal(this.selectedId);
    this.dispatchEvent(new Event('cols'));
  }

  // Sync cards with the deck. `skipId` keeps a card that is being typed into untouched.
  render({ skipId = null } = {}) {
    const slides = this.store.slides;
    const nums = dividerNumbers(slides);
    const live = new Set();
    slides.forEach((slide, i) => {
      live.add(slide.id);
      let card = this.cards.get(slide.id);
      if (!card) card = this.createCard(slide.id);
      const run = animateRunAt(slides, i);
      const runKey = run ? `${run.group}:${run.stage}/${run.length}` : '';
      const key = JSON.stringify(slide) + '|' + nums.get(slide.id) + '|' + i + '|' + runKey;
      if (card.key !== key && slide.id !== skipId) {
        card.key = key;
        this.paint(card, slide, i, slides.length, nums.get(slide.id), run);
      }
    });
    for (const [id, card] of this.cards) {
      if (!live.has(id)) {
        card.el.remove();
        this.cards.delete(id);
      }
    }
    if (this.selectedId && !live.has(this.selectedId)) this.selectedId = null;
    if (this.focusedId && !live.has(this.focusedId)) this.unfocus();
    const prevFocused = this.focusedId ? this.cards.get(this.focusedId) : null;
    const prevPos = prevFocused ? { x: prevFocused.x, y: prevFocused.y } : null;
    this.layout();
    if (this.focusedId && prevPos) {
      const curr = this.cards.get(this.focusedId);
      if (curr && (curr.x !== prevPos.x || curr.y !== prevPos.y)) this.fitCard(this.focusedId, false);
    }
    this.syncSelection();
    this.syncBox();
  }

  createCard(id) {
    const el = document.createElement('div');
    el.className = 'card entering';
    el.dataset.id = id;
    el.id = `card-${id}`;
    el.setAttribute('role', 'option');
    const label = document.createElement('div');
    label.className = 'card-label';
    const surface = document.createElement('div');
    surface.className = 'card-surface';
    el.append(label, surface);
    this.world.append(el);
    const card = { el, label, surface, key: null };
    this.cards.set(id, card);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('entering')));
    return card;
  }

  paint(card, slide, index, total, number, run = null) {
    const section = renderSection(slide, { mode: 'canvas', number });
    const reveal = document.createElement('div');
    reveal.className = 'reveal';
    const holder = document.createElement('div');
    holder.className = 'slides';
    holder.append(section);
    reveal.append(holder);
    card.surface.replaceChildren(reveal);
    card.surface.style.background = backgroundOf(slide);
    card.section = section;
    tagBoxes(section);
    settleMarks(section);

    const num = document.createElement('span');
    num.className = 'card-num';
    num.textContent = String(index + 1);
    const title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = slide.title || 'Untitled';
    const labelParts = [num, title];
    if (run && run.length > 1) {
      const badge = document.createElement('span');
      badge.className = `card-morph${run.linkedFromPrev ? ' is-linked' : ''}`;
      badge.title = `Smooth transition (${run.group}): stage ${run.stage} of ${run.length}`;
      badge.append(icon('morph'), `${run.stage}/${run.length}`);
      labelParts.push(badge);
    }
    card.label.replaceChildren(...labelParts);
    card.el.classList.toggle('is-morph-linked', Boolean(run && run.linkedFromPrev));
    card.el.setAttribute('aria-label', `Slide ${index + 1} of ${total}: ${slide.title || 'Untitled'}`);
    if (slide.id === this.focusedId) this.makeEditable(card);
  }

  layout(order = this.store.slides.map((s) => s.id), skip = null) {
    order.forEach((id, i) => {
      const card = this.cards.get(id);
      if (!card || id === skip) return;
      const { x, y } = this.slotPos(i);
      card.x = x;
      card.y = y;
      card.el.style.transform = `translate(${x}px, ${y}px)`;
    });
  }

  // --- camera -------------------------------------------------------------------

  applyCamera() {
    const { x, y, z } = this.cam;
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    this.viewport.style.setProperty('--z', z);
    // Labels are constant-size on screen; hide them once they'd crowd the rows.
    this.viewport.classList.toggle('far', z < 0.065);
    this.dispatchEvent(new Event('camera'));
  }

  setCamera(target, animate = true) {
    target.z = clamp(target.z, MIN_Z, MAX_Z);
    cancelAnimationFrame(this.tween);
    if (!animate || reduceMotion.matches) {
      this.cam = { ...target };
      this.applyCamera();
      return;
    }
    const from = { ...this.cam };
    const dist = Math.hypot(target.x - from.x, target.y - from.y) + Math.abs(Math.log(target.z / from.z)) * 400;
    const duration = clamp(260 + dist * 0.12, 280, 520);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const e = easeOut(t);
      // Interpolate zoom geometrically so it feels even at every scale.
      const z = from.z * (target.z / from.z) ** e;
      this.cam = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, z };
      this.applyCamera();
      if (t < 1) this.tween = requestAnimationFrame(step);
    };
    this.tween = requestAnimationFrame(step);
  }

  stopTween() { cancelAnimationFrame(this.tween); }

  frameRect(rect, animate, maxZ = 1, pad = PAD) {
    const vw = this.viewport.clientWidth;
    const vh = this.viewport.clientHeight;
    const z = clamp(Math.min((vw - pad * 2) / rect.w, (vh - pad * 2) / rect.h), MIN_Z, maxZ);
    this.setCamera({ z, x: (vw - rect.w * z) / 2 - rect.x * z, y: (vh - rect.h * z) / 2 - rect.y * z }, animate);
  }

  fit(animate = true) {
    if (this.focusedId) this.unfocus(false);
    this.autoFit = true;
    this.frameRect(this.bounds(), animate, 1);
  }

  zoomAt(factor, sx, sy, animate = false) {
    this.autoFit = false;
    const r = this.viewport.getBoundingClientRect();
    const px = sx - r.left;
    const py = sy - r.top;
    const z = clamp(this.cam.z * factor, MIN_Z, MAX_Z);
    const k = z / this.cam.z;
    this.setCamera({ z, x: px - (px - this.cam.x) * k, y: py - (py - this.cam.y) * k }, animate);
  }

  zoomBy(factor) {
    const r = this.viewport.getBoundingClientRect();
    this.zoomAt(factor, r.left + r.width / 2, r.top + r.height / 2, true);
  }

  zoomToSelection() {
    if (!this.selectedId) return this.fit();
    this.autoFit = false;
    const c = this.cards.get(this.selectedId);
    this.frameRect({ x: c.x, y: c.y - 60, w: W, h: H + 60 }, true, 1);
  }

  panBy(dx, dy) {
    this.autoFit = false;
    this.stopTween();
    this.cam.x += dx;
    this.cam.y += dy;
    this.applyCamera();
  }

  toWorld(sx, sy) {
    const r = this.viewport.getBoundingClientRect();
    return { x: (sx - r.left - this.cam.x) / this.cam.z, y: (sy - r.top - this.cam.y) / this.cam.z };
  }

  // Pan just enough to bring a card fully into view.
  reveal(id) {
    const c = this.cards.get(id);
    if (!c) return;
    const vw = this.viewport.clientWidth;
    const vh = this.viewport.clientHeight;
    const { z } = this.cam;
    const left = c.x * z + this.cam.x;
    const top = (c.y - 70) * z + this.cam.y;
    const right = left + W * z;
    const bottom = (c.y + H) * z + this.cam.y;
    let dx = 0;
    let dy = 0;
    const m = 32;
    if (W * z > vw - m * 2 || (H + 70) * z > vh - m * 2) return this.zoomToSelection();
    if (left < m) dx = m - left; else if (right > vw - m) dx = vw - m - right;
    if (top < m) dy = m - top; else if (bottom > vh - m) dy = vh - m - bottom;
    if (dx || dy) {
      this.autoFit = false;
      this.setCamera({ ...this.cam, x: this.cam.x + dx, y: this.cam.y + dy }, true);
    }
  }

  // --- selection and focus ------------------------------------------------------

  select(id, { reveal = false } = {}) {
    if (this.selectedId === id) {
      if (reveal && id) this.reveal(id);
      return;
    }
    this.selectedId = id;
    this.syncSelection();
    if (reveal && id) this.reveal(id);
    this.dispatchEvent(new CustomEvent('select', { detail: { id } }));
  }

  syncSelection() {
    for (const [id, card] of this.cards) {
      const on = id === this.selectedId;
      card.el.classList.toggle('selected', on);
      card.el.setAttribute('aria-selected', String(on));
      card.el.classList.toggle('focused', id === this.focusedId);
    }
    if (this.selectedId) this.viewport.setAttribute('aria-activedescendant', `card-${this.selectedId}`);
    else this.viewport.removeAttribute('aria-activedescendant');
  }

  moveSelection(dx, dy) {
    const n = this.store.slides.length;
    if (!n) return;
    const i = this.selectedId ? this.store.indexOf(this.selectedId) : -1;
    let next = i < 0 ? 0 : i + dx + dy * this.cols;
    next = clamp(next, 0, n - 1);
    const id = this.store.slides[next].id;
    if (this.focusedId) this.focus(id);
    else this.select(id, { reveal: true });
  }

  fitCard(id, animate = true) {
    const c = this.cards.get(id);
    if (!c) return;
    this.frameRect({ x: c.x, y: c.y, w: W, h: H }, animate, 1.5, 40);
  }

  focus(id) {
    const card = this.cards.get(id);
    if (!card) return;
    if (!this.focusedId) this.prevCam = { ...this.cam, autoFit: this.autoFit };
    const prev = this.cards.get(this.focusedId);
    if (prev && prev !== card) this.clearEditable(prev);
    if (id !== this.focusedId) this.selectBox(null);
    this.focusedId = id;
    this.autoFit = false;
    this.select(id);
    this.viewport.classList.add('is-focus');
    this.syncSelection();
    this.makeEditable(card);
    this.fitCard(id, true);
    this.dispatchEvent(new CustomEvent('focus', { detail: { id } }));
  }

  unfocus(animate = true) {
    if (!this.focusedId) return;
    const card = this.cards.get(this.focusedId);
    if (card) this.clearEditable(card);
    this.selectBox(null);
    const id = this.focusedId;
    this.focusedId = null;
    this.viewport.classList.remove('is-focus');
    this.syncSelection();
    if (document.activeElement && card?.el.contains(document.activeElement)) this.viewport.focus({ preventScroll: true });
    if (this.prevCam) {
      const { autoFit, ...cam } = this.prevCam;
      this.autoFit = autoFit;
      if (autoFit) this.frameRect(this.bounds(), animate, 1);
      else this.setCamera(cam, animate);
      this.prevCam = null;
    }
    // Make sure the slide we left is still in view.
    if (animate && !this.autoFit) setTimeout(() => {
      if (!this.focusedId && !this.autoFit) this.reveal(id);
    }, 550);
    this.dispatchEvent(new CustomEvent('focus', { detail: { id: null } }));
  }

  // Up close, text shows placeholders when empty. Clicking a block selects it; double-clicking edits its text.
  makeEditable(card) {
    for (const el of card.surface.querySelectorAll('[data-field]')) {
      // Text hidden by the composition stays in the markup for screen readers; edit it in the inspector.
      if (el.closest('.slide-copy.is-hidden')) continue;
      if (el.dataset.field === 'body' && el.dataset.plain === 'false') {
        el.title = 'Lists are edited in the inspector';
        continue;
      }
      el.dataset.placeholder = { title: 'Title', sub: 'Subtitle', body: 'Body', media: 'Describe the visual', media2: 'Describe the second visual' }[el.dataset.field] || '';
    }
  }

  clearEditable(card) {
    for (const el of card.surface.querySelectorAll('[contenteditable]')) el.removeAttribute('contenteditable');
    for (const el of card.surface.querySelectorAll('[data-placeholder]')) delete el.dataset.placeholder;
  }

  // Start editing one text field of the focused slide, with the caret at a screen point or at the end.
  editField(key = 'title', point = null) {
    const card = this.cards.get(this.focusedId);
    const block = card?.section?.querySelector(`[data-box="${key}"]`);
    const el = block?.matches('[data-field]') ? block : block?.querySelector('[data-field]');
    if (!el || (el.dataset.field === 'body' && el.dataset.plain === 'false')) return false;
    el.contentEditable = editableValue();
    el.spellcheck = true;
    el.focus({ preventScroll: true });
    const sel = getSelection();
    let range = null;
    if (point) {
      if (document.caretPositionFromPoint) {
        const pos = document.caretPositionFromPoint(point.x, point.y);
        if (pos && el.contains(pos.offsetNode)) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); }
      } else if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(point.x, point.y);
        if (r && el.contains(r.startContainer)) range = r;
      }
    }
    if (!range) { range = document.createRange(); range.selectNodeContents(el); range.collapse(false); }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    this.selectBox(null);
    return true;
  }

  // --- boxes: select, move and resize one element of the focused slide ---------------------------------------

  createOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'box-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    const frame = document.createElement('div');
    frame.className = 'box-frame';
    for (const h of ['w', 'e', 'nw', 'ne', 'sw', 'se']) {
      const handle = document.createElement('span');
      handle.className = `box-handle h-${h}`;
      handle.dataset.handle = h;
      frame.append(handle);
    }
    const guides = document.createElement('div');
    guides.className = 'box-guides';
    overlay.append(frame, guides);
    this.boxResize = new ResizeObserver(() => { if (!this.boxDrag) this.placeOverlay(); });
    return overlay;
  }

  boxEl(key = this.box) {
    if (!key || !this.focusedId) return null;
    return this.cards.get(this.focusedId)?.section?.querySelector(`[data-box="${key}"]`) || null;
  }

  selectBox(key) {
    if (key === this.box) return;
    this.box = key;
    this.syncBox();
    this.dispatchEvent(new CustomEvent('box', { detail: { key } }));
  }

  // Keep the selection overlay on the focused card, around the selected element, or hide it.
  syncBox() {
    const el = this.boxEl();
    if (this.box && !el) { this.box = null; this.dispatchEvent(new CustomEvent('box', { detail: { key: null } })); }
    const card = this.cards.get(this.focusedId);
    this.boxResize.disconnect();
    if (!this.box || !card) { this.overlay.remove(); return; }
    if (this.overlay.parentNode !== card.el) card.el.append(this.overlay);
    this.overlay.dataset.kind = TEXT_BOXES.includes(this.box) ? 'text' : 'media';
    this.boxResize.observe(el);
    this.placeOverlay();
  }

  // An element's rectangle in slide px, including its offsets and scale.
  slideRect(el) {
    const section = el.closest('section');
    const s = section.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const k = s.width / W || 1;
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  }

  placeOverlay(rect = null, guides = []) {
    const el = this.boxEl();
    if (!el) return;
    const r = rect || this.slideRect(el);
    const frame = this.overlay.firstChild;
    Object.assign(frame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    this.overlay.lastChild.replaceChildren(...guides.map((g) => {
      const line = document.createElement('div');
      line.className = `box-guide ${g.axis}`;
      line.style[g.axis === 'x' ? 'left' : 'top'] = `${g.at}px`;
      return line;
    }));
  }

  // Live preview while dragging: write the box straight onto the element; the deck changes once, at the end.
  previewBox(el, box) {
    const set = (prop, v) => (v == null ? el.style.removeProperty(prop) : el.style.setProperty(prop, v));
    el.classList.add('has-box');
    el.classList.toggle('box-w', box.w != null);
    set('--box-x', box.x != null ? `${box.x}px` : null);
    set('--box-y', box.y != null ? `${box.y}px` : null);
    set('--box-w', box.w != null ? `${box.w}px` : null);
    set('--box-scale', box.scale != null ? String(box.scale) : null);
  }

  commitBox(key, patch, coalesceKey = null) {
    const id = this.focusedId;
    if (!id) return;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (s) patchBox(s, key, patch);
    }, { key: coalesceKey, detail: { ids: [id], source: 'box' } });
  }

  nudgeBox(dx, dy) {
    const slide = this.store.find(this.focusedId);
    if (!slide || !this.box) return;
    const box = boxOf(slide, this.box) || {};
    this.commitBox(this.box, { x: (box.x || 0) + dx, y: (box.y || 0) + dy }, `box:${slide.id}:${this.box}`);
  }

  resetBox() {
    if (!this.box) return;
    this.store.breakCoalescing();
    this.commitBox(this.box, { x: null, y: null, w: null, scale: null });
  }

  beginBoxDrag(g) {
    const el = this.boxEl(g.box);
    const slide = this.store.find(this.focusedId);
    if (!el || !slide) return false;
    const start = boxOf(slide, g.box) || {};
    const section = el.closest('section');
    const s = section.getBoundingClientRect();
    const k = s.width / W || 1;
    const rect = this.slideRect(el);
    this.boxDrag = {
      key: g.box, handle: g.handle || null, el, start, rect, box: { ...start },
      origin: { x: g.x, y: g.y },
      toSlide: (cx, cy) => ({ x: (cx - s.left) / k, y: (cy - s.top) / k }),
    };
    this.viewport.classList.add('is-boxing');
    this.overlay.classList.add('is-active');
    return true;
  }

  boxDragMove(e) {
    const d = this.boxDrag;
    const dx = screenToSlide(e.clientX - d.origin.x, this.cam.z);
    const dy = screenToSlide(e.clientY - d.origin.y, this.cam.z);
    const off = e.altKey;
    const round1 = (v) => Math.round(v * 10) / 10;
    let rect = d.rect;
    let guides = [];
    if (!d.handle) {
      const m = snapMove(d.rect, dx, dy, { off });
      d.box = { ...d.box, x: round1((d.start.x || 0) + m.dx), y: round1((d.start.y || 0) + m.dy) };
      rect = { ...d.rect, x: d.rect.x + m.dx, y: d.rect.y + m.dy };
      guides = m.guides;
      this.previewBox(d.el, d.box);
    } else if (d.handle === 'w' || d.handle === 'e') {
      const r = resizeText(d.rect, d.handle === 'e' ? 'right' : 'left', dx, { off });
      d.box = { ...d.box, w: r.w };
      this.previewBox(d.el, d.box);
      // Keep the opposite edge where it was, whatever the block's alignment does with the new width.
      const now = this.slideRect(d.el);
      d.box.x = round1((d.box.x || 0) + (r.left - now.x));
      this.previewBox(d.el, d.box);
      rect = { ...now, x: r.left, w: r.w };
      if (r.guide) guides = [r.guide];
    } else {
      const center = { x: d.rect.x + d.rect.w / 2, y: d.rect.y + d.rect.h / 2 };
      const from = d.toSlide(d.origin.x, d.origin.y);
      const to = d.toSlide(e.clientX, e.clientY);
      const scale = scaleFromDrag(center, from, to, d.start.scale ?? 1);
      d.box = { ...d.box, scale };
      const k = scale / (d.start.scale ?? 1);
      rect = { x: center.x - (d.rect.w * k) / 2, y: center.y - (d.rect.h * k) / 2, w: d.rect.w * k, h: d.rect.h * k };
      this.previewBox(d.el, d.box);
    }
    this.placeOverlay(rect, guides);
  }

  endBoxDrag(cancel = false) {
    const d = this.boxDrag;
    if (!d) return;
    this.boxDrag = null;
    this.viewport.classList.remove('is-boxing');
    this.overlay.classList.remove('is-active');
    if (cancel) {
      this.previewBox(d.el, d.start);
      if (!boxOf(this.store.find(this.focusedId) || {}, d.key)) d.el.classList.remove('has-box', 'box-w');
      this.placeOverlay();
      return;
    }
    // One undo step per gesture. Repainting the card settles the marks around the moved text.
    this.store.breakCoalescing();
    this.commitBox(d.key, { x: d.box.x ?? null, y: d.box.y ?? null, w: d.box.w ?? null, scale: d.box.scale ?? null });
    this.placeOverlay();
  }

  // --- reordering ---------------------------------------------------------------

  moveSlide(id, to) {
    const from = this.store.indexOf(id);
    const n = this.store.slides.length;
    to = clamp(to, 0, n - 1);
    if (from < 0 || from === to) return false;
    this.store.change((deck) => {
      const [s] = deck.slides.splice(from, 1);
      deck.slides.splice(to, 0, s);
    }, { detail: { ids: [id], reorder: true } });
    this.announce(`Moved to position ${to + 1} of ${n}`);
    return true;
  }

  slotAt(cx, cy) {
    const n = this.store.slides.length;
    const col = clamp(Math.round((cx - W / 2) / this.pitchX), 0, this.cols - 1);
    const row = clamp(Math.round((cy - H / 2) / this.pitchY), 0, Math.ceil(n / this.cols) - 1);
    return clamp(row * this.cols + col, 0, n - 1);
  }

  beginDrag(id, e) {
    const card = this.cards.get(id);
    const p = this.toWorld(e.clientX, e.clientY);
    // A slide can be picked up while it is still settling into its slot.
    // Freeze its painted position so the pointer never jumps to a logical slot.
    const matrix = new DOMMatrix(getComputedStyle(card.el).transform);
    const visual = { x: matrix.m41, y: matrix.m42 };
    this.drag = {
      id, card,
      from: this.store.indexOf(id),
      to: this.store.indexOf(id),
      grab: { x: p.x - visual.x, y: p.y - visual.y },
      last: { x: e.clientX, y: e.clientY },
    };
    this.select(id);
    card.el.classList.add('dragging');
    card.el.style.transform = `translate(${visual.x}px, ${visual.y}px)`;
    this.viewport.classList.add('is-dragging');
    this.placeSlot(this.drag.to);
    this.slot.classList.add('visible');
    this.edgeLoop();
  }

  placeSlot(i) {
    const { x, y } = this.slotPos(i);
    this.slot.style.transform = `translate(${x}px, ${y}px)`;
  }

  dragMove(clientX, clientY) {
    const d = this.drag;
    if (!d) return;
    d.last = { x: clientX, y: clientY };
    const p = this.toWorld(clientX, clientY);
    const x = p.x - d.grab.x;
    const y = p.y - d.grab.y;
    d.card.el.style.transform = `translate(${x}px, ${y}px)`;
    const to = this.slotAt(x + W / 2, y + H / 2);
    if (to !== d.to) {
      d.to = to;
      const order = this.store.slides.map((s) => s.id).filter((sid) => sid !== d.id);
      order.splice(to, 0, d.id);
      this.layout(order, d.id);
      this.placeSlot(to);
    }
  }

  // Pan the canvas while a dragged slide is held near an edge.
  edgeLoop() {
    const tick = () => {
      if (!this.drag) return;
      const r = this.viewport.getBoundingClientRect();
      const { x, y } = this.drag.last;
      const edge = 56;
      const speed = (dist) => (dist < edge ? ((edge - dist) / edge) * 14 : 0);
      const dx = speed(x - r.left) - speed(r.right - x);
      const dy = speed(y - r.top) - speed(r.bottom - y);
      if (dx || dy) {
        this.panBy(dx, dy);
        this.dragMove(x, y);
      }
      this.drag.raf = requestAnimationFrame(tick);
    };
    this.drag.raf = requestAnimationFrame(tick);
  }

  endDrag(cancel = false) {
    const d = this.drag;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    this.drag = null;
    d.card.el.classList.remove('dragging');
    d.card.el.classList.add('settling');
    setTimeout(() => d.card.el.classList.remove('settling'), 420);
    this.viewport.classList.remove('is-dragging');
    this.slot.classList.remove('visible');
    if (cancel || !this.moveSlide(d.id, d.to)) this.layout();
  }

  // --- input ----------------------------------------------------------------------

  // Up close, hit-test the decorative .theme-mark when no foreground box was clicked, with a comfortable touch pad.
  hitMark(clientX, clientY) {
    const card = this.cards.get(this.focusedId);
    const mark = card?.section?.querySelector('.theme-mark[data-box="mark"]');
    if (!mark || mark.classList.contains('is-cleared')) return null;
    const r = mark.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const pad = Math.max(4, (28 - Math.min(r.width, r.height)) / 2);
    if (clientX >= r.left - pad && clientX <= r.right + pad && clientY >= r.top - pad && clientY <= r.bottom + pad) {
      return mark;
    }
    return null;
  }

  bindPointer() {
    const vp = this.viewport;
    let gesture = null;

    vp.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      const cardEl = e.target.closest('.card');
      const editing = e.target.closest('[contenteditable]');
      if (editing) return; // let text selection happen
      this.stopTween();
      const pan = e.button === 1 || this.spaceHeld || !cardEl;
      gesture = { pan, id: cardEl?.dataset.id, x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
      // Up close, a slide element (or one of its handles) is picked up instead of the card.
      if (!pan && e.button === 0 && this.focusedId && gesture.id === this.focusedId) {
        const handle = e.target.closest('.box-handle');
        let block = e.target.closest('[data-box]');
        if (!handle && !block) block = this.hitMark(e.clientX, e.clientY);
        if (handle && this.box) {
          gesture.box = this.box;
          gesture.handle = handle.dataset.handle;
        } else if (block) {
          gesture.box = block.dataset.box;
          this.selectBox(gesture.box);
        }
      }
      if (pan) vp.classList.add('is-panning');
      if (!pan && document.activeElement !== vp && !isTyping(document.activeElement)) vp.focus({ preventScroll: true });
      if (!pan || e.button === 1) e.preventDefault();
    });

    vp.addEventListener('pointermove', (e) => {
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      const dx = e.clientX - gesture.x;
      const dy = e.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      // Capture only once it's a drag, so plain clicks keep their real target.
      if (!gesture.moved) vp.setPointerCapture(e.pointerId);
      if (gesture.box) {
        if (!gesture.moved) {
          gesture.moved = true;
          if (!this.beginBoxDrag(gesture)) { gesture = null; return; }
        }
        this.boxDragMove(e);
        return;
      }
      if (gesture.pan) {
        gesture.moved = true;
        this.panBy(e.clientX - (gesture.lx ?? gesture.x), e.clientY - (gesture.ly ?? gesture.y));
        gesture.lx = e.clientX;
        gesture.ly = e.clientY;
        return;
      }
      if (!gesture.moved) {
        gesture.moved = true;
        if (this.focusedId) {
          gesture.pan = true;
          vp.classList.add('is-panning');
          gesture.lx = e.clientX;
          gesture.ly = e.clientY;
          return;
        }
        this.beginDrag(gesture.id, { clientX: gesture.x, clientY: gesture.y });
      }
      if (!this.drag) { gesture = null; return; }
      this.dragMove(e.clientX, e.clientY);
    });

    const finish = (e) => {
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      const g = gesture;
      gesture = null;
      vp.classList.remove('is-panning');
      if (this.drag) { this.endDrag(e.type === 'pointercancel'); return; }
      if (this.boxDrag) { this.endBoxDrag(e.type === 'pointercancel'); return; }
      if (g.moved) return;
      if (g.id) {
        if (this.focusedId && g.id !== this.focusedId) this.focus(g.id);
        else this.select(g.id);
        // A click on the focused slide's background lets go of the selected element.
        if (g.id === this.focusedId && !g.box) this.selectBox(null);
      } else if (!g.pan || !this.spaceHeld) {
        if (this.focusedId) this.unfocus();
        else this.select(null);
      }
    };
    vp.addEventListener('pointerup', finish);
    vp.addEventListener('pointercancel', finish);

    vp.addEventListener('dblclick', (e) => {
      const cardEl = e.target.closest('.card');
      if (e.target.closest('[contenteditable]')) return;
      const block = cardEl && cardEl.dataset.id === this.focusedId && e.target.closest('[data-box]');
      if (block) { this.editField(block.dataset.box, { x: e.clientX, y: e.clientY }); return; }
      if (cardEl) this.focus(cardEl.dataset.id);
      else this.fit();
    });

    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.stopTween();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vp.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        const d = clamp(e.deltaY * unit, -60, 60);
        this.zoomAt(Math.exp(-d * 0.008), e.clientX, e.clientY);
      } else {
        const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit;
        const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit;
        this.panBy(-dx, -dy);
      }
    }, { passive: false });
  }

  bindKeys() {
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.drag) { e.preventDefault(); this.endDrag(true); return; }
      if (e.key === 'Escape' && this.boxDrag) { e.preventDefault(); this.endBoxDrag(true); return; }
      if (this.box && this.focusedId && this.boxKey(e)) return;
      if (e.code === 'Space' && !isTyping(e.target) && !e.repeat) {
        this.spaceHeld = true;
        this.viewport.classList.add('space-pan');
        if (e.target === this.viewport || e.target === document.body) e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spaceHeld = false;
        this.viewport.classList.remove('space-pan');
      }
    });
    addEventListener('blur', () => {
      this.spaceHeld = false;
      this.viewport.classList.remove('space-pan');
    });
  }

  // Keys for the selected element up close. Runs before the editor's shortcuts; returns true when handled.
  boxKey(e) {
    if (e.defaultPrevented || isTyping(e.target) || e.metaKey || e.ctrlKey) return false;
    if (e.target !== this.viewport && e.target !== document.body) return false;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && !e.altKey) {
      const step = e.shiftKey ? NUDGE_BIG : NUDGE;
      this.nudgeBox(arrows[e.key][0] * step, arrows[e.key][1] * step);
    } else if (e.key === 'Escape') this.selectBox(null);
    else if (e.key === 'Backspace' || e.key === 'Delete') { /* never deletes the slide while an element is selected */ }
    else if (e.key === '0') this.resetBox();
    else if (e.key === 'Enter') { if (!this.editField(this.box)) return false; }
    else return false;
    e.preventDefault();
    return true;
  }

  bindInlineEditing() {
    this.world.addEventListener('focusin', (e) => {
      const el = e.target.closest?.('[contenteditable][data-field="title"], [contenteditable][data-field="sub"]');
      if (!el) return;
      const slide = this.store.slides.find(s => s.id === el.closest('.card').dataset.id);
      if (slide) el.textContent = slide[el.dataset.field] || '';
    });
    this.world.addEventListener('input', (e) => {
      const el = e.target.closest('[data-field]');
      const cardEl = e.target.closest('.card');
      if (!el || !cardEl) return;
      const id = cardEl.dataset.id;
      const field = el.dataset.field;
      const value = el.innerText.replace(/\n+$/, '').replace(/ /g, ' ');
      this.store.change((deck) => {
        const s = deck.slides.find((x) => x.id === id);
        if (s) s[field] = value;
      }, { key: `inline:${id}:${field}`, detail: { ids: [id], source: 'inline' } });
    });
    this.world.addEventListener('keydown', (e) => {
      const el = e.target.closest?.('[contenteditable]');
      if (!el) return;
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && el.dataset.field !== 'body')) {
        e.preventDefault();
        el.blur();
        this.viewport.focus({ preventScroll: true });
      }
    });
    this.world.addEventListener('focusout', (e) => {
      if (!e.target.closest?.('[contenteditable]')) return;
      e.target.removeAttribute('contenteditable');
      const field = e.target.dataset.field;
      if (field === 'title' || field === 'sub') {
        const slide = this.store.slides.find(s => s.id === e.target.closest('.card').dataset.id);
        if (slide) {
          if (field === 'title') renderHeading(e.target, slide.title);
          else if (slide.kind !== 'divider') renderSubtitle(e.target, slide.sub, themeOf(slide).markShape);
        }
      }
      this.store.breakCoalescing();
      // Normalise what was typed into the canonical rendering.
      requestAnimationFrame(() => {
        if (!this.world.contains(document.activeElement) || !document.activeElement.isContentEditable) this.render();
      });
    });
  }

  bindFileDrop() {
    let over = null;
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    this.viewport.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const cardEl = e.target.closest('.card');
      if (over !== cardEl) {
        over?.classList.remove('file-over');
        cardEl?.classList.add('file-over');
        over = cardEl;
      }
      e.dataTransfer.dropEffect = cardEl ? 'copy' : 'none';
    });
    this.viewport.addEventListener('dragleave', (e) => {
      if (!this.viewport.contains(e.relatedTarget)) { over?.classList.remove('file-over'); over = null; }
    });
    this.viewport.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      over?.classList.remove('file-over');
      over = null;
      const cardEl = e.target.closest('.card');
      const file = e.dataTransfer.files[0];
      if (cardEl && file) {
        this.select(cardEl.dataset.id);
        this.dispatchEvent(new CustomEvent('file', { detail: { id: cardEl.dataset.id, file } }));
      }
    });
  }
}
