// The inspector: a docked panel that edits the selected slide's fields.
// It never re-renders the field being typed into; other fields follow the deck.

import { KINDS, KIND_LABELS, mediaTypeOf } from './slides.js';
import { icon } from './icons.js';
import { THEME, THEME_ROLES, THEME_ROLE_LABELS, defaultRole, isLegacyBackground } from './theme.js';

// Default follows the theme role. The old white and teal values still stored on some slides also read as Default.
const P = THEME.palette;
const SWATCHES = [
  { value: '', label: 'Default' },
  { value: P.paper.toLowerCase(), label: 'Paper' },
  { value: P.ink.toLowerCase(), label: 'Ink' },
  { value: P.a1.toLowerCase(), label: 'Accent 1' },
  { value: P.a2.toLowerCase(), label: 'Accent 2' },
  { value: P.a3.toLowerCase(), label: 'Accent 3' },
];

const MEDIA_TYPES = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|m4v)(\?|#|$)/i;

export function validMediaSrc(src) {
  if (!src) return true;
  if (src.startsWith('//')) return false;
  const scheme = src.match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || /^https?$/i.test(scheme[1]);
}

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null));
  return el;
};

function autosize(ta) {
  if (CSS.supports('field-sizing', 'content')) return;
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight + 2}px`;
}

export class Inspector {
  constructor({ root, store, onUpload, onDuplicate, onDelete }) {
    this.root = root;
    this.store = store;
    this.onUpload = onUpload;
    this.onDuplicate = onDuplicate;
    this.onDelete = onDelete;
    this.id = null;
    this.fields = {};
    this.build();
    store.addEventListener('change', (e) => {
      if (!e.detail.ids || e.detail.ids.includes(this.id) || e.detail.reorder) this.refresh();
    });
    store.addEventListener('replace', () => this.refresh());
  }

  get slide() { return this.id ? this.store.find(this.id) : null; }

  show(id) {
    if (id !== this.id) this.store.breakCoalescing();
    this.id = id;
    this.refresh(true);
  }

  set(field, value, { coalesce = true } = {}) {
    const id = this.id;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (!s) return;
      if (value === '' || value == null) {
        // Optional fields disappear when cleared; required ones stay as empty text.
        if (field === 'title' || field === 'notes') s[field] = '';
        else delete s[field];
      } else s[field] = value;
    }, { key: coalesce ? `field:${id}:${field}` : null, detail: { ids: [id], source: 'inspector' } });
  }

  // --- construction -------------------------------------------------------------

  textField(name, label, { multiline = false, rows = 1, placeholder = '', mono = false } = {}) {
    const id = `f-${name}`;
    const input = multiline
      ? h('textarea', { id, rows, placeholder, spellcheck: mono ? 'false' : 'true', class: mono ? 'mono' : null })
      : h('input', { id, type: 'text', placeholder, autocomplete: 'off' });
    input.addEventListener('input', () => {
      this.set(name, input.value);
      if (multiline) autosize(input);
    });
    input.addEventListener('blur', () => this.store.breakCoalescing());
    const labelEl = h('label', { for: id }, label);
    const group = h('div', { class: 'field' }, labelEl, input);
    this.fields[name] = { input, group, label: labelEl };
    return group;
  }

  build() {
    this.empty = h('div', { class: 'insp-empty' },
      h('div', { class: 'field' },
        h('label', { for: 'f-deck-title' }, 'Deck title'),
        this.deckTitle = h('input', { id: 'f-deck-title', type: 'text', autocomplete: 'off' })),
      this.emptyNote = h('p', { class: 'muted' }));
    this.deckTitle.addEventListener('input', () => {
      const v = this.deckTitle.value;
      this.store.change((d) => { d.title = v; }, { key: 'deck-title', detail: { ids: [] } });
    });

    // Header: position, layout, slide actions.
    this.position = h('span', { class: 'insp-position' });
    this.dupBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Duplicate slide', 'data-tip': 'Duplicate  ⌘D', onclick: () => this.onDuplicate(this.id) }, icon('duplicate'));
    this.delBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Delete slide', 'data-tip': 'Delete  ⌫', onclick: () => this.onDelete(this.id) }, icon('trash'));
    const head = h('div', { class: 'insp-head' }, this.position, h('div', { class: 'insp-actions' }, this.dupBtn, this.delBtn));

    this.kindGroup = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Layout' },
      KINDS.map((k) => h('button', {
        type: 'button', role: 'radio', 'data-kind': k,
        onclick: () => this.set('kind', k, { coalesce: false }),
      }, KIND_LABELS[k])));
    this.kindGroup.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const i = KINDS.indexOf(this.slide?.kind);
      const next = KINDS[(i + (e.key === 'ArrowRight' ? 1 : KINDS.length - 1)) % KINDS.length];
      this.set('kind', next, { coalesce: false });
      this.kindGroup.querySelector(`[data-kind="${next}"]`).focus();
    });

    const text = h('section', { class: 'insp-section' },
      h('div', { class: 'field' }, h('span', { class: 'label', id: 'layout-label' }, 'Layout'), this.kindGroup),
      this.textField('title', 'Title', { multiline: true, rows: 1, placeholder: 'Newline for a break; *phrase* for lighter emphasis.' }),
      this.textField('sub', 'Subtitle', { multiline: true, rows: 1 }),
      this.textField('body', 'Body', { multiline: true, rows: 3, placeholder: 'Blank line starts a paragraph. Start a line with “- ” for a bullet.' }));

    this.media = this.buildMedia();

    this.htmlToggle = h('button', { type: 'button', class: 'disclosure-trigger', 'aria-expanded': 'false', 'aria-controls': 'custom-markup-panel' }, icon('chevron'), 'Custom HTML or SVG');
    this.htmlPanel = h('div', { id: 'custom-markup-panel', class: 'disclosure-panel', inert: true },
      h('div', { class: 'disclosure-content' },
      this.textField('html', 'Markup', { multiline: true, rows: 6, mono: true, placeholder: '<svg viewBox="0 0 1200 500">…</svg>' }),
      h('p', { class: 'muted hint' }, 'HTML and SVG render in an isolated frame. Styles are supported; scripts cannot run.')));
    this.htmlToggle.onclick = () => this.setMarkupOpen(this.htmlToggle.getAttribute('aria-expanded') !== 'true');
    this.htmlDetails = h('section', { class: 'insp-section disclosure' }, this.htmlToggle, this.htmlPanel);

    this.bgGroup = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Background' },
      SWATCHES.map((s) => h('button', {
        type: 'button', role: 'radio', class: 'swatch', 'data-value': s.value, 'aria-label': s.label, 'data-tip': s.label,
        style: s.value ? `--swatch:${s.value}` : null,
        onclick: () => this.set('background', s.value, { coalesce: false }),
      })),
      this.bgCustom = h('input', { type: 'color', class: 'swatch custom', 'aria-label': 'Custom background', 'data-tip': 'Custom' }));
    this.bgCustom.addEventListener('input', () => this.set('background', this.bgCustom.value));
    // Theme role: Auto follows the layout; a fixed role (e.g. Transition) picks its ground, text and marks.
    this.roleSelect = h('select', { id: 'f-themeRole' },
      h('option', { value: '' }, 'Auto'),
      THEME_ROLES.map((r) => h('option', { value: r }, THEME_ROLE_LABELS[r])));
    this.roleSelect.addEventListener('change', () => this.set('themeRole', this.roleSelect.value, { coalesce: false }));
    const bg = h('section', { class: 'insp-section' },
      h('div', { class: 'field' }, h('label', { for: 'f-themeRole' }, 'Theme role'), this.roleSelect),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Background'), this.bgGroup));

    const notes = h('section', { class: 'insp-section notes-section' },
      this.textField('notes', 'Speaker notes', { multiline: true, rows: 5 }));

    this.form = h('div', { class: 'insp-form' }, head, text, this.media, this.htmlDetails, bg, notes);
    this.root.replaceChildren(this.empty, this.form);
  }

  buildMedia() {
    this.fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime', hidden: true });
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files[0];
      this.fileInput.value = '';
      if (f) this.onUpload(this.id, f);
    });

    this.preview = h('div', { class: 'media-preview' });
    this.srcInput = h('input', { type: 'text', id: 'f-mediaSrc', placeholder: 'Paste an image or video URL', autocomplete: 'off', spellcheck: 'false' });
    this.srcError = h('p', { class: 'field-error', role: 'alert', hidden: true });
    const commitSrc = () => {
      const v = this.srcInput.value.trim();
      const s = this.slide;
      if (!s || v === (s.mediaSrc || '')) return;
      if (!validMediaSrc(v)) {
        this.srcError.textContent = 'Use a web address (https://…) or a path such as /assets/chart.png.';
        this.srcError.hidden = false;
        return;
      }
      this.srcError.hidden = true;
      this.setMedia(v);
    };
    this.srcInput.addEventListener('change', commitSrc);
    this.srcInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitSrc(); } });

    this.uploadBtn = h('button', { type: 'button', class: 'btn', onclick: () => this.fileInput.click() }, icon('upload'), 'Upload');
    this.removeBtn = h('button', { type: 'button', class: 'btn quiet', onclick: () => this.setMedia('') }, 'Remove');
    this.uploadState = h('p', { class: 'muted hint', 'aria-live': 'polite' });

    this.well = h('div', { class: 'media-well' },
      this.preview,
      h('div', { class: 'media-row' }, this.srcInput),
      h('div', { class: 'media-row' }, this.uploadBtn, this.removeBtn),
      this.uploadState, this.srcError, this.fileInput);

    // Drop a file anywhere on the well.
    this.well.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      this.well.classList.add('file-over');
    });
    this.well.addEventListener('dragleave', () => this.well.classList.remove('file-over'));
    this.well.addEventListener('drop', (e) => {
      e.preventDefault();
      this.well.classList.remove('file-over');
      const f = e.dataTransfer.files[0];
      if (f) this.onUpload(this.id, f);
    });

    return h('section', { class: 'insp-section' },
      this.textField('media', 'Placeholder', { multiline: true, rows: 1, placeholder: 'Describe the visual still to come' }),
      h('div', { class: 'field' }, h('label', { for: 'f-mediaSrc' }, 'Image or video'), this.well));
  }

  setMedia(src, type) {
    const id = this.id;
    this.store.change((deck) => {
      const s = deck.slides.find((x) => x.id === id);
      if (!s) return;
      if (!src) { delete s.mediaSrc; delete s.mediaType; return; }
      s.mediaSrc = src;
      const t = type || (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src) ? 'video' : MEDIA_TYPES.test(src) ? 'image' : s.mediaType || 'image');
      s.mediaType = t;
    }, { detail: { ids: [id], source: 'inspector' } });
  }

  setUploadState(text) {
    this.uploadState.textContent = text || '';
    this.uploadState.classList.toggle('is-error', /couldn/i.test(text || ''));
  }

  // --- refresh -----------------------------------------------------------------

  refresh(force = false) {
    const s = this.slide;
    this.root.classList.toggle('has-slide', Boolean(s));
    if (!s) {
      this.id = null;
      if (document.activeElement !== this.deckTitle) this.deckTitle.value = this.store.deck?.title || '';
      const n = this.store.deck?.slides.length || 0;
      this.emptyNote.textContent = `${n} slides. Select one to edit it, or double-click to work on it up close.`;
      return;
    }
    const i = this.store.indexOf(s.id);
    this.position.textContent = `Slide ${i + 1} of ${this.store.slides.length}`;
    this.delBtn.disabled = this.store.slides.length <= 1;

    for (const b of this.kindGroup.children) {
      const on = b.dataset.kind === s.kind;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }

    const divider = s.kind === 'divider';
    this.fields.sub.label.textContent = divider ? 'Number' : 'Subtitle';
    this.fields.sub.input.placeholder = divider ? 'Shows the section number when empty' : '';
    this.fields.body.group.hidden = divider;
    this.media.hidden = divider;

    for (const [name, f] of Object.entries(this.fields)) {
      if (document.activeElement === f.input && !force) continue;
      const v = s[name] ?? '';
      if (f.input.value !== v) f.input.value = v;
      if (f.input.tagName === 'TEXTAREA') autosize(f.input);
    }
    if (force) this.setMarkupOpen(Boolean(s.html));

    // Media
    if (document.activeElement !== this.srcInput || force) this.srcInput.value = s.mediaSrc || '';
    if (force) { this.srcError.hidden = true; this.setUploadState(''); }
    this.removeBtn.hidden = !s.mediaSrc;
    this.uploadBtn.lastChild.textContent = s.mediaSrc ? 'Replace' : 'Upload';
    const type = mediaTypeOf(s);
    const key = `${type}|${s.mediaSrc || ''}`;
    if (this.preview.dataset.key !== key) {
      this.preview.dataset.key = key;
      if (type === 'video') this.preview.replaceChildren(h('video', { src: s.mediaSrc, muted: true, playsinline: true, preload: 'metadata', controls: true }));
      else if (type === 'image') this.preview.replaceChildren(h('img', { src: s.mediaSrc, alt: '' }));
      else this.preview.replaceChildren(h('div', { class: 'media-drop' }, icon('image'), h('span', {}, 'Drop an image or video here')));
    }

    // Theme role and background
    const role = THEME_ROLES.includes(s.themeRole) ? s.themeRole : '';
    if (this.roleSelect.value !== role) this.roleSelect.value = role;
    this.roleSelect.options[0].textContent = `Auto (${THEME_ROLE_LABELS[defaultRole(s)]})`;
    const raw = (s.background || '').trim().toLowerCase();
    const bg = isLegacyBackground(raw) ? '' : raw;
    let matched = false;
    for (const b of this.bgGroup.querySelectorAll('[data-value]')) {
      const on = b.dataset.value === bg;
      matched ||= on;
      b.setAttribute('aria-checked', String(on));
    }
    this.bgCustom.setAttribute('aria-checked', String(!matched && Boolean(bg)));
    if (/^#[0-9a-f]{6}$/.test(bg)) this.bgCustom.value = bg;
  }

  focusTitle() {
    const t = this.fields.title.input;
    t.focus();
    t.select();
  }

  setMarkupOpen(open) {
    this.htmlToggle.setAttribute('aria-expanded', String(open));
    this.htmlPanel.inert = !open;
    this.htmlDetails.classList.toggle('is-open', open);
  }
}
