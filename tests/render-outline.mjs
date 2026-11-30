// Renders slides with js/slides.js renderSection() (present mode) against a tiny DOM and prints an outline of each
// <section> as JSON, for tests/test_deck.py to compare with build.py's markup.
// Usage: node tests/render-outline.mjs '<slides json>' ['<deck.theme json>']
// Theme decoration (generated, already compared in tests/test_theme.py) is left out of the outline.

const attrName = (k) => `data-${String(k).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;

class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.children = [];
    this.props = new Map();
    this.style = {
      setProperty: (k, v) => { this.props.set(k, String(v)); },
      getPropertyValue: (k) => this.props.get(k) || '',
      removeProperty: (k) => { this.props.delete(k); },
    };
    this.dataset = new Proxy({}, {
      set: (_, k, v) => { this.attrs.set(attrName(k), String(v)); return true; },
      get: (_, k) => this.attrs.get(attrName(k)),
    });
  }
  get className() { return this.attrs.get('class') || ''; }
  set className(v) { this.attrs.set('class', String(v)); }
  get classList() {
    const list = () => this.className.split(' ').filter(Boolean);
    return {
      contains: (c) => list().includes(c),
      add: (...c) => { this.className = [...new Set([...list(), ...c])].join(' '); },
      remove: (...c) => { this.className = list().filter((x) => !c.includes(x)).join(' '); },
    };
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  set textContent(v) { this.children = [String(v)]; }
  insertAdjacentHTML(_, html) { this.children.unshift({ raw: html }); }
}
for (const p of ['src', 'alt', 'title', 'srcdoc', 'decoding', 'preload']) {
  Object.defineProperty(El.prototype, p, { set(v) { this.attrs.set(p, String(v)); }, get() { return this.attrs.get(p); } });
}
Object.defineProperty(El.prototype, 'controls', { set(v) { if (v) this.attrs.set('controls', ''); } });
for (const p of ['draggable', 'playsInline', 'muted']) Object.defineProperty(El.prototype, p, { set() {} });
globalThis.document = { createElement: (tag) => new El(tag) };

const { renderSection, dividerNumbers } = await import('../js/slides.js');
const { runtime, setActiveTheme } = await import('../js/theme.js');

// data-field is left out: it marks inline-editable text in the editor and build.py only sets it where needed.
const KEEP = ['class', 'data-slide-id', 'data-theme-role', 'data-background-slot', 'data-title-font', 'data-body-font', 'data-plain', 'data-cards', 'data-auto-animate', 'data-auto-animate-id', 'data-auto-animate-easing', 'data-auto-animate-duration', 'data-id', 'src', 'alt', 'title', 'aria-label', 'role', 'sandbox', 'srcdoc', 'controls'];
// Inline custom properties from slide.style and slide.boxes. Runtime hex theme colours are left out; per-slide
// semantic colour overrides (var(--theme-...)) are kept for JS/Python parity.
const STYLE_PROPS = /^--(slide-(title-size|sub-size|body-size|split|media-pad|media-bg)|box-(x|y|w|scale))$/;
const SLOT_COLOUR_PROPS = /^--slide-(small-mark|label)$/;

function outline(node) {
  if (typeof node === 'string') return node;
  if (node.raw) return null;
  const attrs = Object.fromEntries(KEEP.filter((k) => node.attrs.has(k)).map((k) => [k, node.attrs.get(k)]));
  const style = [...node.props]
    .filter(([k, v]) => STYLE_PROPS.test(k) || (SLOT_COLOUR_PROPS.test(k) && v.startsWith('var(--theme-')))
    .map(([k, v]) => `${k}: ${v};`).join(' ');
  if (style) attrs.style = style;
  const kids = [];
  for (const child of node.children.map(outline)) {
    if (child === null || (typeof child === 'string' && !child.trim())) continue;
    if (typeof child === 'string' && typeof kids.at(-1) === 'string') kids[kids.length - 1] += child;
    else kids.push(child);
  }
  return [node.tagName.toLowerCase(), attrs, kids];
}

const slides = JSON.parse(process.argv[2]);
// Optional deck.theme: render with that colour scheme, as the presenter does.
if (process.argv[3]) setActiveTheme(runtime.resolveDeckTheme(JSON.parse(process.argv[3])));
const nums = dividerNumbers(slides);
console.log(JSON.stringify(slides.map((s) => outline(renderSection(s, { mode: 'present', number: nums.get(s.id) })))));
