// Editor shell: wires the store, canvas and inspector together and owns the
// top bar, save status, keyboard shortcuts, toasts, recovery and presenting.

import { Store, newId, readRecovery, reconcileRecovery, clearRecovery, exportJSON, uploadAsset } from './store.js';
import { Canvas } from './canvas.js';
import { Inspector } from './inspector.js';
import { icon } from './icons.js';
import {
  HEADING_FONTS,
  backgroundOf,
  bodyFontOf,
  bodyStyleOf,
  deckTypeVars,
  headingFontOf,
  headingStyleOf,
  setHeadingFace,
  subFontOf,
  subStyleOf,
} from './slides.js';
import { HeadingTypePanel } from './heading-type.js';
import { ColourSchemePanel } from './theme-panel.js';
import { GrainPanel } from './grain-panel.js';
import { runtime, setActiveTheme, settleMarks } from './theme.js';
import { SlideClipboard, hasSelectedText, isTypingTarget, slideClipboardAction } from './slide-clipboard.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const isTyping = isTypingTarget;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const slideClipboard = new SlideClipboard();
const UPLOAD_TYPES = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov)$/i;
const prefs = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`lgtm-editor:${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`lgtm-editor:${k}`, JSON.stringify(v)); } catch { /* ignore */ } },
};

const store = new Store();
const announce = (msg) => { $('announce').textContent = ''; requestAnimationFrame(() => { $('announce').textContent = msg; }); };
const canvas = new Canvas({ viewport: $('viewport'), store, announce });
const inspector = new Inspector({
  root: $('inspector'), store, canvas,
  onUpload: (id, file, slot) => uploadInto(id, file, slot),
  onDuplicate: (id) => duplicate(id),
  onDelete: (id) => remove(id),
});

// --- chrome -------------------------------------------------------------------------

$('undo').append(icon('undo'));
$('redo').append(icon('redo'));
$('add').append(icon('plus'), 'New slide');
$('present').append(icon('play'), 'Present');
$('zoom-out').append(icon('minus'));
$('zoom-in').append(icon('plus'));
$('cols-icon').append(icon('grid'));
$('type-tune').append(icon('tune'));
$('grain-trigger').prepend(icon('grain'));
if (!isMac) {
  for (const el of document.querySelectorAll('[data-tip]')) el.dataset.tip = el.dataset.tip.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+');
}

$('undo').onclick = () => store.undo();
$('redo').onclick = () => store.redo();
$('add').onclick = () => addSlide();
$('present').onclick = () => present();
$('zoom-in').onclick = () => canvas.zoomBy(1.25);
$('zoom-out').onclick = () => canvas.zoomBy(0.8);
$('zoom-level').onclick = () => canvas.fit();
$('cols').value = String(prefs.get('cols', 8));
canvas.cols = Number($('cols').value);
$('cols').onchange = () => {
  canvas.setCols(Number($('cols').value));
  prefs.set('cols', canvas.cols);
};

// Heading font: a deck setting, so it saves with slides.json and undoes like any edit.
const fontToggle = $('heading-font');
function setHeadingFont(font) {
  if (!store.deck || headingFontOf(store.deck) === font) return;
  store.breakCoalescing();
  // Keeps the deck's heading style, fitting its weight to the new face (Lyon has no 500, for example).
  store.change((d) => setHeadingFace(d, font), { detail: { ids: [] } });
}
fontToggle.addEventListener('click', (e) => {
  const b = e.target.closest('[data-font]');
  if (b) setHeadingFont(b.dataset.font);
});
fontToggle.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const i = HEADING_FONTS.indexOf(headingFontOf(store.deck));
  const step = e.key === 'ArrowRight' ? 1 : HEADING_FONTS.length - 1;
  const next = HEADING_FONTS[(i + step) % HEADING_FONTS.length];
  setHeadingFont(next);
  fontToggle.querySelector(`[data-font="${next}"]`).focus();
});
const typePanel = new HeadingTypePanel({ store, group: $('type-group'), trigger: $('type-tune'), panel: $('type-panel') });
const FACES = { lyon: '"Lyon Text"', family: '"Test Family"' };
let appliedType = '';
let settleFrame = 0;

const DECK_TYPE_PROPS = [
  '--heading-weight', '--heading-content-size', '--heading-tracking', '--heading-content-leading', '--heading-title-leading',
  '--sub-weight', '--byline-weight', '--sub-size', '--sub-tracking', '--sub-leading',
  '--body-weight', '--body-size', '--body-tracking', '--body-leading',
];

// Deck typography (heading, subheading and body faces + styles) lives on #app: the canvas cards inherit the
// tokens from it, so type changes restyle every slide without repainting any.
function syncHeadingType() {
  const deck = store.deck;
  const hFont = headingFontOf(deck);
  const sFont = subFontOf(deck);
  const bFont = bodyFontOf(deck);
  const vars = deckTypeVars(deck);
  const key = `${hFont}|${sFont}|${bFont}|${JSON.stringify(vars)}`;
  typePanel.sync();
  if (key === appliedType) return;
  appliedType = key;
  if (hFont === 'allo') delete app.dataset.headingFont;
  else app.dataset.headingFont = hFont;
  if (sFont === 'allo') delete app.dataset.deckSubFont;
  else app.dataset.deckSubFont = sFont;
  if (bFont === 'allo') delete app.dataset.deckBodyFont;
  else app.dataset.deckBodyFont = bFont;
  for (const b of fontToggle.querySelectorAll('[data-font]')) {
    const on = b.dataset.font === hFont;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const prop of DECK_TYPE_PROPS) app.style.removeProperty(prop);
  for (const [prop, value] of vars) app.style.setProperty(prop, value);
  inspector.syncHeadingFont();
  // Marks keep clear of text, and the text just changed shape: once per frame while a slider moves, and again
  // when a newly needed weight has loaded.
  const settle = () => { for (const card of canvas.cards.values()) if (card.section) settleMarks(card.section); };
  cancelAnimationFrame(settleFrame);
  settleFrame = requestAnimationFrame(settle);
  if (document.fonts) {
    const loads = [];
    const hFace = FACES[hFont];
    if (hFace) {
      const w = headingStyleOf(deck).weight ?? 400;
      loads.push(document.fonts.load(`${w} 60px ${hFace}`), document.fonts.load(`italic ${w} 60px ${hFace}`));
    }
    const sFace = FACES[sFont];
    if (sFace) loads.push(document.fonts.load(`${subStyleOf(deck).weight ?? 400} 24px ${sFace}`));
    const bFace = FACES[bFont];
    if (bFace) loads.push(document.fonts.load(`${bodyStyleOf(deck).weight ?? 400} 24px ${bFace}`));
    if (loads.length) Promise.all(loads).then(settle, () => {});
  }
}

// Colour scheme: deck.theme, applied to #app as colour variables and to every painted slide in place. Runs before
// the canvas paints, so slides painted in the same change already use the new scheme.
const colourPanel = new ColourSchemePanel({ store, group: $('colour-group'), trigger: $('colour-trigger'), panel: $('colour-panel') });
const grainPanel = new GrainPanel({ store, group: $('grain-group'), trigger: $('grain-trigger'), panel: $('grain-panel') });
let appliedTheme;
function syncDeckTheme() {
  const key = JSON.stringify(store.deck?.theme ?? null);
  if (key === appliedTheme) return;
  appliedTheme = key;
  setActiveTheme(runtime.applyDeckTheme(app, store.deck?.theme));
  for (const [id, card] of canvas.cards) {
    const slide = store.find(id);
    if (slide) card.surface.style.background = backgroundOf(slide);
  }
  inspector.syncBackground();
}

canvas.addEventListener('camera', () => {
  $('zoom-level').textContent = `${Math.round(canvas.cam.z * 100)}%`;
});
canvas.addEventListener('select', (e) => {
  inspector.show(e.detail.id);
  history.replaceState(null, '', e.detail.id ? `#slide=${encodeURIComponent(e.detail.id)}` : location.pathname);
});
canvas.addEventListener('focus', (e) => app.classList.toggle('is-focus', Boolean(e.detail.id)));
canvas.addEventListener('file', (e) => uploadInto(e.detail.id, e.detail.file));

function activeInlineSkipId() {
  const el = document.activeElement;
  if (!el || !el.isContentEditable || !canvas.world.contains(el)) return null;
  const id = el.closest('.card')?.dataset.id;
  const field = el.dataset.field;
  const slide = id && store.find(id);
  if (!slide || !field) return null;
  const typed = el.innerText.replace(/\n+$/, '').replace(/\u00a0/g, ' ');
  return (slide[field] ?? '') === typed ? id : null;
}

store.addEventListener('change', (e) => {
  const d = e.detail;
  syncDeckTheme();
  canvas.render({ skipId: d.source === 'inline' ? d.ids?.[0] : null });
  syncChrome();
});
store.addEventListener('replace', (e) => {
  const d = e.detail || {};
  const liveSync = d.source === 'remote' || d.source === 'merge';
  syncDeckTheme();
  // Live sync never repaints the slide under a drag (that would drop the gesture): the drag commits onto the
  // merged deck when it ends, and that repaints it.
  const skipId = liveSync ? (canvas.elDrag ? canvas.focusedId : activeInlineSkipId()) : null;
  canvas.render({ skipId });
  if (!liveSync || canvas.selectedId !== inspector.id) inspector.show(canvas.selectedId);
  syncChrome();
});
store.addEventListener('sync', (e) => {
  const { kind } = e.detail || {};
  if (kind === 'updated') toast('Updated from disk');
  else if (kind === 'merged') toast('Synced external changes');
  hideRecoveryBannerIfObsolete();
});
store.addEventListener('status', renderStatus);

function syncChrome() {
  syncHeadingType();
  colourPanel.sync();
  grainPanel.sync();
  $('undo').disabled = !store.canUndo;
  $('redo').disabled = !store.canRedo;
  $('deck-name').textContent = store.deck?.title || 'Untitled deck';
  document.title = `${store.deck?.title || 'Slides'} — Editor`;
}

// --- save status ---------------------------------------------------------------------

function renderStatus() {
  const el = $('save-status');
  const s = store.status;
  el.dataset.state = s;
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'link-btn';
    b.textContent = label;
    b.onclick = fn;
    return b;
  };
  const text = { saved: 'Saved', pending: 'Edited', saving: 'Saving…', error: 'Not saved', conflict: 'Changed on disk' }[s];
  const label = document.createElement('span');
  label.textContent = text;
  if (s === 'error') {
    label.title = store.error?.message || '';
    el.replaceChildren(label, btn('Retry', () => store.retry()), btn('Export', () => exportJSON(store.deck)));
  } else if (s === 'conflict') {
    label.title = 'slides.json changed since this editor loaded it.';
    el.replaceChildren(label,
      btn('Keep mine', () => store.overwrite()),
      btn('Load disk version', reloadFromDisk),
      btn('Export', () => exportJSON(store.deck)));
  } else {
    el.replaceChildren(label);
  }
}

async function reloadFromDisk() {
  if (!confirm('Load the version on disk and discard your unsaved edits here? Use Export first to keep a copy.')) return;
  try {
    await store.load();
    clearRecovery();
    hideBanner();
    toast('Loaded the version on disk');
  } catch (err) {
    toast(`Couldn’t load: ${err.message}`);
  }
}

// --- slide actions -------------------------------------------------------------------

function addSlide() {
  const at = canvas.selectedId ? store.indexOf(canvas.selectedId) + 1 : store.slides.length;
  const id = newId(store.slides);
  store.change((d) => { d.slides.splice(at, 0, { id, kind: 'text', title: '', notes: '' }); }, { detail: { ids: [id] } });
  canvas.select(id);
  canvas.focus(id);
  requestAnimationFrame(() => canvas.editField('title'));
  announce(`New slide at position ${at + 1}`);
}

function duplicate(id = canvas.selectedId) {
  if (!id) return;
  const at = store.indexOf(id);
  const copy = { ...structuredClone(store.slides[at]), id: newId(store.slides) };
  store.change((d) => { d.slides.splice(at + 1, 0, copy); }, { detail: { ids: [copy.id] } });
  canvas.select(copy.id, { reveal: true });
  announce(`Duplicated to position ${at + 2}`);
}

function copySlide(id = canvas.selectedId) {
  if (!id || !store.deck) return false;
  const at = store.indexOf(id);
  if (at < 0) return false;
  if (!slideClipboard.copy(store.slides[at])) return false;
  toast('Copied slide');
  announce(`Copied slide ${at + 1}`);
  return true;
}

function pasteSlide() {
  const result = slideClipboard.paste({ store, selectedId: canvas.selectedId, makeId: newId });
  if (!result) return false;
  if (canvas.focusedId) canvas.focus(result.slide.id);
  else canvas.select(result.slide.id, { reveal: true });
  toast('Pasted slide', { action: 'Undo', run: () => store.undo() });
  announce(`Pasted slide at position ${result.index + 1}`);
  return true;
}

function remove(id = canvas.selectedId) {
  if (!id || store.slides.length <= 1) return;
  const at = store.indexOf(id);
  const title = store.slides[at].title || 'Untitled';
  const deleted = structuredClone(store.slides[at]);
  const wasFocused = canvas.focusedId === id;
  store.change((d) => { d.slides.splice(at, 1); }, { detail: { ids: [id] } });
  const next = store.slides[Math.min(at, store.slides.length - 1)];
  if (wasFocused) canvas.focus(next.id);
  else canvas.select(next.id);
  toast(`Deleted “${truncate(title, 40)}”`, { action: 'Undo', run: () => {
    if (!store.find(id)) store.change((d) => d.slides.splice(Math.min(at, d.slides.length), 0, deleted));
    canvas.select(id, { reveal: true });
  } });
}

const truncate = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// slot '' is the main media, '2' the second (two-up).
async function uploadInto(id, file, slot = '') {
  if (!file) return;
  if (!UPLOAD_TYPES.test(file.name) && !/^(image|video)\//.test(file.type)) {
    toast('Use a PNG, JPG, GIF, WebP or SVG image, or an MP4, WebM or MOV video.');
    return;
  }
  const card = canvas.cards.get(id);
  card?.el.classList.add('uploading');
  if (inspector.id === id) inspector.setUploadState(`Uploading ${file.name}…`, slot);
  try {
    const url = await uploadAsset(file);
    const type = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name) ? 'video' : 'image';
    store.change((d) => {
      const s = d.slides.find((x) => x.id === id);
      if (s) { s[`mediaSrc${slot}`] = url; s[`mediaType${slot}`] = type; }
    }, { detail: { ids: [id] } });
    if (inspector.id === id) inspector.setUploadState('', slot);
  } catch (err) {
    const msg = `Couldn’t upload ${file.name}: ${err.message}`;
    if (inspector.id === id) inspector.setUploadState(msg, slot);
    else toast(msg);
  } finally {
    card?.el.classList.remove('uploading');
  }
}

// --- presenting ----------------------------------------------------------------------

async function present() {
  // Commit URL fields that save on change before taking the saved snapshot.
  if (isTyping(document.activeElement)) document.activeElement.blur();
  const id = canvas.selectedId || store.slides[0]?.id;
  const q = id ? `?slide=${encodeURIComponent(id)}` : '';
  // Presenting opens two synced views: the audience window (a popup to share or move to the second display) and
  // the speaker view, which takes over this tab. Open the popup synchronously so the browser treats it as a user
  // action, then point it at the deck once every pending edit is on disk. If it is blocked, the speaker view has
  // an "Open audience window" button.
  const win = window.open('', 'lgtm-audience', 'popup,width=1280,height=720');
  try {
    if (win) win.document.title = 'Saving…';
  } catch { /* cross-origin: an earlier presentation is still open */ }
  try {
    await store.flush();
  } catch (err) {
    win?.close();
    toast(`Not presenting: the latest edits aren’t saved (${err.message}).`, { action: 'Retry', run: present });
    return;
  }
  if (win) win.location.href = new URL(`present.html${q}`, location.href).href;
  location.href = `speaker.html${q}`;
}

// --- toast ---------------------------------------------------------------------------

let toastTimer;
function toast(message, { action, run } = {}) {
  const el = $('toast');
  const text = document.createElement('span');
  text.textContent = message;
  el.replaceChildren(text);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'link-btn';
    b.textContent = action;
    b.onclick = () => { hideToast(); run(); };
    el.append(b);
  }
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 6000 : 4000);
}
function hideToast() { $('toast').classList.remove('visible'); }

// --- keyboard --------------------------------------------------------------------------

addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const typing = isTyping(e.target);
  const k = e.key;

  if (mod && k.toLowerCase() === 's') { e.preventDefault(); store.save(); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); canvas.zoomBy(1.25); return; }
  if (mod && k === '-') { e.preventDefault(); canvas.zoomBy(0.8); return; }
  if (mod && k === '0') { e.preventDefault(); const r = $('viewport').getBoundingClientRect(); canvas.zoomAt(1 / canvas.cam.z, r.left + r.width / 2, r.top + r.height / 2, true); return; }
  if (mod && k === 'Enter') { e.preventDefault(); present(); return; }
  if (typing) {
    if (k === 'Escape' && e.target.closest('.inspector')) { e.target.blur(); $('viewport').focus({ preventScroll: true }); }
    return;
  }
  if (!store.deck) return;

  const anyMod = (e.metaKey || e.ctrlKey) && !e.altKey;
  const clipAction = slideClipboardAction(e, { typing, selectedText: hasSelectedText() });
  if (clipAction === 'copy' && canvas.selectedId) {
    e.preventDefault();
    if (!e.repeat) copySlide();
    return;
  }
  if (clipAction === 'paste' && slideClipboard.hasSlide) {
    e.preventDefault();
    if (!e.repeat) pasteSlide();
    return;
  }

  if (anyMod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
  if (anyMod && !e.shiftKey && k.toLowerCase() === 'y') { e.preventDefault(); store.redo(); return; }
  if (anyMod && !e.shiftKey && k.toLowerCase() === 'd') { e.preventDefault(); duplicate(); return; }
  if (mod || e.ctrlKey) return;
  if (e.target.closest('button, a, [role="radio"]')) return;

  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    const [dx, dy] = arrows[k];
    if (e.altKey && canvas.selectedId) {
      const i = store.indexOf(canvas.selectedId);
      if (canvas.moveSlide(canvas.selectedId, i + dx + dy * canvas.cols)) {
        if (canvas.focusedId) canvas.fitCard(canvas.focusedId);
        else canvas.reveal(canvas.selectedId);
      }
    } else if (canvas.focusedId && dy) {
      return; // up/down have no meaning up close
    } else {
      canvas.moveSelection(dx, dy);
    }
    return;
  }

  switch (k) {
    case 'Enter':
      if (!canvas.selectedId) break;
      e.preventDefault();
      if (canvas.focusedId) canvas.editField(canvas.box || 'title');
      else canvas.focus(canvas.selectedId);
      break;
    case 'Escape':
      if (canvas.focusedId) canvas.unfocus();
      else canvas.select(null);
      break;
    case 'Backspace':
    case 'Delete':
      e.preventDefault();
      remove();
      break;
    case 'n': case 'N': e.preventDefault(); addSlide(); break;
    case 'p': case 'P': e.preventDefault(); present(); break;
    case '!': canvas.fit(); break; // Shift+1
    case '@': canvas.zoomToSelection(); break; // Shift+2
    case '=': case '+': canvas.zoomBy(1.25); break;
    case '-': case '_': canvas.zoomBy(0.8); break;
    case 'Home': if (store.slides[0]) canvas.select(store.slides[0].id, { reveal: true }); break;
    case 'End': if (store.slides.length) canvas.select(store.slides.at(-1).id, { reveal: true }); break;
    default:
      if (e.code === 'Digit1' && e.shiftKey) canvas.fit();
      if (e.code === 'Digit2' && e.shiftKey) canvas.zoomToSelection();
  }
});

// Paste an image straight onto the selected slide.
addEventListener('paste', (e) => {
  if (isTyping(e.target) || !canvas.selectedId) return;
  const file = [...(e.clipboardData?.files || [])][0];
  if (file) { e.preventDefault(); uploadInto(canvas.selectedId, file); }
});

// Pinch and Ctrl+wheel outside the canvas shouldn't zoom the whole page.
addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

// Don't let a stray file drop navigate away from the editor.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => e.preventDefault());

addEventListener('beforeunload', (e) => {
  if (store.deck && (store.dirty || store.inFlight)) {
    store.save({ keepalive: true });
    e.preventDefault();
  }
});

addEventListener('pagehide', () => {
  if (store.deck && store.dirty && !store.inFlight) store.save({ keepalive: true });
});

// --- boot -------------------------------------------------------------------------------

async function boot() {
  app.dataset.state = 'loading';
  $('load-state').hidden = true;
  try {
    await store.load();
  } catch (err) {
    showLoadError(err);
    return;
  }
  app.dataset.state = 'ready';
  canvas.fit(false);
  const wanted = decodeURIComponent((location.hash.match(/slide=([^&]+)/) || [])[1] || '');
  if (wanted && store.find(wanted)) {
    canvas.select(wanted);
    requestAnimationFrame(() => canvas.reveal(wanted));
  } else {
    inspector.show(null);
  }
  offerRecovery();
  store.startPolling();
  $('viewport').focus({ preventScroll: true });
}

function showLoadError(err) {
  app.dataset.state = 'error';
  const panel = $('load-state');
  const fileUrl = location.protocol === 'file:';
  const rec = readRecovery();
  const h = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
  const retry = h('button', 'Try again', 'btn primary');
  retry.type = 'button';
  retry.onclick = boot;
  const actions = h('div', '', 'load-actions');
  actions.append(retry);
  if (rec?.deck) {
    const exp = h('button', 'Export unsaved copy', 'btn');
    exp.type = 'button';
    exp.onclick = () => exportJSON(rec.deck, 'slides-recovered.json');
    actions.append(exp);
  }
  panel.replaceChildren(
    h('h1', 'Couldn’t load the deck'),
    h('p', fileUrl
      ? 'This page was opened as a file. Start the deck server from the project folder with python3 server.py, then open the editor address it prints.'
      : `${err.message} Check that the deck server is still running (python3 server.py in the project folder), then try again.`),
    rec?.deck ? h('p', `Edits from ${new Date(rec.at).toLocaleString()} are kept in this browser and can be exported.`, 'muted') : '',
    actions,
  );
  panel.hidden = false;
}

let activeRecovery = null;

function hideBanner() {
  const banner = $('banner');
  activeRecovery = null;
  if (banner.hidden) return;
  banner.classList.remove('visible');
  setTimeout(() => { banner.hidden = true; }, 250);
}

function hideRecoveryBannerIfObsolete() {
  if (!activeRecovery) return;
  const remaining = reconcileRecovery(store.deck, store.revision);
  if (!remaining) hideBanner();
}

function offerRecovery() {
  const found = reconcileRecovery(store.deck, store.revision);
  if (!found) return;
  const { record: rec, mergedDeck, cleanMerge } = found;
  activeRecovery = rec;
  const banner = $('banner');
  const text = document.createElement('span');
  const when = new Date(rec.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  text.textContent = rec.revision === store.revision
    ? `Unsaved edits from ${when} were found in this browser.`
    : cleanMerge
      ? `Unsaved edits from ${when} were found and can be merged with the latest deck on disk.`
      : `Unsaved edits from ${when} were found, but the deck on disk has changed since.`;
  const mk = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = fn; return b; };
  banner.replaceChildren(text,
    mk(cleanMerge ? 'Restore & merge' : 'Restore', 'btn primary', () => {
      store.restoreRecovery(rec, mergedDeck);
      hideBanner();
      toast(cleanMerge ? 'Restored and merged unsaved edits' : 'Restored unsaved edits', { action: 'Undo', run: () => store.undo() });
    }),
    mk('Export', 'btn', () => exportJSON(rec.deck, 'slides-recovered.json')),
    mk('Discard', 'btn quiet', () => { clearRecovery(rec); hideBanner(); }));
  banner.hidden = false;
  requestAnimationFrame(() => banner.classList.add('visible'));
}

renderStatus();
boot();
