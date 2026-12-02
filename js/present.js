// Presentation: fetch the saved deck, render each slide with the shared renderer, and hand the sections to Reveal.
// Two modes share this page:
//   audience (default): the slide alone, no chrome, synced with the speaker view over BroadcastChannel.
//     S opens the speaker view, F goes fullscreen, a click advances.
//   ?view=preview: a still frame for the speaker view (js/speaker.js), which drives it through window.deck.
//     &still turns off media autoplay (the speaker's "next" frame).

import {
  renderSection,
  dividerNumbers,
  headingFontOf,
  subFontOf,
  bodyFontOf,
  headingStyleOf,
  subStyleOf,
  bodyStyleOf,
  deckTypeVars,
} from './slides.js';
import { runtime, setActiveTheme, settleMarks } from './theme.js';
import { linkReveal, handleEscape } from './present-sync.js';
import './magic-rotate.js'; // globalThis.MagicMoveRotation: rotation in Magic Move (also loaded by index.html)

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isPreview = params.get('view') === 'preview';
// Resolves with the Reveal instance once it is on its first slide; the speaker view awaits it.
let deckReady;
window.deckReady = new Promise((resolve) => { deckReady = resolve; });

async function start() {
  let data;
  try {
    const res = await fetch('/api/deck', { cache: 'no-store' });
    if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    data = await res.json();
  } catch (err) {
    showMessage('Couldn’t load the deck', `${err.message || 'The deck server is not responding.'} Start it from the project folder with python3 server.py, then reload this page.`);
    return;
  }

  const { deck } = data;
  document.title = deck.title || 'Presenting';
  const hFont = headingFontOf(deck);
  const sFont = subFontOf(deck);
  const bFont = bodyFontOf(deck);
  const root = document.querySelector('.reveal');
  if (hFont !== 'allo') root.dataset.headingFont = hFont;
  if (sFont !== 'allo') root.dataset.deckSubFont = sFont;
  if (bFont !== 'allo') root.dataset.deckBodyFont = bFont;
  for (const [prop, value] of deckTypeVars(deck)) root.style.setProperty(prop, value);
  // The deck's colour scheme: variables on <html> (the page ground too), then every slide renders with it.
  setActiveTheme(runtime.applyDeckTheme(document.documentElement, deck.theme));
  const nums = dividerNumbers(deck.slides);
  const holder = $('slides');
  holder.replaceChildren(...deck.slides.map((s) => renderSection(s, { mode: 'present', number: nums.get(s.id) })));

  const reveal = new Reveal({
    width: 1280,
    height: 720,
    margin: 0,
    center: true,
    embedded: false,
    controls: false,
    progress: false,
    slideNumber: false,
    help: false,
    hash: !isPreview,
    keyboard: !isPreview,
    // Previews jump straight to a step; the audience sees the real transitions.
    transition: isPreview ? 'none' : 'fade',
    transitionSpeed: 'fast',
    // Never Reveal's mobile scroll view: it starts below 435px wide, which the speaker view's small preview frames
    // are, and it ignores fragment steps, so the Next preview would sit on step one of every stepping slide.
    scrollActivationWidth: null,
    autoAnimate: !isPreview,
    autoPlayMedia: params.has('still') ? false : null,
    autoAnimateEasing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    autoAnimateDuration: 0.75,
    autoAnimateUnmatched: true,
    autoAnimateMatcher(fromSlide, toSlide) {
      const pairs = this.getAutoAnimatePairs(fromSlide, toSlide).filter(
        ({ from, to }) => !from.closest('.is-hidden, .is-cleared') && !to.closest('.is-hidden, .is-cleared')
      );
      return globalThis.MagicMoveRotation.adjust(pairs, this);
    },
  });
  globalThis.MagicMoveRotation.install(reveal);
  await reveal.initialize();
  const settleAll = () => { for (const section of holder.children) settleMarks(section); };
  settleAll();
  const FACES = { lyon: '"Lyon Text"', family: '"Test Family"' };
  if (document.fonts) {
    const loads = [];
    if (FACES[hFont]) {
      const w = headingStyleOf(deck).weight ?? 400;
      loads.push(document.fonts.load(`${w} 60px ${FACES[hFont]}`), document.fonts.load(`italic ${w} 60px ${FACES[hFont]}`));
    }
    if (FACES[sFont]) loads.push(document.fonts.load(`${subStyleOf(deck).weight ?? 400} 24px ${FACES[sFont]}`));
    if (FACES[bFont]) loads.push(document.fonts.load(`${bodyStyleOf(deck).weight ?? 400} 24px ${FACES[bFont]}`));
    if (loads.length) Promise.all(loads).then(settleAll, () => {});
  }

  // Open on the slide chosen in the editor, unless the URL already says where we are.
  const wanted = params.get('slide');
  const hasHash = /^#\/\d/.test(location.hash);
  if (wanted && (isPreview || !hasHash)) {
    const i = deck.slides.findIndex((s) => s.id === wanted);
    if (i >= 0) reveal.slide(i);
  }
  window.deck = reveal;
  if (!isPreview) setupAudience(reveal, deck);
  deckReady(reveal);
}

function setupAudience(reveal, deck) {
  const editorUrl = () => {
    const id = deck.slides[reveal.getIndices().h]?.id;
    return id ? `editor.html#slide=${encodeURIComponent(id)}` : 'editor.html';
  };
  // Leaving: a popup the editor opened closes itself; a window opened any other way goes back to the editor.
  const leave = () => {
    window.close();
    setTimeout(() => { location.href = editorUrl(); }, 150);
  };
  const link = linkReveal(reveal, { onEnd: leave });
  // Escape is ours, caught before Reveal (whose Escape opens the overview, and which ignores keys while paused).
  // It peels back fullscreen, the overview or the pause screen first; then it ends the talk in every window.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    handleEscape(reveal, document, () => { link?.end(); leave(); });
  }, true);
  // S opens (or brings back) the speaker view on the current slide.
  reveal.addKeyBinding({ keyCode: 83, key: 'S', description: 'Speaker view' }, () => {
    const id = deck.slides[reveal.getIndices().h]?.id;
    window.open(`speaker.html${id ? `?slide=${encodeURIComponent(id)}` : ''}`, 'lgtm-speaker');
  });
  // A click advances, like a clicker; Shift-click goes back.
  addEventListener('click', (e) => {
    if (e.button !== 0 || e.target.closest('a, button, input, textarea, select')) return;
    if (e.shiftKey) reveal.prev();
    else reveal.next();
  });
}

function showMessage(title, text) {
  const el = $('message');
  const h = document.createElement('h1');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = text;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'Reload';
  b.onclick = () => location.reload();
  el.replaceChildren(h, p, b);
  el.hidden = false;
  document.querySelector('.reveal').hidden = true;
}

start();
