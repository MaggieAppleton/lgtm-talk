// Presentation: fetch the saved deck, render each slide with the shared
// renderer, and hand the sections to Reveal. S opens the speaker view.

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

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isReceiver = params.has('receiver'); // speaker view's preview frames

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
    hash: true,
    slideNumber: 'c/t',
    width: 1280,
    height: 720,
    margin: 0.06,
    transition: 'fade',
    transitionSpeed: 'fast',
    autoAnimateEasing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    autoAnimateDuration: 0.75,
    autoAnimateUnmatched: true,
    autoAnimateMatcher(fromSlide, toSlide) {
      return this.getAutoAnimatePairs(fromSlide, toSlide).filter(
        ({ from, to }) => !from.closest('.is-hidden, .is-cleared') && !to.closest('.is-hidden, .is-cleared')
      );
    },
    plugins: [RevealNotes],
  });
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
  if (wanted && !hasHash && !isReceiver) {
    const i = deck.slides.findIndex((s) => s.id === wanted);
    if (i >= 0) reveal.slide(i);
  }
  if (!isReceiver) setupControls(reveal, deck);
}

function setupControls(reveal, deck) {
  const controls = $('controls');
  const notesBtn = $('notes-btn');
  const back = $('back-to-editor');
  controls.hidden = false;

  notesBtn.addEventListener('click', () => {
    const on = !reveal.getConfig().showNotes;
    reveal.configure({ showNotes: on });
    setTimeout(() => reveal.layout(), 50);
    notesBtn.setAttribute('aria-pressed', String(on));
    notesBtn.textContent = on ? 'Hide notes' : 'Show notes';
  });

  const syncBack = () => {
    const id = deck.slides[reveal.getIndices().h]?.id;
    back.href = id ? `editor.html#slide=${encodeURIComponent(id)}` : 'editor.html';
  };
  reveal.on('slidechanged', syncBack);
  syncBack();

  // Controls rest out of sight and return when the pointer moves.
  let idle;
  const wake = () => {
    controls.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (!controls.contains(document.activeElement)) controls.classList.add('idle');
    }, 2200);
  };
  addEventListener('pointermove', wake);
  controls.addEventListener('focusin', wake);
  wake();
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
