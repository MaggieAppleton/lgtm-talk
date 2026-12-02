// Shared slide renderer. The canvas, the focused editing view and the Reveal
// presentation all build their <section> from renderSection(), so every
// preview matches what the audience sees. Theme roles, grounds, grain and marks come from js/theme.js.

import { themeOf, decorMarkup, runtime, activeTheme, settleMarks, PALETTE_SLOTS, THEME_SHAPES, inlineMarkShapeOf, inlineMarkMarkup } from './theme.js';
import { isTreeSlide } from './tree.js';
import { renderTreeInto, markDecor } from './tree-render.js';

export const KINDS = ['title', 'divider', 'text', 'visual', 'demo'];
export const KIND_LABELS = { title: 'Title', divider: 'Divider', text: 'Text', visual: 'Visual', demo: 'Demo' };
export const SLIDE_W = 1280;

// Composition presets. Absent means 'stack'. Dividers always stack. build.py layout_of() and text_hidden() mirror
// these; tests/test_deck.py compares them.
export const LAYOUTS = ['stack', 'split-right', 'split-left', 'center', 'media-only', 'media-bleed', 'media-overlay', 'two-up', 'cards'];
export const LAYOUT_LABELS = {
  stack: 'Stack', 'split-right': 'Split right', 'split-left': 'Split left', center: 'Center',
  'media-only': 'Media only', 'media-bleed': 'Full bleed', 'media-overlay': 'Overlay', 'two-up': 'Two up',
  cards: 'Cards',
};
// These never show text on the slide, whatever hideText says.
export const TEXTLESS_LAYOUTS = ['media-only', 'media-bleed'];
export const HEADING_FONTS = ['allo', 'lyon', 'family'];
export const ANIMATE_MAX = 40;
export const AUTO_ANIMATE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const AUTO_ANIMATE_DURATION = '0.75';

// Whether Reveal.js Magic Move (data-auto-animate) is enabled on a slide: on by default unless explicitly opted out
// with `animate: false`. Mirrors is_auto_animated() in build.py.
export function isAutoAnimated(slide) {
  return slide?.animate !== false;
}

// A slide's explicit auto-animate group key, or null. Mirrors animate_of() in build.py and deck.py validate().
export function animateOf(slide) {
  const value = slide?.animate;
  if (typeof value !== 'string' || value.length < 1 || value.length > ANIMATE_MAX) return null;
  if (value !== value.trim() || /[\x00-\x1f\x7f]/.test(value)) return null;
  return value;
}

// Describe the contiguous auto-animate run around `index`, or null when the slide is not animated.
export function animateRunAt(slides, index) {
  if (!Array.isArray(slides) || index < 0 || index >= slides.length) return null;
  const group = animateOf(slides[index]);
  if (!group) return null;
  let start = index;
  while (start > 0 && animateOf(slides[start - 1]) === group) start--;
  let end = index;
  while (end + 1 < slides.length && animateOf(slides[end + 1]) === group) end++;
  return {
    group,
    start,
    end,
    stage: index - start + 1,
    length: end - start + 1,
    linkedFromPrev: index > start,
    linkedToNext: index < end,
  };
}

// Suggest a short, readable, unique group key from a slide's title or id when linking two ungrouped slides.
export function suggestAnimateGroup(slides, index) {
  const baseSlide = slides?.[index - 1] || slides?.[index];
  const raw = (baseSlide?.title || baseSlide?.id || 'seq')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'seq';
  const used = new Set((slides || []).map((s) => animateOf(s)).filter(Boolean));
  if (!used.has(raw)) return raw;
  for (let n = 2; n < 100; n++) {
    const candidate = `${raw.slice(0, ANIMATE_MAX - String(n).length - 1)}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return raw;
}

// Link or unlink slide `index` from the slide immediately before it. Mutates slide `animate` fields in place.
export function setMorphFromPrevious(slides, index, enabled) {
  if (!Array.isArray(slides) || index <= 0 || index >= slides.length) return { changed: false, group: null };
  const prev = slides[index - 1];
  const curr = slides[index];
  const prevGroup = animateOf(prev);
  const currGroup = animateOf(curr);

  if (enabled) {
    if (prevGroup && prevGroup === currGroup) return { changed: false, group: prevGroup };
    const group = prevGroup || currGroup || suggestAnimateGroup(slides, index);
    prev.animate = group;
    curr.animate = group;
    if (currGroup && currGroup !== group) {
      for (let i = index + 1; i < slides.length && animateOf(slides[i]) === currGroup; i++) {
        slides[i].animate = group;
      }
    }
    return { changed: true, group };
  }

  if (!prevGroup || prevGroup !== currGroup) return { changed: false, group: currGroup };
  const nextSame = index + 1 < slides.length && animateOf(slides[index + 1]) === currGroup;
  const prevPrevSame = index - 2 >= 0 && animateOf(slides[index - 2]) === prevGroup;
  if (nextSame) {
    const nextGroup = suggestAnimateGroup(slides, index + 1);
    for (let i = index; i < slides.length && animateOf(slides[i]) === currGroup; i++) {
      slides[i].animate = nextGroup;
    }
  } else {
    delete curr.animate;
  }
  if (!prevPrevSame) delete prev.animate;
  return { changed: true, group: animateOf(curr) };
}

export function layoutOf(slide) {
  if (slide.kind === 'divider') return 'stack';
  return LAYOUTS.includes(slide.layout) ? slide.layout : 'stack';
}

// Hidden text stays in the data (and in the markup, visually hidden) for canvas labels and screen readers.
export function textHidden(slide) {
  if (slide.kind === 'divider') return false;
  return slide.hideText === true || TEXTLESS_LAYOUTS.includes(layoutOf(slide));
}

// --- deck typography: headingFont/Style, subFont/Style, bodyFont/Style --------------------------------------
// Optional deck-wide font face and weight, size (px), tracking (em) and leading per text role. deck.py validates
// the same ranges; build.py heading_style_vars()/sub_style_vars()/body_style_vars() mirror the CSS emission.
// Only validated numbers reach CSS.
export const HEADING_STYLE_RANGES = { weight: [100, 900], size: [36, 110], tracking: [-0.06, 0.06], leading: [0.85, 1.5] };
export const SUB_STYLE_RANGES = { weight: [100, 900], size: [14, 72], tracking: [-0.06, 0.08], leading: [0.95, 1.9] };
export const BODY_STYLE_RANGES = { weight: [100, 900], size: [14, 56], tracking: [-0.06, 0.08], leading: [0.95, 1.9] };

// Each face's real weights (null: a variable axis) and the defaults css/talk.css gives it.
export const HEADING_FACES = {
  allo: { weights: null, weightRange: [300, 900], weight: 650, size: 60, tracking: -0.012, leading: 1.08 },
  lyon: { weights: [[400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [900, 'Black']], weight: 400, size: 60, tracking: -0.02, leading: 1.05 },
  family: { weights: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [700, 'Bold'], [800, 'Heavy'], [900, 'Black']], weight: 400, size: 60, tracking: -0.02, leading: 1.06 },
};

export const SUB_FACES = {
  allo: { weights: null, weightRange: [200, 900], weight: 400, size: 24, tracking: 0, leading: 1.38 },
  lyon: { weights: [[400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [900, 'Black']], weight: 400, size: 24, tracking: 0, leading: 1.42 },
  family: { weights: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [700, 'Bold'], [800, 'Heavy'], [900, 'Black']], weight: 400, size: 24, tracking: 0, leading: 1.42 },
};

export const BODY_FACES = {
  allo: { weights: null, weightRange: [200, 900], weight: 400, size: 24, tracking: 0, leading: 1.38 },
  lyon: { weights: [[400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [900, 'Black']], weight: 400, size: 24, tracking: 0, leading: 1.42 },
  family: { weights: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [700, 'Bold'], [800, 'Heavy'], [900, 'Black']], weight: 400, size: 24, tracking: 0, leading: 1.42 },
};

export const DECK_TYPE_ROLES = {
  heading: { fontKey: 'headingFont', styleKey: 'headingStyle', ranges: HEADING_STYLE_RANGES, faces: HEADING_FACES },
  sub: { fontKey: 'subFont', styleKey: 'subStyle', ranges: SUB_STYLE_RANGES, faces: SUB_FACES },
  body: { fontKey: 'bodyFont', styleKey: 'bodyStyle', ranges: BODY_STYLE_RANGES, faces: BODY_FACES },
};

const roleSpec = (role) => DECK_TYPE_ROLES[role] || DECK_TYPE_ROLES.heading;
const validRoleValue = (ranges, key, v) => inRange(v, ranges[key]) && (key !== 'weight' || Number.isInteger(v));

export function roleFontOf(deck, role) {
  const { fontKey } = roleSpec(role);
  return HEADING_FONTS.includes(deck?.[fontKey]) ? deck[fontKey] : 'allo';
}

export const headingFontOf = (deck) => roleFontOf(deck, 'heading');
export const subFontOf = (deck) => roleFontOf(deck, 'sub');
export const bodyFontOf = (deck) => roleFontOf(deck, 'body');

// The valid part of a deck typography style object, keys in a fixed order.
export function roleStyleOf(deck, role) {
  const { styleKey, ranges } = roleSpec(role);
  const st = deck?.[styleKey] && typeof deck[styleKey] === 'object' ? deck[styleKey] : {};
  const out = {};
  for (const key of Object.keys(ranges)) if (validRoleValue(ranges, key, st[key])) out[key] = st[key];
  return out;
}

export const headingStyleOf = (deck) => roleStyleOf(deck, 'heading');
export const subStyleOf = (deck) => roleStyleOf(deck, 'sub');
export const bodyStyleOf = (deck) => roleStyleOf(deck, 'body');

// Custom properties for .reveal (or the editor's #app), in a fixed order.
export function headingStyleVars(deck) {
  const hs = headingStyleOf(deck);
  const out = [];
  if ('weight' in hs) out.push(['--heading-weight', cssNumber(hs.weight, 0)]);
  if ('size' in hs) out.push(['--heading-content-size', `${cssNumber(hs.size)}px`]);
  if ('tracking' in hs) out.push(['--heading-tracking', `${cssNumber(hs.tracking, 3)}em`]);
  if ('leading' in hs) {
    const leading = cssNumber(hs.leading, 3);
    out.push(['--heading-content-leading', leading], ['--heading-title-leading', leading]);
  }
  return out;
}

export function subStyleVars(deck) {
  const ss = subStyleOf(deck);
  const out = [];
  if ('weight' in ss) {
    const weight = cssNumber(ss.weight, 0);
    out.push(['--sub-weight', weight], ['--byline-weight', weight]);
  }
  if ('size' in ss) out.push(['--sub-size', `${cssNumber(ss.size)}px`]);
  if ('tracking' in ss) out.push(['--sub-tracking', `${cssNumber(ss.tracking, 3)}em`]);
  if ('leading' in ss) out.push(['--sub-leading', cssNumber(ss.leading, 3)]);
  return out;
}

export function bodyStyleVars(deck) {
  const bs = bodyStyleOf(deck);
  const out = [];
  if ('weight' in bs) out.push(['--body-weight', cssNumber(bs.weight, 0)]);
  if ('size' in bs) out.push(['--body-size', `${cssNumber(bs.size)}px`]);
  if ('tracking' in bs) out.push(['--body-tracking', `${cssNumber(bs.tracking, 3)}em`]);
  if ('leading' in bs) out.push(['--body-leading', cssNumber(bs.leading, 3)]);
  return out;
}

export function deckTypeVars(deck) {
  return [...headingStyleVars(deck), ...subStyleVars(deck), ...bodyStyleVars(deck)];
}

// The weight a face can actually show: a discrete face takes its nearest real weight (the lighter on a tie);
// Allo clamps to its axis and rounds to 10.
export function fitRoleWeight(role, font, weight) {
  const { faces } = roleSpec(role);
  const face = faces[font] || faces.allo;
  if (!face.weights) return Math.min(face.weightRange[1], Math.max(face.weightRange[0], Math.round(weight / 10) * 10));
  let best = face.weights[0][0];
  for (const [w] of face.weights) if (Math.abs(w - weight) < Math.abs(best - weight)) best = w;
  return best;
}

export const fitHeadingWeight = (font, weight) => fitRoleWeight('heading', font, weight);
export const fitSubWeight = (font, weight) => fitRoleWeight('sub', font, weight);
export const fitBodyWeight = (font, weight) => fitRoleWeight('body', font, weight);

// Set or clear a role's style keys on a deck in place, for `font`. null removes a key, as does a value equal to the
// face's default; numbers are clamped and rounded (weight fitted to the face). An empty object is removed.
export function patchRoleStyle(deck, role, patch, font = roleFontOf(deck, role)) {
  const { styleKey, ranges, faces } = roleSpec(role);
  const face = faces[font] || faces.allo;
  const st = { ...roleStyleOf(deck, role) };
  for (const [key, raw] of Object.entries(patch)) {
    if (!ranges[key]) continue;
    const value = raw == null || raw === '' ? null : Number(raw);
    if (value == null || !Number.isFinite(value)) { delete st[key]; continue; }
    const [lo, hi] = ranges[key];
    const places = { weight: 0, size: 1, tracking: 3, leading: 3 }[key];
    const f = 10 ** places;
    let v = Math.floor(Math.min(hi, Math.max(lo, value)) * f + 0.5) / f + 0;
    if (key === 'weight') v = fitRoleWeight(role, font, v);
    if (v === face[key]) delete st[key];
    else st[key] = v;
  }
  if (Object.keys(st).length) deck[styleKey] = st;
  else delete deck[styleKey];
}

export const patchHeadingStyle = (deck, patch, font = headingFontOf(deck)) => patchRoleStyle(deck, 'heading', patch, font);
export const patchSubStyle = (deck, patch, font = subFontOf(deck)) => patchRoleStyle(deck, 'sub', patch, font);
export const patchBodyStyle = (deck, patch, font = bodyFontOf(deck)) => patchRoleStyle(deck, 'body', patch, font);

// Switch a role's face, keeping its style where the new face can show it: an unavailable weight moves to the nearest
// real one, and values that match the new face's defaults are dropped.
export function setRoleFace(deck, role, font) {
  const { fontKey, styleKey } = roleSpec(role);
  const style = roleStyleOf(deck, role);
  if (font === 'allo') delete deck[fontKey];
  else deck[fontKey] = font;
  delete deck[styleKey];
  patchRoleStyle(deck, role, style, font);
}

export const setHeadingFace = (deck, font) => setRoleFace(deck, 'heading', font);
export const setSubFace = (deck, font) => setRoleFace(deck, 'sub', font);
export const setBodyFace = (deck, font) => setRoleFace(deck, 'body', font);
export const SLIDE_H = 720;

// Headings stay plain text in the deck. Single asterisks mark lighter emphasis
// and ==phrase== marks inline accent colour; HTML is always escaped.
export function headingMarkup(text) {
  const source = String(text || '');
  let out = '';
  let cursor = 0;
  for (const match of source.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)|==([^=\n]+)==/g)) {
    if (match.index > cursor) out += escapeHtml(source.slice(cursor, match.index));
    if (match[1] !== undefined) out += `<span class="heading-em">${escapeHtml(match[1])}</span>`;
    else out += `<span class="body-accent">${escapeHtml(match[2])}</span>`;
    cursor = match.index + match[0].length;
  }
  if (cursor < source.length) out += escapeHtml(source.slice(cursor));
  return out;
}

export function renderHeading(node, text) {
  const source = String(text || '');
  const parts = [];
  let cursor = 0;
  for (const match of source.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)|==([^=\n]+)==/g)) {
    parts.push(source.slice(cursor, match.index));
    const phrase = document.createElement('span');
    phrase.className = match[1] !== undefined ? 'heading-em' : 'body-accent';
    phrase.textContent = match[1] ?? match[2];
    parts.push(phrase);
    cursor = match.index + match[0].length;
  }
  parts.push(source.slice(cursor));
  node.replaceChildren(...parts);
}

export function subtitleMarkup(text, markShape) {
  const source = String(text || '');
  if (!source.includes('✦')) return escapeHtml(source);
  const shape = inlineMarkShapeOf(markShape);
  const star = `<span class="inline-mark inline-mark-${shape}" aria-hidden="true">${inlineMarkMarkup(shape)}</span>`;
  return source.split('✦').map(escapeHtml).join(star);
}

// Subtitles stay plain text; any ✦ renders as a crisp inline jig star distinct from the slide's own mark.
export function renderSubtitle(node, text, markShape) {
  const source = String(text || '');
  if (!source.includes('✦')) {
    node.textContent = source;
    return;
  }
  const shape = inlineMarkShapeOf(markShape);
  const svg = inlineMarkMarkup(shape);
  const parts = [];
  const pieces = source.split('✦');
  pieces.forEach((piece, i) => {
    if (i) {
      const star = document.createElement('span');
      star.className = `inline-mark inline-mark-${shape}`;
      star.setAttribute('aria-hidden', 'true');
      star.insertAdjacentHTML('afterbegin', svg);
      parts.push(star);
    }
    if (piece) parts.push(piece);
  });
  node.replaceChildren(...parts);
}

// A divider's kicker: an authored number sits top left (is-number), authored words sit under the title (is-text),
// and with no subtitle the automatic section number is kept in the markup but not shown (is-auto).
// Mirrors divider_kicker_class() in build.py.
export function dividerKickerClass(sub) {
  const text = String(sub || '').trim();
  if (!text) return 'is-auto';
  return /^\d+$/.test(text) ? 'is-number' : 'is-text';
}

// Section numbers for dividers: the nth divider in deck order is section n.
export function dividerNumbers(slides) {
  const nums = new Map();
  let n = 0;
  for (const s of slides) if (s.kind === 'divider') nums.set(s.id, ++n);
  return nums;
}

// slot '' is the main media; slot '2' is the second one used by the two-up layout.
export function mediaTypeOf(slide, slot = '') {
  const src = slide[`mediaSrc${slot}`];
  if (!src) return null;
  const type = slide[`mediaType${slot}`];
  if (type === 'image' || type === 'video') return type;
  return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src) ? 'video' : 'image';
}

export function hasMedia(slide) {
  if (slide.kind === 'divider') return false;
  return layoutOf(slide) === 'two-up' || Boolean(slide.media || slide.mediaSrc || slide.html);
}

// Section classes after k-<kind> (and divider): composition, hidden text, media. build.py emits the same.
export function layoutClasses(slide) {
  if (slide.kind === 'divider') return [];
  return [`layout-${layoutOf(slide)}`, textHidden(slide) && 'text-hidden', hasMedia(slide) && 'has-media'].filter(Boolean);
}

// --- fine tuning: slide.style and slide.boxes ---------------------------------------------------------------
// Optional per-slide sizes, alignment and media fit (style), and per-element offsets, widths and scale (boxes).
// deck.py validates the same ranges; build.py style_vars(), style_classes() and box_vars() mirror these.
// Only validated numbers reach CSS, formatted by cssNumber(); strings are never interpolated.

export const STYLE_NUMBERS = { titleSize: [28, 160], subSize: [14, 72], bodySize: [14, 56], splitRatio: [25, 75], mediaPad: [0, 120], bodyOpacity: [20, 100], copyOpacity: [20, 100], bulletSize: [40, 100] };
export const STYLE_CHOICES = {
  align: ['left', 'center', 'right'],
  bodyAlign: ['left', 'center', 'right'],
  valign: ['top', 'center', 'bottom'],
  mediaFit: ['contain', 'cover'],
  titleFont: HEADING_FONTS,
  bodyFont: HEADING_FONTS,
  markShape: THEME_SHAPES,
  smallMarkColor: PALETTE_SLOTS,
  labelColor: PALETTE_SLOTS,
  bodyColor: PALETTE_SLOTS,
  mark: ['none'],
  mediaStyle: ['framed'],
  mediaEdge: ['bleed'],
};
export const STYLE_HEX = ['mediaBg'];
export const BOX_KEYS = ['title', 'sub', 'body', 'media', 'media2', 'mark'];
export const BOX_RANGES = { x: [-1280, 1280], y: [-720, 720], w: [120, 1280], scale: [0.25, 2.5] };
const SPLITS = ['split-right', 'split-left'];
const STRICT_HEX = /^#[0-9a-f]{6}$/i;

export const isHexColor = (v) => typeof v === 'string' && STRICT_HEX.test(v);
export const isMediaBg = (v) => isHexColor(v) || (typeof v === 'string' && PALETTE_SLOTS.includes(v.toLowerCase()));
export const slotCss = (slot) => (slot === 'a3' ? 'var(--theme-a3-fill, var(--theme-a3))' : `var(--theme-${slot})`);
export const mediaBgCss = (v) => {
  const lower = v.toLowerCase();
  if (PALETTE_SLOTS.includes(lower)) return slotCss(lower);
  return lower;
};
export const isSplitPanel = (slide) => Boolean(slide && slide.kind !== 'divider' && SPLITS.includes(layoutOf(slide)) && isMediaBg(slide.style?.mediaBg));

export const inRange = (v, [lo, hi]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

// Round half up to `places` decimals, without negative zero. build.py css_number() does the same arithmetic.
export function cssNumber(v, places = 1) {
  const f = 10 ** places;
  return String(Math.floor(v * f + 0.5) / f + 0);
}

// Section custom properties, in a fixed order. Dividers take title size plus per-slide semantic colour slots.
export function styleVars(slide) {
  const st = slide.style && typeof slide.style === 'object' ? slide.style : {};
  const out = [];
  const num = (key, prop, unit) => { if (inRange(st[key], STYLE_NUMBERS[key])) out.push([prop, cssNumber(st[key]) + unit]); };
  num('titleSize', '--slide-title-size', 'px');
  num('subSize', '--slide-sub-size', 'px');
  if (STYLE_CHOICES.smallMarkColor.includes(st.smallMarkColor)) out.push(['--slide-small-mark', slotCss(st.smallMarkColor)]);
  if (STYLE_CHOICES.labelColor.includes(st.labelColor)) out.push(['--slide-label', slotCss(st.labelColor)]);
  if (slide.kind === 'divider') return out;
  num('bodySize', '--slide-body-size', 'px');
  if (STYLE_CHOICES.bodyColor.includes(st.bodyColor)) out.push(['--slide-body', slotCss(st.bodyColor)]);
  if (inRange(st.bodyOpacity, STYLE_NUMBERS.bodyOpacity)) out.push(['--slide-body-opacity', cssNumber(st.bodyOpacity / 100, 2)]);
  if (inRange(st.copyOpacity, STYLE_NUMBERS.copyOpacity)) out.push(['--slide-copy-opacity', cssNumber(st.copyOpacity / 100, 2)]);
  if (inRange(st.bulletSize, STYLE_NUMBERS.bulletSize)) out.push(['--slide-bullet-size', cssNumber(st.bulletSize / 100, 2) + 'em']);
  if (SPLITS.includes(layoutOf(slide))) {
    num('splitRatio', '--slide-split', '%');
    if (isMediaBg(st.mediaBg)) out.push(['--slide-media-bg', mediaBgCss(st.mediaBg)]);
  }
  if (hasMedia(slide)) num('mediaPad', '--slide-media-pad', 'px');
  return out;
}

// Section classes for alignment, media fit and split-half panel, after the layout classes.
export function styleClasses(slide) {
  if (slide.kind === 'divider' || !slide.style || typeof slide.style !== 'object') return [];
  const st = slide.style;
  const pick = (key, prefix) => (STYLE_CHOICES[key].includes(st[key]) ? `${prefix}-${st[key]}` : null);
  return [
    pick('align', 'align'),
    pick('bodyAlign', 'body-align'),
    pick('valign', 'valign'),
    hasMedia(slide) && pick('mediaFit', 'fit'),
    hasMedia(slide) && pick('mediaStyle', 'media'),
    SPLITS.includes(layoutOf(slide)) && hasMedia(slide) && pick('mediaEdge', 'media'),
    isSplitPanel(slide) && 'has-media-bg',
  ].filter(Boolean);
}

// Section data attributes for per-slide font overrides. Dividers only take titleFont.
export function styleAttrs(slide) {
  if (!slide.style || typeof slide.style !== 'object') return [];
  const st = slide.style;
  const out = [];
  if (STYLE_CHOICES.titleFont.includes(st.titleFont)) out.push(['data-title-font', st.titleFont]);
  if (slide.kind !== 'divider' && STYLE_CHOICES.bodyFont.includes(st.bodyFont)) out.push(['data-body-font', st.bodyFont]);
  return out;
}

// The valid part of one element's box, or null.
export function boxOf(slide, key) {
  const box = slide.boxes && typeof slide.boxes === 'object' ? slide.boxes[key] : null;
  if (!box || typeof box !== 'object') return null;
  const out = {};
  for (const prop of Object.keys(BOX_RANGES)) if (inRange(box[prop], BOX_RANGES[prop])) out[prop] = box[prop];
  return Object.keys(out).length ? out : null;
}

// Element custom properties and classes for a box: offsets and width in px, scale to two decimals.
export function boxVars(slide, key) {
  const box = boxOf(slide, key);
  if (!box) return [];
  const out = [];
  if ('x' in box) out.push(['--box-x', `${cssNumber(box.x)}px`]);
  if ('y' in box) out.push(['--box-y', `${cssNumber(box.y)}px`]);
  if ('w' in box) out.push(['--box-w', `${cssNumber(box.w)}px`]);
  if ('scale' in box) out.push(['--box-scale', cssNumber(box.scale, 2)]);
  return out;
}

export function boxClasses(slide, key) {
  const box = boxOf(slide, key);
  if (!box) return [];
  return ['has-box', 'w' in box && 'box-w'].filter(Boolean);
}

function applyBox(node, slide, key) {
  if (!node) return node;
  const classes = boxClasses(slide, key);
  if (!classes.length) return node;
  node.classList.add(...classes);
  for (const [prop, value] of boxVars(slide, key)) node.style.setProperty(prop, value);
  return node;
}

// Attach box classes and CSS custom properties to .theme-mark inside trusted decor HTML when boxes.mark is set.
export function applyMarkBox(decorHtml, slide) {
  if (!decorHtml) return decorHtml;
  const classes = boxClasses(slide, 'mark');
  if (!classes.length) return decorHtml;
  const cls = classes.join(' ');
  const style = boxVars(slide, 'mark').map(([k, v]) => `${k}: ${v};`).join(' ');
  return decorHtml.replace(/(<svg\s+class="theme-mark[^"]*)(")/, `$1 ${cls}$2 style="${style}"`);
}

// --- colour -----------------------------------------------------------------

export function isValidColor(color) {
  return Boolean(color) && typeof CSS !== 'undefined' && CSS.supports('color', color);
}

// The slide's own colour when it has a usable custom one; otherwise its theme role's ground. The old white and
// teal defaults count as no custom colour.
export function backgroundOf(slide) {
  const theme = themeOf(slide, KINDS.includes(slide.kind) ? slide.kind : 'text');
  return theme.custom && isValidColor(theme.background) ? theme.background : activeTheme().roles[theme.role].bg;
}

export const isDark = (color) => runtime.isDark(color);

// Custom HTML renders in a sandboxed iframe; it cannot script or restyle the editor.

// --- body text ----------------------------------------------------------------
// Body is plain text: blank lines split paragraphs, lines starting "- " or "1. " are lists.

const CARD_SEP = / — | – |: /;
const INLINE_RICH_RE = /==([^=\n]+)==|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)/g;

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function stripOuterBold(text) {
  const m = /^\*\*([^*\n]+)\*\*$/.exec(text.trim());
  return m ? m[1].trim() : text.trim();
}

// Split a card bullet on the first em dash, en dash, colon separator, or leading **bold** lead-in.
// Mirrors split_card_item() in build.py.
export function splitCardItem(text) {
  const m = CARD_SEP.exec(text);
  if (m) {
    const title = stripOuterBold(text.slice(0, m.index));
    const desc = text.slice(m.index + m[0].length).trim();
    if (title && desc) return [title, desc];
  }
  const boldLead = /^\*\*([^*\n]+)\*\*\s+(.+)$/.exec(text.trim());
  if (boldLead) {
    const title = boldLead[1].trim();
    const desc = boldLead[2].trim();
    if (title && desc) return [title, desc];
  }
  return [stripOuterBold(text), null];
}

function inlineRichMarkup(text) {
  const source = String(text || '');
  let out = '';
  let cursor = 0;
  for (const match of source.matchAll(INLINE_RICH_RE)) {
    if (match.index > cursor) out += escapeHtml(source.slice(cursor, match.index));
    if (match[1] !== undefined) out += `<span class="body-accent">${escapeHtml(match[1])}</span>`;
    else if (match[2] !== undefined) out += `<strong>${escapeHtml(match[2])}</strong>`;
    else out += `<em>${escapeHtml(match[3])}</em>`;
    cursor = match.index + match[0].length;
  }
  if (cursor < source.length) out += escapeHtml(source.slice(cursor));
  return out;
}

function appendInlineAccent(parent, text) {
  let cursor = 0;
  for (const match of String(text).matchAll(INLINE_RICH_RE)) {
    if (match.index > cursor) parent.append(text.slice(cursor, match.index));
    if (match[1] !== undefined) {
      const span = document.createElement('span');
      span.className = 'body-accent';
      span.textContent = match[1];
      parent.append(span);
    } else if (match[2] !== undefined) {
      const strong = document.createElement('strong');
      strong.textContent = match[2];
      parent.append(strong);
    } else {
      const em = document.createElement('em');
      em.textContent = match[3];
      parent.append(em);
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parent.append(text.slice(cursor));
}

function bodyBlocksMarkup(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/);
  let out = '';
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      out += '<ul>' + lines.map((l) => `<li>${inlineRichMarkup(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('') + '</ul>';
    } else if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
      out += '<ol>' + lines.map((l) => `<li>${inlineRichMarkup(l.replace(/^\s*\d+\.\s+/, ''))}</li>`).join('') + '</ol>';
    } else {
      out += '<p>' + lines.map(inlineRichMarkup).join('<br>') + '</p>';
    }
  }
  return out;
}

export function bodyInlineMarkup(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/);
  const parts = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (lines.length) parts.push(lines.map(inlineRichMarkup).join('<br>'));
  }
  return parts.join('<br><br>');
}

export function splitBodyItems(text) {
  const clean = String(text || '').replace(/\r/g, '').trim();
  if (!clean) return [];
  if (/^\s*---\s*$/m.test(clean)) {
    return clean.split(/\n\s*---\s*\n/).map((part) => part.trim()).filter(Boolean);
  }
  const lines = clean.split('\n').filter((l) => l.trim() !== '');
  if (lines.length && lines.every((l) => /^\s*(?:\d+\.|[-*])\s+/.test(l))) {
    return lines.map((l) => l.replace(/^\s*(?:\d+\.|[-*])\s+/, '').trim());
  }
  return clean.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
}

export function renderBody(text, { cards = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'body';
  const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    const isBulleted = lines.every((l) => /^\s*[-*]\s+/.test(l));
    const isNumbered = !isBulleted && lines.every((l) => /^\s*\d+\.\s+/.test(l));
    if (isBulleted || isNumbered) {
      const list = document.createElement(isNumbered && !cards ? 'ol' : 'ul');
      if (cards) {
        list.dataset.cards = String(lines.length);
        if (isNumbered) list.className = 'is-numbered';
      }
      lines.forEach((l, idx) => {
        const li = document.createElement('li');
        const numMatch = isNumbered ? /^\s*(\d+)\.\s+/.exec(l) : null;
        const raw = isNumbered ? l.replace(/^\s*\d+\.\s+/, '') : l.replace(/^\s*[-*]\s+/, '');
        if (cards) {
          if (isNumbered) {
            const num = document.createElement('span');
            num.className = 'card-num';
            num.textContent = String(Number(numMatch?.[1] || idx + 1)).padStart(2, '0');
            li.append(num);
          }
          const [title, desc] = splitCardItem(raw);
          const titleEl = document.createElement('span');
          titleEl.className = 'card-title';
          appendInlineAccent(titleEl, title);
          li.append(titleEl);
          if (desc) {
            const descEl = document.createElement('span');
            descEl.className = 'card-desc';
            appendInlineAccent(descEl, desc);
            li.append(descEl);
          }
        } else {
          appendInlineAccent(li, raw);
        }
        list.append(li);
      });
      wrap.append(list);
    } else {
      const p = document.createElement('p');
      lines.forEach((l, i) => { if (i) p.append(document.createElement('br')); appendInlineAccent(p, l); });
      wrap.append(p);
    }
  }
  wrap.dataset.plain = String(!/^\s*(?:[-*]|\d+\.)\s+/m.test(text));
  return wrap;
}

// --- curated diagrams ------------------------------------------------------------------
// Repo diagrams (assets/diagrams/<name>.svg) are inlined so their var(--diag-*) colours and --font-slide follow
// the deck theme live. Only that exact path shape is trusted; any other SVG (an upload, a remote URL) stays an
// <img>, where it cannot script or read the page. build.py is_diagram_svg() and inline_diagram() mirror this.
export const DIAGRAM_SVG = /^assets\/diagrams\/[a-z0-9-]+\.svg$/;
export const isDiagramSvg = (src) => typeof src === 'string' && DIAGRAM_SVG.test(src);

// src -> { svg: sanitised <svg> to clone, or null while loading or after a failure; load: the in-flight promise }.
const diagramCache = new Map();

// Parse and defensively clean a curated SVG: no scripts, foreign content, event handlers or external links.
function sanitiseDiagram(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.localName !== 'svg' || doc.querySelector('parsererror')) return null;
  for (const el of svg.querySelectorAll('script, foreignObject, iframe, object, embed')) el.remove();
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const { name, value } of [...el.attributes]) {
      const link = /(^|:)href$/i.test(name) && !/^(#|data:image\/(png|jpe?g|gif|webp);)/i.test(value.trim());
      if (/^on/i.test(name) || link) el.removeAttribute(name);
    }
  }
  return document.importNode(svg, true);
}

function loadDiagram(src) {
  let entry = diagramCache.get(src);
  if (!entry) {
    entry = { svg: null, load: null };
    entry.load = fetch(src)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${src}: ${r.status}`))))
      .then((text) => { entry.svg = sanitiseDiagram(text); return entry.svg; })
      .catch(() => { diagramCache.delete(src); return null; });
    diagramCache.set(src, entry);
  }
  return entry.load;
}

// A fresh copy of a cached diagram for one frame. With a slide label the frame carries the accessible name.
function inlineDiagram(svg, label) {
  const copy = svg.cloneNode(true);
  copy.classList.add('diagram-inline');
  if (label) copy.setAttribute('aria-hidden', 'true');
  return copy;
}

// Swap a frame's placeholder <img> for the inline diagram once it has loaded. Without DOMParser (tests' tiny DOM)
// or on failure the <img> stays, which still shows the Walnut fallbacks.
function mountDiagram(frame, img, src, label) {
  if (typeof DOMParser === 'undefined' || typeof fetch !== 'function') return;
  loadDiagram(src).then((svg) => {
    if (!svg || img.parentNode !== frame) return;
    img.replaceWith(inlineDiagram(svg, label));
    const section = frame.closest('section');
    if (section?.isConnected) settleMarks(section);
  });
}

// --- media -------------------------------------------------------------------------
// One media slot: custom HTML (main slot only; it wins over media), an image or video, or a labelled placeholder.
// With `always`, an empty slot still renders a placeholder (two-up keeps both halves visible).
// Safe ported slide scenes (<div class="ft-slide"...>...</div> with no scripts, styles, embeds, or event handlers)
// render inline so live theme tokens, fonts, Reveal auto-animate, and fragments work; all other HTML stays in a
// sandboxed iframe. Mirrors is_inline_scene() in build.py.
const INLINE_SCENE_START = /^<div\s+class="ft-slide(?:\s[^"]*)?"/;
const INLINE_SCENE_END = /<\/div>\s*$/;
const INLINE_SCENE_FORBIDDEN = /<(?:script|style|iframe|object|embed|link|meta|base|form|foreignobject)\b|\son[a-z]+\s*=|\bsrcdoc\s*=|(?:javascript|vbscript):|data:text\/html/i;

export function isInlineScene(html) {
  if (typeof html !== 'string') return false;
  const trimmed = html.trim();
  return INLINE_SCENE_START.test(trimmed) && INLINE_SCENE_END.test(trimmed) && !INLINE_SCENE_FORBIDDEN.test(trimmed);
}

export function isSlottedScene(html) {
  return isInlineScene(html) && /\bdata-slot="/.test(html);
}

export function slottedDefaultSize(slide, attr) {
  if (!isSlottedScene(slide?.html)) return null;
  const m = slide.html.match(new RegExp(`\\bdata-default-${attr}-size="(\\d+(?:\\.\\d+)?)"`));
  return m ? Number(m[1]) : null;
}

const SLOT_OPEN_RE = /<(h[1-6]|p|div|span)\b([^>]*\bdata-slot="([^"]+)"[^>]*)>/gi;
const SLOT_BOX_KEYS = ['title', 'sub', 'body'];

// Add slide.boxes[key] (position, width, scale) to a slotted element's opening tag: the box classes join its class
// attribute and the --box-* properties go after its inline style, so the shared .has-box rules move it.
// Mirrors slot_box_tag() in build.py.
export function slotBoxTag(openTag, slide, key) {
  const classes = slide ? boxClasses(slide, key) : [];
  if (!classes.length) return openTag;
  const cls = classes.join(' ');
  const vars = boxVars(slide, key).map(([k, v]) => `${k}: ${v}`).join('; ');
  let tag = openTag;
  tag = /\sclass="/.test(tag)
    ? tag.replace(/(\s)class="([^"]*)"/, (m, sp, c) => `${sp}class="${c.trim() ? `${c.trim()} ` : ''}${cls}"`)
    : tag.replace(/>$/, ` class="${cls}">`);
  tag = /\sstyle="/.test(tag)
    ? tag.replace(/(\s)style="([^"]*)"/, (m, sp, st) => `${sp}style="${st.trim() ? `${st.trim().replace(/;$/, '')}; ` : ''}${vars}"`)
    : tag.replace(/>$/, ` style="${vars}">`);
  return tag;
}

// Hydrate data-slot="title|title-item|sub|sub-item|body|body-item|body-item-title|body-item-desc" elements inside a safe inline .ft-slide
// scene from slide.title/sub/body while preserving all element attributes (including data-id Magic Move keys).
// Mirrors hydrate_slotted_scene() in build.py.
export function hydrateSlottedScene(html, slide, markShape) {
  const source = String(html || '').trim();
  if (!isSlottedScene(source)) return source;
  const bodyItems = splitBodyItems(slide?.body || '');
  const titleItems = String(slide?.title || '').split(/\s+\/\s+|\s*\|\s*|\n+/).map((s) => s.trim()).filter(Boolean);
  const subItems = String(slide?.sub || '').split(/\s*\|\s*|\n+/).map((s) => s.trim()).filter(Boolean);
  const boxed = new Set();
  let out = '';
  let pos = 0;
  SLOT_OPEN_RE.lastIndex = 0;
  let match;
  while ((match = SLOT_OPEN_RE.exec(source)) !== null) {
    if (match.index < pos) continue;
    const tag = match[1].toLowerCase();
    const attrs = match[2];
    const slot = match[3];
    const openEnd = match.index + match[0].length;
    const tagRe = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    tagRe.lastIndex = openEnd;
    let depth = 1;
    let closeMatch = null;
    let step;
    while ((step = tagRe.exec(source)) !== null) {
      if (step[1] === '/') depth -= 1;
      else depth += 1;
      if (depth === 0) { closeMatch = step; break; }
    }
    if (!closeMatch) break;
    out += source.slice(pos, match.index);
    if (SLOT_BOX_KEYS.includes(slot) && !boxed.has(slot)) {
      boxed.add(slot);
      out += slotBoxTag(match[0], slide, slot);
    } else out += match[0];
    const idxMatch = /\bdata-item-index="(\d+)"/.exec(attrs);
    const idx = idxMatch ? Number(idxMatch[1]) : 0;
    const inlineTag = tag === 'p' || tag === 'span';
    let inner = null;
    if (slot === 'title') inner = headingMarkup(slide?.title || '');
    else if (slot === 'title-item') inner = headingMarkup(titleItems[idx] ?? '');
    else if (slot === 'sub') inner = subtitleMarkup(slide?.sub || '', markShape);
    else if (slot === 'sub-item') inner = subtitleMarkup(subItems[idx] ?? '', markShape);
    else if (slot === 'body') inner = inlineTag ? bodyInlineMarkup(slide?.body || '') : bodyBlocksMarkup(slide?.body || '');
    else if (slot === 'body-item') inner = inlineTag ? bodyInlineMarkup(bodyItems[idx] ?? '') : bodyBlocksMarkup(bodyItems[idx] ?? '');
    else if (slot === 'body-item-title' || slot === 'body-item-desc') {
      const [itemTitle, itemDesc] = splitCardItem(bodyItems[idx] ?? '');
      inner = bodyInlineMarkup((slot === 'body-item-title' ? itemTitle : itemDesc) || '');
    }
    out += inner !== null ? inner : source.slice(openEnd, closeMatch.index);
    out += closeMatch[0];
    pos = closeMatch.index + closeMatch[0].length;
    SLOT_OPEN_RE.lastIndex = pos;
  }
  out += source.slice(pos);
  return out;
}

// The content a bound slot shows, as hydrateSlottedScene() fills it: `tag` decides inline (p, span) or block body.
// Mirrors slot_markup() in build.py.
export function slotMarkup(slot, idx, tag, slide, markShape) {
  const inlineTag = tag === 'p' || tag === 'span';
  const item = (list) => list[idx] ?? '';
  if (slot === 'title') return headingMarkup(slide?.title || '');
  if (slot === 'title-item') return headingMarkup(item(String(slide?.title || '').split(/\s+\/\s+|\s*\|\s*|\n+/).map((x) => x.trim()).filter(Boolean)));
  if (slot === 'sub') return subtitleMarkup(slide?.sub || '', markShape);
  if (slot === 'sub-item') return subtitleMarkup(item(String(slide?.sub || '').split(/\s*\|\s*|\n+/).map((x) => x.trim()).filter(Boolean)), markShape);
  if (slot === 'body') return inlineTag ? bodyInlineMarkup(slide?.body || '') : bodyBlocksMarkup(slide?.body || '');
  const bodyItem = item(splitBodyItems(slide?.body || ''));
  if (slot === 'body-item') return inlineTag ? bodyInlineMarkup(bodyItem) : bodyBlocksMarkup(bodyItem);
  if (slot === 'body-item-title' || slot === 'body-item-desc') {
    const [itemTitle, itemDesc] = splitCardItem(bodyItem);
    return bodyInlineMarkup((slot === 'body-item-title' ? itemTitle : itemDesc) || '');
  }
  return null;
}

export function mediaSlot(slide, slot, ctx, always, animate = false, markShape = null) {
  if (!slot && slide.html) {
    const custom = document.createElement('div');
    if (isInlineScene(slide.html)) {
      custom.className = 'custom-html ft-inline';
      const markup = isSlottedScene(slide.html) ? hydrateSlottedScene(slide.html, slide, markShape) : slide.html.trim();
      custom.insertAdjacentHTML('beforeend', markup);
      return custom;
    }
    custom.className = 'custom-html';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', '');
    frame.title = slide.media || 'Slide visual';
    frame.srcdoc = '<style>html,body{margin:0;width:100%;height:100%;font-family:system-ui,sans-serif;}*{box-sizing:border-box;}</style>' + slide.html;
    custom.append(frame);
    return custom;
  }
  const src = slide[`mediaSrc${slot}`];
  const label = slide[`media${slot}`];
  const type = mediaTypeOf(slide, slot);
  if (type) {
    const frame = document.createElement('div');
    frame.className = `media-frame ${type}`;
    const mediaId = animate ? `media:${src}` : null;
    if (type === 'video') {
      const v = document.createElement('video');
      v.src = src;
      // Silent loops: muted (attribute and property, so autoplay policy allows play()) and preload auto, since
      // WebKit paints no frame with preload metadata. In present mode Reveal plays [data-autoplay] media when its
      // slide becomes current and pauses it when the slide leaves. Mirrors build.py media_slot_markup().
      v.setAttribute('muted', '');
      v.muted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.preload = 'auto';
      if (ctx.mode === 'present') { v.setAttribute('loop', ''); v.setAttribute('data-autoplay', ''); }
      if (label) v.setAttribute('aria-label', label);
      if (mediaId) v.setAttribute('data-id', mediaId);
      frame.append(v);
    } else {
      const diagram = isDiagramSvg(src);
      if (diagram) {
        frame.classList.add('diagram-svg');
        if (label) { frame.setAttribute('role', 'img'); frame.setAttribute('aria-label', label); }
        if (mediaId) frame.setAttribute('data-id', mediaId);
      }
      const cached = diagram && diagramCache.get(src)?.svg;
      if (cached) frame.append(inlineDiagram(cached, label));
      else {
        const img = document.createElement('img');
        img.src = src;
        img.alt = label || '';
        img.decoding = 'async';
        img.draggable = false;
        if (!diagram && mediaId) img.setAttribute('data-id', mediaId);
        frame.append(img);
        if (diagram) mountDiagram(frame, img, src, label);
      }
    }
    const caption = !slot && typeof slide.mediaCaption === 'string' ? slide.mediaCaption.trim() : '';
    if (caption) {
      // A small label above the media (e.g. a screenshot's URL). Mirrors build.py media_caption().
      const p = document.createElement('p');
      p.className = 'media-caption';
      p.textContent = caption;
      frame.classList.add('has-caption');
      frame.prepend(p);
    }
    return frame;
  }
  if (!label && !always) return null;
  const demo = slide.kind === 'demo';
  const ph = document.createElement('div');
  ph.className = `media ${demo ? 'demo' : 'visual'}${label ? '' : ' is-empty'}`;
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.textContent = demo ? 'Demo video' : 'Visual';
  const text = document.createElement('span');
  text.dataset.field = `media${slot}`;
  text.textContent = label || '';
  ph.append(tag, text);
  return ph;
}

// --- main renderer --------------------------------------------------------------

/**
 * @param {object} slide
 * @param {{ mode: 'canvas'|'present', number?: number }} ctx
 * @returns {HTMLElement} <section>
 */
function applyDecorAnimateIds(decorHtml) {
  return decorHtml
    .replace('<div class="theme-bg"', '<div class="theme-bg" data-id="decor-bg"')
    .replace('<svg class="theme-mark', '<svg data-id="theme-mark" class="theme-mark')
    .replace('<div class="theme-grain is-dark"', '<div class="theme-grain is-dark" data-id="decor-grain-dark"')
    .replace('<div class="theme-grain is-light"', '<div class="theme-grain is-light" data-id="decor-grain-light"');
}

export function renderSection(slide, ctx = { mode: 'canvas' }) {
  const kind = KINDS.includes(slide.kind) ? slide.kind : 'text';
  const s = document.createElement('section');
  const theme = themeOf(slide, kind);
  const flat = { ...slide, kind };
  const animated = isAutoAnimated(flat);
  const group = animateOf(flat);
  const hidden = textHidden(flat);
  const textDataId = (field) => (animated && group && !hidden ? `${group}:${field}` : null);
  s.className = [
    `k-${kind}`,
    kind === 'divider' && 'divider',
    ...layoutClasses(flat),
    ...styleClasses(flat),
    ...theme.classes,
  ].filter(Boolean).join(' ');
  s.dataset.slideId = slide.id;
  s.dataset.themeRole = theme.role;
  s.dataset.backgroundColor = theme.background;
  if (theme.slot) s.dataset.backgroundSlot = theme.slot;
  for (const [attr, value] of styleAttrs(flat)) s.setAttribute(attr, value);
  if (animated) {
    s.setAttribute('data-auto-animate', '');
    s.setAttribute('data-auto-animate-easing', AUTO_ANIMATE_EASING);
    s.setAttribute('data-auto-animate-duration', AUTO_ANIMATE_DURATION);
  }
  if (theme.custom) s.style.setProperty('--slide-bg', theme.background);
  for (const [prop, value] of styleVars(flat)) s.style.setProperty(prop, value);
  // Same trusted, generated markup as build.py: background, marks and grain, under the text.
  // Leaf data-ids keep background/grain rock-solid while letting .theme-mark glide and recolour independently.
  // A tree slide (or the editor's derived tree for the focused slide) draws its nodes; anything else draws its
  // fields exactly as before. Only the editor's canvas addresses nodes (data-node).
  const tree = ctx.tree || (isTreeSlide(slide) ? slide.tree : null);
  const address = Boolean(tree) && ctx.mode === 'canvas';
  const baseDecor = tree ? markDecor(decorMarkup(theme), tree.mark?.style, address) : applyMarkBox(decorMarkup(theme), flat);
  const decor = animated ? applyDecorAnimateIds(baseDecor) : baseDecor;
  s.insertAdjacentHTML('afterbegin', decor);
  runtime.applyCustom(s, activeTheme());

  const el = (tag, cls, field, text, parent = s, dataId = null) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (field) n.dataset.field = field;
    if (dataId) n.setAttribute('data-id', dataId);
    if (text != null) {
      if (field === 'title') renderHeading(n, text);
      else if (field === 'sub' && kind !== 'divider') renderSubtitle(n, text, theme.markShape);
      else n.textContent = text;
    }
    parent.append(n);
    return n;
  };

  if (tree) {
    renderTreeInto(s, tree, { slide, flat, kind, theme, ctx, animated, group, hidden, address });
  } else if (kind === 'divider') {
    // A divider's subtitle is its kicker (the migrated deck stores the section
    // number there); with no subtitle it shows its position among dividers.
    applyBox(el('p', `num ${dividerKickerClass(slide.sub)}`, slide.sub ? 'sub' : null, slide.sub || String(ctx.number ?? ''), s, textDataId('sub')), flat, 'sub');
    applyBox(el('h2', null, 'title', slide.title || '', s, textDataId('title')), flat, 'title');
  } else {
    // Text sits in one wrapper so split and centred compositions can place it as a block.
    const copy = el('div', hidden ? 'slide-copy is-hidden' : 'slide-copy');
    applyBox(el(kind === 'title' ? 'h1' : 'h2', null, 'title', slide.title || '', copy, textDataId('title')), flat, 'title');
    if (slide.sub) applyBox(el('p', 'sub', 'sub', slide.sub, copy, textDataId('sub')), flat, 'sub');
    if (slide.body) {
      const b = renderBody(slide.body, { cards: layoutOf(flat) === 'cards' });
      b.dataset.field = 'body';
      const bodyId = textDataId('body');
      if (bodyId) b.setAttribute('data-id', bodyId);
      copy.append(applyBox(b, flat, 'body'));
    }
    if (layoutOf(flat) === 'two-up') {
      const pair = el('div', 'media-pair');
      pair.append(
        applyBox(mediaSlot(flat, '', ctx, true, animated, theme.markShape), flat, 'media'),
        applyBox(mediaSlot(flat, '2', ctx, true, animated, theme.markShape), flat, 'media2'),
      );
    } else {
      const one = applyBox(mediaSlot(flat, '', ctx, false, animated, theme.markShape), flat, 'media');
      if (one) s.append(one);
    }
  }

  if (ctx.mode === 'present') {
    const notes = document.createElement('aside');
    notes.className = 'notes';
    notes.textContent = slide.notes || '';
    s.append(notes);
  }
  return s;
}
