// Speaker view: the current slide (with its fragment or carousel step), what comes next, the notes, a timer.
// Both previews are present.html?view=preview frames. The "now" frame is a full Reveal deck linked to the
// audience window over BroadcastChannel (js/present-sync.js); keys and clicks here move it, and its moves
// reach the audience. The "next" frame copies its position and steps once ahead.

import { linkReveal, positionOf, samePosition, stepsOf, clock } from './present-sync.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const wanted = params.get('slide');
const q = wanted ? `&slide=${encodeURIComponent(wanted)}` : '';

const nowFrame = $('now');
const nextFrame = $('next');
nowFrame.src = `present.html?view=preview${q}`;
nextFrame.src = `present.html?view=preview&still${q}`;

const deckOf = (frame) => new Promise((resolve) => {
  const ready = () => frame.contentWindow.deckReady.then(resolve);
  if (frame.contentWindow?.deckReady && frame.contentDocument?.readyState === 'complete') ready();
  else frame.addEventListener('load', ready, { once: true });
});

let now;
let next;

function slideId(reveal) {
  return reveal.getCurrentSlide()?.dataset.slideId || '';
}

function render() {
  const pos = positionOf(now.getState());
  const total = now.getTotalSlides();
  const steps = stepsOf(now.getCurrentSlide());

  const where = [`Slide <b>${pos.h + 1}</b> of ${total}`];
  if (steps.count) where.push(`Step <b>${steps.at + 1}</b> of ${steps.count + 1}`);
  $('where').innerHTML = where.map((w) => `<span>${w}</span>`).join('&emsp;');

  const text = now.getCurrentSlide()?.querySelector('aside.notes')?.textContent.trim() || '';
  $('notes').textContent = text || 'No notes for this slide.';
  $('notes').classList.toggle('empty', !text);

  // Next: the same position, one step on. If that is still this slide, it is a fragment or carousel step.
  next.setState(now.getState());
  next.next();
  const ahead = positionOf(next.getState());
  const atEnd = samePosition(ahead, pos);
  $('end').hidden = !atEnd;
  const isStep = !atEnd && ahead.h === pos.h && ahead.v === pos.v;
  $('next-label').textContent = atEnd ? 'Next' : isStep ? 'Next step on this slide' : 'Next slide';
  $('next-label').classList.toggle('is-step', isStep);

  const id = slideId(now);
  $('editor').href = id ? `editor.html#slide=${encodeURIComponent(id)}` : 'editor.html';
}

// --- driving ------------------------------------------------------------------------------------------------------

const FORWARD = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N']);
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P']);

// Escape ends the talk: the audience window closes and this tab goes back to the editor on the current slide.
let link;
const leave = () => { location.href = $('editor').href; };
$('editor').addEventListener('click', () => link?.end());

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (document.fullscreenElement) document.exitFullscreen();
    else { link?.end(); leave(); }
    return;
  }
  if (!now || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.('button, a') && (e.key === ' ' || e.key === 'Enter')) return;
  if (e.key === ' ' && e.shiftKey) { e.preventDefault(); now.prev(); return; }
  if (FORWARD.has(e.key)) { e.preventDefault(); now.next(); }
  else if (BACK.has(e.key)) { e.preventDefault(); now.prev(); }
  else if (e.key === 'Home') { e.preventDefault(); now.slide(0); }
  else if (e.key === 'End') { e.preventDefault(); now.slide(now.getTotalSlides() - 1); }
});

for (const id of ['now-frame', 'next-frame']) {
  $(id).addEventListener('click', (e) => { if (now) (e.shiftKey ? now.prev() : now.next()); });
}

$('open-audience').addEventListener('click', () => {
  const id = now && slideId(now);
  const win = window.open(`present.html${id ? `?slide=${encodeURIComponent(id)}` : ''}`, 'lgtm-audience', 'popup,width=1280,height=720');
  win?.focus();
});

// --- timer --------------------------------------------------------------------------------------------------------

let started = Date.now();
let pausedAt = null;
const timer = $('timer');
const tick = () => { timer.textContent = clock((pausedAt ?? Date.now()) - started); };
setInterval(tick, 250);
timer.addEventListener('click', () => {
  if (pausedAt === null) pausedAt = Date.now();
  else { started += Date.now() - pausedAt; pausedAt = null; }
  timer.setAttribute('aria-pressed', String(pausedAt !== null));
  tick();
});
timer.addEventListener('dblclick', () => { started = Date.now(); pausedAt = null; timer.setAttribute('aria-pressed', 'false'); tick(); });

// --- start --------------------------------------------------------------------------------------------------------

[now, next] = await Promise.all([deckOf(nowFrame), deckOf(nextFrame)]);
document.title = `Speaker view: ${nowFrame.contentDocument.title}`;
for (const ev of ['slidechanged', 'fragmentshown', 'fragmenthidden']) now.on(ev, render);
link = linkReveal(now, { onEnd: leave });
render();
