// Source of vendor/agentation/agentation.js (npm run build:agentation).
// Mounts the Agentation feedback toolbar into #agentation-root in editor.html only, and
// saves each comment, with its slide id and element, to annotations.json via server.py.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';
import { AnnotationSync, elementAt } from '../../js/annotations.js';

const AGENTATION_UI = 'agentation-toolbar, [data-agentation-root], [data-agentation-portal], [data-feedback-toolbar], [data-annotation-popup], [data-annotation-marker]';
const isActive = () => Boolean(document.getElementById('agentation-cursor'));
const inToolbar = (e) => e.composedPath().some((n) => n instanceof Element && n.matches(AGENTATION_UI));

let deck = null;
async function loadDeck() {
  try { deck = (await (await fetch('/api/deck')).json()).deck; } catch { /* titles are optional */ }
}

const sync = new AnnotationSync({
  locate: (a) => elementAt(a, { skip: (el) => el.matches(AGENTATION_UI) || Boolean(el.closest(AGENTATION_UI)) }),
  deck: () => deck,
  onError: (error) => console.warn('[annotations]', error.message),
});
sync.load().catch(() => {});
loadDeck();

// In annotate mode a click picks an element to comment on: the editor's own select, drag
// and double-click editing stand down until the toolbar is closed again.
for (const type of ['pointerdown', 'dblclick']) {
  addEventListener(type, (e) => {
    if (!isActive() || inToolbar(e)) return;
    if (type === 'pointerdown') loadDeck(); // fresh slide numbers and titles for the comment
    e.stopPropagation();
  }, true);
}

// Typing a comment must not reach the editor's single-key shortcuts (N, P, arrows, ⌘C).
document.addEventListener('keydown', (e) => { if (inToolbar(e)) e.stopPropagation(); });

const root = document.getElementById('agentation-root');
createRoot(root).render(createElement(Agentation, {
  appName: 'LGTM slide editor',
  identifyingAttributes: ['data-box', 'data-slot', 'data-id'],
  onAnnotationAdd: (a) => sync.save([a]).catch(() => {}),
  onAnnotationUpdate: (a) => sync.save([a]).catch(() => {}),
  onAnnotationDelete: (a) => sync.remove(a).catch(() => {}),
  onAnnotationsClear: () => sync.clear().catch(() => {}),
  onSubmit: (output, annotations) => sync.save(annotations),
}));
