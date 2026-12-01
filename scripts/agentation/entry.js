// Source of vendor/agentation/agentation.js (npm run build:agentation).
// Mounts the Agentation feedback toolbar into #agentation-root in editor.html only, and
// saves each comment, with its slide id and element, to annotations.json via server.py.
// Agentation picks the element and takes the comment; the markers are our own, drawn
// inside each slide card (js/annotation-pins.js) so they move with the canvas.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';
import { AnnotationSync, elementAt } from '../../js/annotations.js';
import { AnnotationPins } from '../../js/annotation-pins.js';

const AGENTATION_UI = 'agentation-toolbar, [data-agentation-root], [data-agentation-portal], [data-feedback-toolbar], [data-annotation-popup], [data-annotation-marker]';
const STORAGE_KEY = `feedback-annotations-${location.pathname}`; // Agentation's own copy (v3.1.2)
const isActive = () => Boolean(document.getElementById('agentation-cursor'));
const inToolbar = (e) => e.composedPath().some((n) => n instanceof Element && n.matches(AGENTATION_UI));
const onSlide = (e) => e.composedPath().some((n) => n instanceof Element && n.matches('.card[data-id]'));
const skip = (el) => el.matches(AGENTATION_UI) || Boolean(el.closest(AGENTATION_UI));

let deck = null;
async function loadDeck() {
  try { deck = (await (await fetch('/api/deck')).json()).deck; } catch { /* titles are optional */ }
}

// The element and point under the cursor at the last annotate-mode press: the comment
// anchors there, so its marker lands where she clicked.
let lastPick = null;
function locate(a) {
  const b = a.boundingBox;
  if (lastPick && b) {
    const top = b.y - (a.isFixed ? 0 : scrollY);
    const { x, y } = lastPick.point;
    if (x >= b.x - 1 && x <= b.x + b.width + 1 && y >= top - 1 && y <= top + b.height + 1) return lastPick;
  }
  const element = elementAt(a, { skip });
  return element && b ? { element, point: { x: b.x + b.width / 2, y: b.y + b.height / 2 - (a.isFixed ? 0 : scrollY) } } : null;
}

function hint(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('visible');
  clearTimeout(hint.timer);
  hint.timer = setTimeout(() => el.classList.remove('visible'), 2500);
}

// Agentation keeps its own copy of the comments; annotations.json is the source of truth,
// so its copy starts empty and is reset (with a remount) when a marker edits or deletes one.
localStorage.removeItem(STORAGE_KEY);
let generation = 0;
const remount = () => { localStorage.removeItem(STORAGE_KEY); generation += 1; render(); };

const pins = new AnnotationPins(document.getElementById('viewport'), {
  onSave: (record) => sync.update(record).then(remount).catch(() => {}),
  onDelete: (record) => sync.remove(record).then(remount).catch(() => {}),
});
const sync = new AnnotationSync({
  locate,
  deck: () => deck,
  onChange: (records) => pins.set(records),
  onUnanchored: () => { hint('Click a slide to comment on it'); remount(); },
  onError: (error) => console.warn('[annotations]', error.message),
});
sync.load().catch(() => {});
loadDeck();

// While annotating, slide content takes the pointer (unfocused cards normally pass it
// through to the card), so a comment names the title, image or slot under the cursor.
new MutationObserver(() => document.documentElement.classList.toggle('is-annotating', isActive()))
  .observe(document.head, { childList: true });

// In annotate mode a click picks an element on a slide to comment on: the editor's own
// select, drag and double-click editing stand down until the toolbar is closed again.
// Presses off every slide are swallowed, so no comment is ever made without a slide.
for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
  addEventListener(type, (e) => {
    if (!isActive() || inToolbar(e)) return;
    if (!onSlide(e)) {
      e.preventDefault();
      e.stopPropagation();
      if (type === 'click') hint('Click a slide to comment on it');
      return;
    }
    if (type === 'pointerdown') {
      loadDeck(); // fresh slide numbers and titles for the comment
      lastPick = { element: e.target, point: { x: e.clientX, y: e.clientY } };
    }
    if (type === 'pointerdown' || type === 'dblclick') e.stopPropagation();
  }, true);
}

// Typing a comment must not reach the editor's single-key shortcuts (N, P, arrows, ⌘C).
document.addEventListener('keydown', (e) => { if (inToolbar(e)) e.stopPropagation(); });

// Agentation's markers sit in viewport space and drift off their slides as the canvas
// moves; hide them (they live in its shadow root) and let the slide markers stand in.
const HIDE = '[data-annotation-marker] { display: none !important; }';
new MutationObserver(() => {
  const shadow = document.querySelector('agentation-toolbar')?.shadowRoot;
  if (shadow && !shadow.getElementById('lgtm-hide-markers')) {
    const style = document.createElement('style');
    style.id = 'lgtm-hide-markers';
    style.textContent = HIDE;
    shadow.prepend(style);
  }
}).observe(document.body, { childList: true, subtree: true });

const root = createRoot(document.getElementById('agentation-root'));
function render() {
  root.render(createElement(Agentation, {
    key: generation,
    appName: 'LGTM slide editor',
    identifyingAttributes: ['data-box', 'data-slot', 'data-id'],
    onAnnotationAdd: (a) => sync.save([a]).catch(() => {}),
    onAnnotationUpdate: (a) => sync.save([a]).catch(() => {}),
    onAnnotationDelete: (a) => sync.remove(a).catch(() => {}),
    onAnnotationsClear: () => sync.clear().catch(() => {}),
    onSubmit: (output, annotations) => sync.save(annotations),
  }));
}
render();
