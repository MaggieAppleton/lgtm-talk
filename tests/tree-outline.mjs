// Renders slides with js/slides.js renderSection() against a small DOM and prints each <section> as HTML, for
// tests/test_tree.py to compare with build.py (both are parsed and normalised there).
// Usage: node tests/tree-outline.mjs '<json>' where json is { slides, mode, theme?, convert? }:
//   mode 'legacy'   renders the slides as given (no tree unless a slide has one)
//   mode 'tree'     renders each slide's derived tree (as the editor's focused slide does), present mode
//   mode 'address'  the same in canvas mode, so nodes carry data-node
//   convert: true   materialize() every slide first and print the converted slides as JSON instead
//   derive: true    print deriveTree() of each slide as JSON

const attrName = (k) => `data-${String(k).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const VOID = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'col', 'embed', 'param', 'track', 'base']);

class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.children = [];
    this.props = [];
    this.style = {
      setProperty: (k, v) => {
        const i = this.props.findIndex(([p]) => p === k);
        if (i >= 0) this.props.splice(i, 1);
        this.props.push([k, String(v)]);
      },
      removeProperty: (k) => { this.props = this.props.filter(([p]) => p !== k); },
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
      toggle: (c, on) => { if (on ?? !list().includes(c)) this.classList.add(c); else this.classList.remove(c); },
    };
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  removeAttribute(k) { this.attrs.delete(k); }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  set textContent(v) { this.children = [String(v)]; }
  insertAdjacentHTML(where, html) {
    if (where === 'afterbegin') this.children.unshift({ raw: html });
    else this.children.push({ raw: html });
  }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    let attrs = '';
    for (const [k, v] of this.attrs) if (k !== 'style') attrs += ` ${k}="${escAttr(v)}"`;
    const authored = this.attrs.get('style');
    const style = [authored && authored.trim().replace(/;\s*$/, ''), ...this.props.map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('; ');
    if (style) attrs += ` style="${escAttr(style)}"`;
    const inner = this.children.map((c) => (typeof c === 'string' ? esc(c) : c.raw !== undefined ? c.raw : c.outerHTML)).join('');
    return VOID.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${inner}</${tag}>`;
  }
}
for (const p of ['src', 'alt', 'title', 'srcdoc', 'decoding', 'preload']) {
  Object.defineProperty(El.prototype, p, { set(v) { this.attrs.set(p, String(v)); }, get() { return this.attrs.get(p); } });
}
for (const p of ['draggable', 'playsInline', 'muted', 'spellcheck']) Object.defineProperty(El.prototype, p, { set() {} });
globalThis.document = { createElement: (tag) => new El(tag) };

const { renderSection, dividerNumbers } = await import('../js/slides.js');
const { runtime, setActiveTheme } = await import('../js/theme.js');
const { deriveTree, materialize } = await import('../js/tree.js');

const input = JSON.parse(process.argv[2]);
if (input.theme) setActiveTheme(runtime.resolveDeckTheme(input.theme));
const slides = input.slides;
if (input.convert) {
  console.log(JSON.stringify(slides.map((s) => { const c = structuredClone(s); try { materialize(c); } catch (err) { return { error: err.message }; } return c; })));
} else if (input.derive) {
  console.log(JSON.stringify(slides.map((s) => { try { return deriveTree(s); } catch (err) { return { error: err.message }; } })));
} else {
  const nums = dividerNumbers(slides);
  const out = slides.map((s) => {
    const ctx = { mode: input.mode === 'address' ? 'canvas' : 'present', number: nums.get(s.id) };
    if (input.mode === 'tree' || input.mode === 'address') {
      try { ctx.tree = s.tree || deriveTree(s); } catch (err) { return { error: err.message }; }
    }
    return renderSection(s, ctx).outerHTML;
  });
  console.log(JSON.stringify(out));
}
