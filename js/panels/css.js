// CSS panel (collapsed, read-only): the declarations the primary node emits, authored first, then its style, as
// the renderer writes them. Copyable.

import { nodeCss } from '../tree.js';
import { registerPanel, h } from '../element-inspector.js';

/** The CSS text a node's style and authored css produce (classes as a comment, then declarations). */
export function cssText(node) {
  if (!node) return '';
  const css = nodeCss(node.style || {}, { media: node.type === 'media' });
  const lines = [];
  if (css.classes.length) lines.push(`/* class: ${css.classes.join(' ')} */`);
  for (const part of String(node.css || '').split(';').map((d) => d.trim()).filter(Boolean)) lines.push(`${part};`);
  for (const [prop, value] of [...css.vars, ...css.decls]) lines.push(`${prop}: ${value};`);
  if (css.inner.length) {
    lines.push('/* image or video */');
    for (const [prop, value] of css.inner) lines.push(`${prop}: ${value};`);
  }
  return lines.join('\n');
}

registerPanel({
  id: 'css',
  title: 'CSS',
  order: 90,
  open: false,
  applies: (ctx) => ctx.ids.length === 1,
  render(p) {
    const code = h('pre', { class: 'ei-css', tabindex: '0', 'aria-label': 'CSS for this element' });
    const copy = h('button', {
      type: 'button', class: 'ei-action',
      onclick: () => {
        globalThis.navigator?.clipboard?.writeText(code.textContent).then(() => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1200); }, () => {});
      },
    }, 'Copy');
    const body = h('div', { class: 'ei-rows' }, code, h('div', { class: 'ei-foot' }, copy));
    body._code = code;
    return body;
  },
  sync(ctx, body) {
    body._code.textContent = cssText(ctx.primary) || 'No CSS of its own: it inherits everything.';
  },
});
