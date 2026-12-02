// The canvas: every slide laid out in deck order, up to N per row, on a
// pannable, zoomable plane. Slides are rendered at their real 1280×720 size in
// world space; the camera scales the whole world.

import { renderSection, renderHeading, renderSubtitle, dividerNumbers, backgroundOf, animateRunAt, SLIDE_W as W, SLIDE_H as H } from './slides.js';
import { settleMarks, themeOf } from './theme.js';
import { icon } from './icons.js';
import { TEXT_BOXES } from './tweaks.js';
import { treeOf, findNode, walk } from './tree.js';
import { Selection } from './selection.js';
import { nodeEl, nodeAt, nodeRect, measureNode, ancestorIds, pickableNodes, siblingRects, previewNodeStyle, isGroupNode } from './tree-dom.js';
import { patchNodes, nodeKey, styleOfNode } from './edit.js';
import { runKey } from './commands.js';
import './commands/arrange.js';
import { snapTargets, snapMove, resizeRect, sizePatch, anchorOf, positionFix, movedOffset, unionRect, intersects, rectFromPoints, isCorner, SNAP_SCREEN_PX, rotateBy, toLocal, rotatedPoint, centreOf } from './transform.js';
import { ElementOverlay, rotateCursor, CORNER_TURN } from './element-overlay.js';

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

// Mark the six legacy slide.boxes elements (title, sub, body, media, media2, mark) by key. Annotation pins and the
// editor's Enter fallback still find them this way; selecting and moving use data-node (js/tree-dom.js).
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
    // Up close: the selected elements of the focused slide (tree node ids, or 'mark' for the star).
    this.selection = new Selection();
    this.elDrag = null;
    this.overlay = new ElementOverlay();
    this.elResize = new ResizeObserver(() => { if (!this.elDrag) this.syncOverlay(); });
    this.selection.addEventListener('change', (e) => {
      this.syncOverlay();
      this.dispatchEvent(new CustomEvent('selection', { detail: e.detail }));
    });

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
      const key = JSON.stringify(slide) + '|' + nums.get(slide.id) + '|' + i + '|' + runKey + (slide.id === this.focusedId ? '|focus' : '');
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
    this.afterPaint();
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
    // Up close a slide draws its element tree (stored, or derived from its fields) with data-node on every element,
    // so anything on it can be selected before it ever converts.
    const focused = slide.id === this.focusedId;
    const tree = focused ? treeOf(slide) : null;
    if (focused && this.elDrag) this.endElDrag(true, { repainting: true });
    const section = renderSection(slide, tree ? { mode: 'canvas', number, tree } : { mode: 'canvas', number });
    card.tree = tree;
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
    if (id !== this.focusedId) this.selection.set(id, []);
    this.focusedId = id;
    this.autoFit = false;
    this.select(id);
    this.viewport.classList.add('is-focus');
    // Repaint: the focused slide draws its addressed tree, the one we left its fields.
    this.render();
    this.makeEditable(card);
    this.fitCard(id, true);
    this.dispatchEvent(new CustomEvent('focus', { detail: { id } }));
  }

  unfocus(animate = true) {
    if (!this.focusedId) return;
    const card = this.cards.get(this.focusedId);
    if (card) this.clearEditable(card);
    if (this.elDrag) this.endElDrag(true);
    this.selection.set(null, []);
    const id = this.focusedId;
    this.focusedId = null;
    this.viewport.classList.remove('is-focus');
    this.render();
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

  // Start editing one text field of the focused slide (by its legacy box key), with the caret at a screen point or
  // at the end.
  editField(key = 'title', point = null) {
    const card = this.cards.get(this.focusedId);
    const block = card?.section?.querySelector(`[data-box="${key}"]`);
    const el = block?.matches('[data-field]') ? block : block?.querySelector('[data-field]');
    if (!el || (el.dataset.field === 'body' && el.dataset.plain === 'false')) return false;
    if (!this.editingNode) this.editingNode = el.closest('[data-node]')?.getAttribute('data-node') || null;
    return this.editElement(el, point);
  }

  editElement(el, point = null) {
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
    // The selection frame steps aside while typing; the node is selected again when editing ends.
    this.selection.set(this.focusedId, []);
    return true;
  }

  // --- elements: select, move and resize anything on the focused slide ------------------------------------------

  get focusedCard() { return this.focusedId ? this.cards.get(this.focusedId) || null : null; }
  get focusedSection() { return this.focusedCard?.section || null; }
  get focusedTree() { return this.focusedCard?.tree || null; }

  // Frames made with Group: picked whole, like Figma groups.
  groupIds() {
    const ids = new Set();
    walk(this.focusedTree, (node) => { if (isGroupNode(node)) ids.add(node.id); });
    return ids;
  }

  // The node under a screen point. Inside an entered group (the selection's nearest group), clicks pick its children.
  hitNode(clientX, clientY, { deep = false } = {}) {
    const section = this.focusedSection;
    if (!section) return null;
    const groups = this.groupIds();
    const primary = this.selection.primary;
    let within = null;
    if (primary && primary !== 'mark' && groups.size) within = ancestorIds(section, primary).find((a) => groups.has(a)) || null;
    return nodeAt(section, clientX, clientY, { deep, groups, within });
  }

  nodeKind(id) {
    if (id === 'mark') return 'mark';
    return nodeEl(this.focusedSection, id)?.getAttribute('data-node-type') === 'text' ? 'text' : 'box';
  }

  commandCtx() {
    return {
      store: this.store, canvas: this, selection: this.selection,
      slide: this.focusedId ? this.store.find(this.focusedId) : null,
      tree: this.focusedTree, section: this.focusedSection,
    };
  }

  // After a repaint: forget ids that are gone, and put the overlay back on the (new) elements.
  afterPaint() {
    const section = this.focusedSection;
    if (section) this.selection.retain((id) => Boolean(nodeEl(section, id)));
    else if (this.selection.ids.length) this.selection.set(this.focusedId, []);
    this.syncOverlay();
  }

  // Keep the overlay on the focused card, round the selected elements, or hide it.
  syncOverlay() {
    const card = this.focusedCard;
    this.elResize.disconnect();
    if (!card?.section) { this.overlay.detach(); return; }
    this.overlay.attach(card.el);
    this.overlay.setHover(null);
    const section = card.section;
    const ids = this.selection.ids;
    const rects = ids.map((id) => nodeRect(section, id)).filter(Boolean);
    for (const id of ids) { const el = nodeEl(section, id); if (el) this.elResize.observe(el); }
    if (!rects.length) { this.overlay.setSelection([], null); return; }
    const frame = rects.length === 1 ? rects[0] : unionRect(rects);
    this.overlay.setSelection(rects, frame, ids.length > 1 ? 'multi' : this.nodeKind(ids[0]));
  }

  // A light outline on whatever a click would select.
  hoverAt(clientX, clientY) {
    const section = this.focusedSection;
    if (!section || this.elDrag) return;
    const id = this.hitNode(clientX, clientY);
    this.overlay.setHover(id && !this.selection.has(id) ? nodeRect(section, id) : null);
  }

  // A text node's editable field (bound title, subtitle, body or a media caption), if it has one.
  fieldOf(id) {
    const el = nodeEl(this.focusedSection, id);
    if (!el || !['text', 'media'].includes(el.getAttribute('data-node-type'))) return null;
    const field = el.matches('[data-field]') ? el : el.querySelector('[data-field]');
    if (!field || (field.dataset.field === 'body' && field.dataset.plain === 'false')) return null;
    return field;
  }

  // Start editing a node's text; the node is selected again when editing ends.
  editNode(id, point = null) {
    const field = this.fieldOf(id);
    if (!field) return false;
    this.editingNode = id;
    return this.editElement(field, point);
  }

  // Slide px from a screen point on the focused slide.
  toSlide(clientX, clientY) {
    const r = this.focusedSection.getBoundingClientRect();
    const k = r.width / W || 1;
    return { x: (clientX - r.left) / k, y: (clientY - r.top) / k, k };
  }

  // Move (the whole selection) or resize (one element by a handle). Drags preview on the DOM; the deck changes once.
  beginElDrag(g) {
    const section = this.focusedSection;
    const tree = this.focusedTree;
    if (!section || !tree) return false;
    let ids = g.kind === 'move' ? [...this.selection.ids] : [this.selection.primary];
    // Moving a frame moves its children: don't move a child twice.
    ids = ids.filter((id) => id === 'mark' || !ancestorIds(section, id).some((a) => ids.includes(a)));
    const items = [];
    for (const id of ids) {
      const m = measureNode(section, id);
      if (!m) continue;
      const node = id === 'mark' ? { id, type: 'mark', style: tree.mark?.style } : findNode(tree, id)?.node;
      if (!node) continue;
      const start = styleOfNode(tree, id);
      items.push({ id, el: m.el, node, m, start, style: { ...start } });
    }
    if (!items.length) return false;
    const { k } = this.toSlide(g.x, g.y);
    this.elDrag = {
      kind: g.kind, handle: g.handle || null, items, k,
      union: unionRect(items.map((i) => i.m.rect)),
      targets: snapTargets(siblingRects(section, items[0].id, items.map((i) => i.id))),
      origin: { x: g.x, y: g.y },
    };
    this.overlay.setHover(null);
    this.overlay.setActive(true);
    if (g.kind === 'rotate') {
      Object.assign(this.elDrag, { from: this.toSlide(g.x, g.y), turn: CORNER_TURN[g.corner] || 0 });
      this.viewport.style.setProperty('--rotate-cursor', rotateCursor(this.elDrag.turn + items[0].m.rotate));
    }
    this.viewport.classList.add(`is-${g.kind === 'move' ? 'moving' : g.kind === 'rotate' ? 'rotating' : 'resizing'}`);
    return true;
  }

  elDragMove(e) {
    const d = this.elDrag;
    if (!d) return;
    let dx = (e.clientX - d.origin.x) / d.k;
    let dy = (e.clientY - d.origin.y) / d.k;
    const distance = SNAP_SCREEN_PX / d.k;
    if (d.kind === 'move') {
      // Shift keeps to one axis; Option turns snapping off.
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const m = snapMove(d.union, dx, dy, { targets: d.targets, distance, off: e.altKey });
      if (e.shiftKey) { if (!dx) m.dx = 0; if (!dy) m.dy = 0; }
      for (const it of d.items) {
        it.style = { ...it.start, ...movedOffset(it.start, m.dx, m.dy, it.m.parentScale) };
        previewNodeStyle(it.el, it.node, it.style);
      }
      const shift = (r) => ({ ...r, x: r.x + m.dx, y: r.y + m.dy, rotate: undefined });
      const rects = d.items.map((it) => ({ ...shift(it.m.rect), rotate: it.m.rotate }));
      this.overlay.setSelection(rects, rects.length === 1 ? rects[0] : shift(d.union), d.items.length > 1 ? 'multi' : this.nodeKind(d.items[0].id));
      this.overlay.setGuides(m.guides);
      return;
    }
    // Rotate one element about its centre: Shift snaps to 15°, else right angles catch within 3°.
    if (d.kind === 'rotate') {
      const it = d.items[0];
      const angle = rotateBy(it.m.rotate, centreOf(it.m.rect), d.from, this.toSlide(e.clientX, e.clientY), { shift: e.shiftKey });
      it.style = { ...it.start, rotate: angle };
      previewNodeStyle(it.el, it.node, it.style);
      const shown = { ...it.m.rect, rotate: angle };
      this.overlay.setSelection([shown], shown, this.nodeKind(it.id));
      this.viewport.style.setProperty('--rotate-cursor', rotateCursor(d.turn + angle));
      this.overlay.setReadout(`${angle}°`, shown);
      return;
    }
    // Resize one element. Text corners and the star scale; everything else sizes, corners keeping the aspect ratio
    // unless Shift. Option resizes from the centre; ⌘ turns snapping off.
    const it = d.items[0];
    const kind = this.nodeKind(it.id);
    const scales = kind === 'mark' || (kind === 'text' && isCorner(d.handle));
    const aspect = isCorner(d.handle) && (scales || !e.shiftKey);
    const start = it.m.rect;
    // A turned element resizes in its own axes (and doesn't snap to the slide's).
    const turn = it.m.rotate || 0;
    ({ dx, dy } = toLocal(dx, dy, turn));
    const r = resizeRect(start, d.handle, dx, dy, { aspect, fromCenter: e.altKey, targets: d.targets, distance, off: e.metaKey || Boolean(turn) });
    let style = { ...it.start, ...sizePatch(scales ? 'scale' : 'size', d.handle, start, r.rect, { scale: it.m.scale, parentScale: it.m.parentScale }) };
    previewNodeStyle(it.el, it.node, style);
    // Flow can move a resized element (centred text, a flex row): measure, then put the anchor (the point the
    // handle keeps still, on the start rect) back.
    const section = this.focusedSection;
    let got = nodeRect(section, it.id);
    const anchor = anchorOf(start, d.handle, e.altKey);
    if (got) {
      style = { ...style, ...positionFix(style, rotatedPoint(start, anchor, turn), rotatedPoint(got, anchor, turn), it.m.parentScale) };
      previewNodeStyle(it.el, it.node, style);
      got = nodeRect(section, it.id) || got;
    }
    it.style = style;
    const shown = got ? { ...got } : { ...r.rect, rotate: turn };
    this.overlay.setSelection([shown], shown, kind);
    this.overlay.setGuides(r.guides);
    this.overlay.setReadout(`${Math.round(shown.w)} × ${Math.round(shown.h)}`, shown);
  }

  endElDrag(cancel = false, { repainting = false } = {}) {
    const d = this.elDrag;
    if (!d) return;
    this.elDrag = null;
    this.viewport.classList.remove('is-moving', 'is-resizing', 'is-rotating');
    this.overlay.setActive(false);
    this.overlay.setGuides([]);
    this.overlay.setReadout(null);
    if (repainting) return;
    if (cancel) {
      for (const it of d.items) previewNodeStyle(it.el, it.node, it.start);
      this.syncOverlay();
      return;
    }
    const keys = ['x', 'y', 'w', 'h', 'scale', 'rotate'];
    const moved = d.items.filter((it) => keys.some((key) => it.style[key] !== it.start[key]));
    if (!moved.length) { this.syncOverlay(); return; }
    // One undo step per gesture (materializing the slide is part of it). The repaint settles marks round the text.
    // Only the keys the gesture changed, so untouched values (a legacy 3-decimal scale) are never re-rounded.
    const byId = new Map(moved.map((it) => [it.id, Object.fromEntries(keys.filter((key) => it.style[key] !== it.start[key]).map((key) => [key, it.style[key] ?? null]))]));
    this.store.breakCoalescing();
    patchNodes(this.store, this.focusedId, [...byId.keys()], (id) => byId.get(id), { key: nodeKey(this.focusedId, [...byId.keys()], d.kind) });
    this.store.breakCoalescing();
    this.syncOverlay();
  }

  // Marquee: drag on empty slide area. Shift adds to the selection.
  beginMarquee(g) {
    const section = this.focusedSection;
    if (!section) return false;
    this.marquee = {
      start: this.toSlide(g.x, g.y),
      base: g.additive ? [...this.selection.ids] : [],
      pickable: pickableNodes(section, { groups: this.groupIds() }),
    };
    this.overlay.setHover(null);
    this.viewport.classList.add('is-marquee');
    return true;
  }

  marqueeMove(e) {
    const m = this.marquee;
    const p = this.toSlide(e.clientX, e.clientY);
    const rect = rectFromPoints(m.start, p);
    const hits = m.pickable.filter((n) => intersects(n.rect, rect)).map((n) => n.id);
    this.selection.set(this.focusedId, [...m.base, ...hits.filter((id) => !m.base.includes(id))]);
    this.overlay.setMarquee(rect);
  }

  endMarquee() {
    this.marquee = null;
    this.viewport.classList.remove('is-marquee');
    this.overlay.setMarquee(null);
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
      // Up close, a press picks up an element (or a handle), or starts a marquee on empty slide area.
      if (!pan && e.button === 0 && this.focusedId && gesture.id === this.focusedId) this.pressElement(e, gesture);
      if (pan) vp.classList.add('is-panning');
      if (!pan && document.activeElement !== vp && !isTyping(document.activeElement)) vp.focus({ preventScroll: true });
      if (!pan || e.button === 1) e.preventDefault();
    });

    vp.addEventListener('pointermove', (e) => {
      if (!gesture) {
        if (this.focusedId && e.pointerType !== 'touch') {
          cancelAnimationFrame(this.hoverFrame);
          const { clientX, clientY } = e;
          this.hoverFrame = requestAnimationFrame(() => this.hoverAt(clientX, clientY));
        }
        return;
      }
      if (e.pointerId !== gesture.pointerId) return;
      const dx = e.clientX - gesture.x;
      const dy = e.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      // Capture only once it's a drag, so plain clicks keep their real target.
      if (!gesture.moved) vp.setPointerCapture(e.pointerId);
      if (gesture.kind === 'move' || gesture.kind === 'resize' || gesture.kind === 'rotate') {
        if (!gesture.moved) {
          gesture.moved = true;
          if (!this.beginElDrag(gesture)) { gesture = null; return; }
        }
        this.elDragMove(e);
        return;
      }
      if (gesture.kind === 'marquee') {
        if (!gesture.moved) {
          gesture.moved = true;
          if (!this.beginMarquee(gesture)) { gesture = null; return; }
        }
        this.marqueeMove(e);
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
      if (this.elDrag) { this.endElDrag(e.type === 'pointercancel'); return; }
      if (this.marquee) { this.endMarquee(); return; }
      if (g.moved) return;
      if (g.id) {
        if (this.focusedId && g.id !== this.focusedId) this.focus(g.id);
        else this.select(g.id);
        // A click (not a drag) on one of several selected elements selects just it; on empty area, nothing.
        if (g.id === this.focusedId) {
          if (g.pick) this.selection.set(this.focusedId, [g.pick]);
          else if (g.kind === 'marquee' && !g.additive) this.selection.clear();
        }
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
      if (cardEl && cardEl.dataset.id === this.focusedId) { this.doubleClickElement(e); return; }
      if (cardEl) this.focus(cardEl.dataset.id);
      else this.fit();
    });

    vp.addEventListener('pointerleave', () => { cancelAnimationFrame(this.hoverFrame); this.overlay.setHover(null); });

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
      if (e.key === 'Escape' && this.elDrag) { e.preventDefault(); this.endElDrag(true); return; }
      if (this.focusedId && this.elementKey(e)) return;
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

  // Keys for the selected elements up close (js/commands.js). Runs before the editor's shortcuts; true when handled.
  elementKey(e) {
    if (e.defaultPrevented || isTyping(e.target)) return false;
    if (e.target !== this.viewport && e.target !== document.body) return false;
    return runKey(e, this.commandCtx());
  }

  // Press on the focused slide: a handle resizes, an element is selected (Shift adds or removes) and can be dragged,
  // and empty area starts a marquee.
  pressElement(e, g) {
    // Just outside a corner: turn it.
    const zone = e.target.closest('.el-rotate');
    if (zone && this.selection.ids.length === 1) {
      g.kind = 'rotate';
      g.corner = zone.dataset.corner;
      return;
    }
    const handle = e.target.closest('.el-handle');
    if (handle && this.selection.ids.length === 1) {
      g.kind = 'resize';
      g.handle = handle.dataset.handle;
      return;
    }
    const id = this.hitNode(e.clientX, e.clientY);
    if (!id) {
      // Several selected: their shared frame can be dragged too.
      const frame = this.selection.ids.length > 1 && unionRect(this.selection.ids.map((i) => nodeRect(this.focusedSection, i)));
      const p = this.toSlide(e.clientX, e.clientY);
      if (frame && p.x >= frame.x && p.x <= frame.x + frame.w && p.y >= frame.y && p.y <= frame.y + frame.h && !e.shiftKey) { g.kind = 'move'; return; }
      g.kind = 'marquee';
      g.additive = e.shiftKey;
      return;
    }
    g.kind = 'move';
    if (e.shiftKey) {
      this.selection.toggle(id);
      if (!this.selection.has(id)) g.kind = null;
    } else if (!this.selection.has(id)) this.selection.set(this.focusedId, [id]);
    else if (this.selection.ids.length > 1) g.pick = id;
  }

  // Double-click: into a selected group (the child under the pointer), or edit text.
  doubleClickElement(e) {
    const section = this.focusedSection;
    if (!section) return;
    const primary = this.selection.primary;
    const groups = this.groupIds();
    if (primary && groups.has(primary)) {
      const id = nodeAt(section, e.clientX, e.clientY, { groups, within: primary });
      if (id && id !== primary) { this.selection.set(this.focusedId, [id]); return; }
    }
    const id = this.hitNode(e.clientX, e.clientY);
    if (id) this.editNode(id, { x: e.clientX, y: e.clientY });
  }

  bindInlineEditing() {
    // Links inside a slide never navigate the editor away.
    this.world.addEventListener('click', (e) => {
      if (e.target.closest?.('a[href]') && !e.target.closest('[contenteditable]')) e.preventDefault();
    });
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
      const editing = this.editingNode;
      this.editingNode = null;
      if (editing && this.focusedId) requestAnimationFrame(() => {
        if (this.focusedSection && nodeEl(this.focusedSection, editing)) this.selection.set(this.focusedId, [editing]);
      });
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
