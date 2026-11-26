// Shared slide renderer. The canvas, the focused editing view and the Reveal
// presentation all build their <section> from renderSection(), so every
// preview matches what the audience sees.

export const KINDS = ['title', 'divider', 'text', 'visual', 'demo'];
export const KIND_LABELS = { title: 'Title', divider: 'Divider', text: 'Text', visual: 'Visual', demo: 'Demo' };
export const SLIDE_W = 1280;
export const SLIDE_H = 720;
const DIVIDER_BG = '#0f3b3a';

// Headings stay plain text in the deck. Only matched single asterisks mark
// lighter emphasis; HTML is always inserted as text, never interpreted.
export function renderHeading(node, text) {
  const source = String(text || '');
  const parts = [];
  let cursor = 0;
  for (const match of source.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/g)) {
    parts.push(source.slice(cursor, match.index));
    const phrase = document.createElement('span');
    phrase.className = 'heading-em';
    phrase.textContent = match[1];
    parts.push(phrase);
    cursor = match.index + match[0].length;
  }
  parts.push(source.slice(cursor));
  node.replaceChildren(...parts);
}

// Section numbers for dividers: the nth divider in deck order is section n.
export function dividerNumbers(slides) {
  const nums = new Map();
  let n = 0;
  for (const s of slides) if (s.kind === 'divider') nums.set(s.id, ++n);
  return nums;
}

export function mediaTypeOf(slide) {
  if (!slide.mediaSrc) return null;
  if (slide.mediaType === 'image' || slide.mediaType === 'video') return slide.mediaType;
  return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(slide.mediaSrc) ? 'video' : 'image';
}

export function hasMedia(slide) {
  return Boolean(slide.media || slide.mediaSrc || slide.html);
}

// --- colour -----------------------------------------------------------------

let probe;
function rgbOf(color) {
  if (!color) return null;
  probe ||= document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#010203';
  probe.fillStyle = color;
  const v = probe.fillStyle;
  if (v === '#010203' && color.trim().toLowerCase() !== '#010203') return null;
  if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  const m = v.match(/[\d.]+/g);
  return m ? m.slice(0, 3).map(Number) : null;
}

export function isValidColor(color) {
  return Boolean(color) && typeof CSS !== 'undefined' && CSS.supports('color', color);
}

export function backgroundOf(slide) {
  if (isValidColor(slide.background)) return slide.background;
  return slide.kind === 'divider' ? DIVIDER_BG : '#ffffff';
}

export function isDark(color) {
  const rgb = rgbOf(color);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.32;
}

// Custom HTML renders in a sandboxed iframe; it cannot script or restyle the editor.

// --- body text ----------------------------------------------------------------
// Body is plain text: blank lines split paragraphs, lines starting "- " are bullets.

function renderBody(text) {
  const wrap = document.createElement('div');
  wrap.className = 'body';
  const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      const ul = document.createElement('ul');
      for (const l of lines) {
        const li = document.createElement('li');
        li.textContent = l.replace(/^\s*[-*]\s+/, '');
        ul.append(li);
      }
      wrap.append(ul);
    } else {
      const p = document.createElement('p');
      lines.forEach((l, i) => { if (i) p.append(document.createElement('br')); p.append(l); });
      wrap.append(p);
    }
  }
  wrap.dataset.plain = String(!/^\s*[-*]\s+/m.test(text));
  return wrap;
}

// --- main renderer --------------------------------------------------------------

/**
 * @param {object} slide
 * @param {{ mode: 'canvas'|'present', number?: number }} ctx
 * @returns {HTMLElement} <section>
 */
export function renderSection(slide, ctx = { mode: 'canvas' }) {
  const kind = KINDS.includes(slide.kind) ? slide.kind : 'text';
  const s = document.createElement('section');
  const bg = backgroundOf(slide);
  const dark = isDark(bg);
  const media = kind !== 'divider' && hasMedia(slide);
  s.className = [
    `k-${kind}`,
    kind === 'divider' && 'divider',
    media && 'has-media',
    dark ? 'on-dark' : 'on-light',
  ].filter(Boolean).join(' ');
  s.dataset.slideId = slide.id;

  const el = (tag, cls, field, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (field) n.dataset.field = field;
    if (text != null) {
      if (field === 'title') renderHeading(n, text);
      else n.textContent = text;
    }
    s.append(n);
    return n;
  };

  if (kind === 'divider') {
    // A divider's subtitle is its kicker (the migrated deck stores the section
    // number there); with no subtitle it shows its position among dividers.
    el('p', 'num', slide.sub ? 'sub' : null, slide.sub || String(ctx.number ?? ''));
    el('h2', null, 'title', slide.title || '');
  } else {
    el(kind === 'title' ? 'h1' : 'h2', null, 'title', slide.title || '');
    if (slide.sub) el('p', 'sub', 'sub', slide.sub);
    if (slide.body) {
      const b = renderBody(slide.body);
      b.dataset.field = 'body';
      s.append(b);
    }
  }

  if (slide.html) {
    const custom = document.createElement('div');
    custom.className = 'custom-html';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', '');
    frame.title = slide.media || 'Slide visual';
    frame.srcdoc = '<style>html,body{margin:0;width:100%;height:100%;font-family:system-ui,sans-serif;}*{box-sizing:border-box;}</style>' + slide.html;
    custom.append(frame);
    s.append(custom);
  }

  if (kind !== 'divider' && !slide.html) {
    const type = mediaTypeOf(slide);
    if (type) {
      const frame = document.createElement('div');
      frame.className = `media-frame ${type}`;
      if (type === 'video') {
        const v = document.createElement('video');
        v.src = slide.mediaSrc;
        v.playsInline = true;
        v.muted = ctx.mode !== 'present';
        v.preload = 'metadata';
        if (ctx.mode === 'present') v.controls = true;
        if (slide.media) v.setAttribute('aria-label', slide.media);
        frame.append(v);
      } else {
        const img = document.createElement('img');
        img.src = slide.mediaSrc;
        img.alt = slide.media || '';
        img.decoding = 'async';
        img.draggable = false;
        frame.append(img);
      }
      s.append(frame);
    } else if (slide.media) {
      const ph = document.createElement('div');
      ph.className = `media ${kind === 'demo' ? 'demo' : 'visual'}`;
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = kind === 'demo' ? 'Demo video' : 'Visual';
      const label = document.createElement('span');
      label.dataset.field = 'media';
      label.textContent = slide.media;
      ph.append(tag, label);
      s.append(ph);
    }
  }

  if (ctx.mode === 'present') {
    s.dataset.backgroundColor = bg;
    const notes = document.createElement('aside');
    notes.className = 'notes';
    notes.textContent = slide.notes || '';
    s.append(notes);
  }
  return s;
}
