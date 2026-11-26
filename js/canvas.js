// The canvas: every slide laid out in deck order, up to N per row, on a
// pannable, zoomable plane. Slides are rendered at their real 1280×720 size in
// world space; the camera scales the whole world.

import { renderSection, renderHeading, dividerNumbers, backgroundOf, SLIDE_W as W, SLIDE_H as H } from './slides.js';
import { settleMarks } from './theme.js';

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
      const key = JSON.stringify(slide) + '|' + nums.get(slide.id) + '|' + i;
      if (card.key !== key && slide.id !== skipId) {
        card.key = key;
        this.paint(card, slide, i, slides.length, nums.get(slide.id));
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
    this.layout();
    this.syncSelection();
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

  paint(card, slide, index, total, number) {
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
    settleMarks(section);

    const num = document.createElement('span');
    num.className = 'card-num';
    num.textContent = String(index + 1);
    const title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = slide.title || 'Untitled';
    card.label.replaceChildren(num, title);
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

  makeEditable(card) {
    const mode = editableValue();
    for (const el of card.surface.querySelectorAll('[data-field]')) {
      if (el.dataset.field === 'body' && el.dataset.plain === 'false') {
        el.title = 'Lists are edited in the inspector';
        continue;
      }
      el.contentEditable = mode;
      el.spellcheck = true;
      el.dataset.placeholder = { title: 'Title', sub: 'Subtitle', body: 'Body', media: 'Describe the visual' }[el.dataset.field] || '';
    }
  }

  clearEditable(card) {
    for (const el of card.surface.querySelectorAll('[contenteditable]')) el.removeAttribute('contenteditable');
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
      if (g.moved) return;
      if (g.id) {
        if (this.focusedId && g.id !== this.focusedId) this.focus(g.id);
        else this.select(g.id);
      } else if (!g.pan || !this.spaceHeld) {
        if (this.focusedId) this.unfocus();
        else this.select(null);
      }
    };
    vp.addEventListener('pointerup', finish);
    vp.addEventListener('pointercancel', finish);

    vp.addEventListener('dblclick', (e) => {
      const cardEl = e.target.closest('.card');
      if (cardEl && !e.target.closest('[contenteditable]')) this.focus(cardEl.dataset.id);
      else if (!cardEl) this.fit();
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

  bindInlineEditing() {
    this.world.addEventListener('focusin', (e) => {
      const el = e.target.closest?.('[contenteditable][data-field="title"]');
      if (!el) return;
      const slide = this.store.slides.find(s => s.id === el.closest('.card').dataset.id);
      if (slide) el.textContent = slide.title || '';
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
      if (e.target.dataset.field === 'title') {
        const slide = this.store.slides.find(s => s.id === e.target.closest('.card').dataset.id);
        if (slide) renderHeading(e.target, slide.title);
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
