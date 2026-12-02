// Slide theme roles for the editor and presenter. theme.py mirrors themeOf() and decorMarkup() for build.py;
// tests/test_theme.py checks that both give the same classes, grounds and decoration markup.
// Data is generated (js/theme-data.js); colours for custom grounds come from js/theme-runtime.js.
import './theme-data.js';
import './theme-runtime.js';

export const THEME = globalThis.DECK_THEME;
export const runtime = globalThis.DeckThemeRuntime;
export const PALETTE_SLOTS = runtime.SLOTS;
export const THEME_ROLES = THEME.roleOrder;
export const THEME_ROLE_LABELS = { title: 'Title', section: 'Section', content: 'Content', diagram: 'Diagram', transition: 'Transition' };
export const THEME_SHAPES = THEME.shapeOrder || ['sawtooth'];
export const THEME_SHAPE_LABELS = { sawtooth: 'Sawtooth', asterisk: 'Asterisk', print: 'Print' };

// The deck's resolved colour scheme (runtime.resolveDeckTheme(deck.theme)); the approved default until a view sets
// one. Every slide rendered after setActiveTheme() takes its grounds and contrast classes from it.
let active = THEME;
export const activeTheme = () => active;
export function setActiveTheme(resolved) { active = resolved || THEME; }

// The old defaults (white, deep teal) were stored on some slides; they now mean "use the role's ground".
export function isLegacyBackground(value) {
  return THEME.legacyBackgrounds.includes(String(value || '').trim().toLowerCase());
}

export function isPaletteSlot(value) {
  return typeof value === 'string' && PALETTE_SLOTS.includes(value.trim().toLowerCase());
}

export function defaultRole(slide, kind = slide.kind) {
  if (kind === 'title') return 'title';
  if (kind === 'divider') return 'section';
  if (kind === 'visual' || kind === 'demo' || slide.html) return 'diagram';
  return 'content';
}

export function roleOf(slide, kind = slide.kind) {
  return THEME_ROLES.includes(slide.themeRole) ? slide.themeRole : defaultRole(slide, kind);
}

// Where the slide's mark goes: the margin layout (intro roles), or a label mark beside the subtitle, beside the
// placeholder tag, or on its own at the label position. Cards slides always place the free label mark inline to
// the left of the headline so slides with or without a subtitle share one crisp header star without duplicates.
function markSpot(slide, kind, role) {
  if (slide.style && typeof slide.style === 'object' && slide.style.mark === 'none') return 'none';
  if (active.roles[role].use === 'layout') return 'margin';
  if (slide.layout === 'cards' && kind !== 'divider') return 'free';
  // Roles with no marks (content, diagram) still show one the author placed by hand (boxes.mark, or tree.mark once
  // the slide is an editor v2 tree).
  if (active.roles[role].use === 'none') {
    const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    const placed = (isObj(slide.boxes) && isObj(slide.boxes.mark)) || (isObj(slide.tree) && isObj(slide.tree.mark));
    return placed && kind !== 'divider' ? 'free' : 'none';
  }
  if (slide.sub && kind !== 'divider') return 'sub';
  if (kind !== 'divider' && !slide.html && !slide.mediaSrc && slide.media) return 'tag';
  return 'free';
}

// Deterministically distribute the jig's star shapes across slides by id, unless slide.style.markShape picks one.
// Mirrors mark_shape_of() in theme.py; sum of code points cycles consecutive numbered ids and lands slide-1-1 on sawtooth.
export function markShapeOf(slide) {
  const custom = slide?.style && typeof slide.style === 'object' ? slide.style.markShape : null;
  if (THEME_SHAPES.includes(custom)) return custom;
  let sum = 0;
  for (const ch of String(slide?.id || '')) sum += ch.codePointAt(0);
  return THEME_SHAPES[sum % THEME_SHAPES.length];
}

// Inline star shape for ✦ in subtitles: always a different star from the slide's corner/label mark.
export function inlineMarkShapeOf(shape) {
  const i = THEME_SHAPES.indexOf(shape);
  if (THEME_SHAPES.length < 2) return THEME_SHAPES[0];
  return THEME_SHAPES[((i < 0 ? 0 : i) + THEME_SHAPES.length - 1) % THEME_SHAPES.length];
}

export function inlineMarkMarkup(shape) {
  return THEME.decor.shapes?.[shape]?.inline || THEME.decor.shapes?.[THEME_SHAPES[0]]?.inline || '';
}

// Pure: no DOM. `background` is the slide's own colour when it has a custom one (or resolved palette slot),
// otherwise the role's ground. A custom colour that isn't valid CSS is fixed up at render time by runtime.applyCustom().
export function themeOf(slide, kind = slide.kind) {
  const role = roleOf(slide, kind);
  const raw = typeof slide.background === 'string' ? slide.background.trim() : '';
  const lower = raw.toLowerCase();
  const slot = PALETTE_SLOTS.includes(lower) ? lower : null;
  const custom = Boolean(slot) || (Boolean(raw) && !isLegacyBackground(raw));
  const r = active.roles[role];
  const background = slot ? (runtime.resolveSlot(slot, active, role) || r.bg) : (custom ? raw : r.bg);
  const spot = markSpot(slide, kind, role);
  const markShape = markShapeOf(slide);
  const classes = ['theme', `role-${role}`, `mark-${spot}`, `mark-shape-${markShape}`, custom ? 'custom-bg' : r.dark ? 'on-dark' : 'on-light'];
  return { role, custom, slot, background, spot, markShape, classes };
}

export function decorMarkup(theme) {
  const shapes = THEME.decor.shapes?.[theme.markShape] || THEME.decor;
  const mark = theme.spot === 'margin' ? shapes.margin : theme.spot === 'free' ? shapes.label : '';
  return `<div class="theme-decor" aria-hidden="true"><div class="theme-bg"></div><div class="theme-marks">${mark}</div><div class="theme-grain is-dark"></div><div class="theme-grain is-light"></div></div>`;
}

const FONT_SPECS = {
  allo: ['650 60px "Allo"', '400 24px "Allo"'],
  lyon: ['400 60px "Lyon Text"', 'italic 400 60px "Lyon Text"', '400 24px "Lyon Text"'],
  family: ['400 60px "Test Family"', 'italic 400 60px "Test Family"', '400 24px "Test Family"'],
};

// Hide marks that touch text, now and again once web fonts (including per-slide overrides) have loaded.
// The section must be in the document.
export function settleMarks(section) {
  runtime.clearMarks(section);
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  if (!fonts) return;
  const rerun = () => { if (section.isConnected) runtime.clearMarks(section); };
  fonts.ready?.then(rerun);
  const titleFont = section.getAttribute?.('data-title-font') ?? section.dataset?.titleFont;
  const bodyFont = section.getAttribute?.('data-body-font') ?? section.dataset?.bodyFont;
  const faces = new Set([titleFont, bodyFont].filter((f) => FONT_SPECS[f]));
  if (faces.size && typeof fonts.load === 'function') {
    const specs = [...faces].flatMap((f) => FONT_SPECS[f]);
    Promise.all(specs.map((spec) => fonts.load(spec))).then(rerun, () => {});
  }
}
