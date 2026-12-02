// Draws a slide's element tree into its <section> (between the decor and the notes). Bound nodes reuse the
// renderer's own pieces (headings, subtitles, body, media slots) so a converted slide looks exactly as it did;
// authored scene nodes are rebuilt from their tag, attributes and CSS. build.py render_tree_html() mirrors this.

import { renderHeading, renderSubtitle, renderBody, mediaSlot, dividerKickerClass, slotMarkup, bodyInlineMarkup, layoutOf } from './slides.js';
import { nodeCss, frameAttrs } from './tree.js';
import { escapeAttr } from './html-tree.js';

/** Authored CSS first, then the node's declarations: "a: 1; b: 2". The same text as build.py style_text(). */
export function styleText(css, pairs) {
  const parts = [];
  const authored = String(css || '').trim().replace(/;\s*$/, '').trim();
  if (authored) parts.push(authored);
  for (const [k, v] of pairs) parts.push(`${k}: ${v}`);
  return parts.join('; ');
}

const classWords = (...lists) => lists.flat().filter(Boolean).join(' ');

function address(el, node, env) {
  if (!env.address) return;
  el.setAttribute('data-node', node.id);
  el.setAttribute('data-node-type', node.type);
}

// Classes and declarations onto an element the renderer already built (bound nodes).
function decorate(el, node, css, env) {
  const extra = classWords(String(node.class || '').split(' '), css.classes);
  if (extra) el.classList.add(...extra.split(' '));
  for (const [k, v] of Object.entries(node.attrs || {})) el.setAttribute(k, v);
  for (const [k, v] of [...css.vars, ...css.decls]) el.style.setProperty(k, v);
  address(el, node, env);
  return el;
}

// A new element from a node's own tag, class, attributes and CSS (authored nodes).
function build(tag, node, css, env, baseClasses = []) {
  const el = document.createElement(tag);
  const cls = classWords(baseClasses, String(node.class || '').split(' '), css.classes);
  if (cls) el.setAttribute('class', cls);
  for (const [k, v] of Object.entries(node.attrs || {})) el.setAttribute(k, v);
  const style = styleText(node.css, [...css.vars, ...css.decls]);
  if (style) el.setAttribute('style', style);
  address(el, node, env);
  return el;
}

function svgMarkup(node, css, env) {
  const attrs = [];
  const cls = classWords(String(node.class || '').split(' '), css.classes);
  if (cls) attrs.push(['class', cls]);
  for (const [k, v] of Object.entries(node.attrs || {})) attrs.push([k, v]);
  const style = styleText(node.css, [...css.vars, ...css.decls]);
  if (style) attrs.push(['style', style]);
  if (env.address) attrs.push(['data-node', node.id], ['data-node-type', node.type]);
  return `<svg${attrs.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join('')}>${node.markup || ''}</svg>`;
}

function layoutText(node, env) {
  const { slide, kind, theme, ctx } = env;
  const morph = node.morph && env.animated && env.group && !env.hidden ? `${env.group}:${node.slot}` : null;
  let el;
  if (node.slot === 'title') {
    el = document.createElement(kind === 'title' ? 'h1' : 'h2');
    el.dataset.field = 'title';
    renderHeading(el, slide.title || '');
  } else if (node.slot === 'sub' && kind === 'divider') {
    el = document.createElement('p');
    el.className = `num ${dividerKickerClass(slide.sub)}`;
    if (slide.sub) el.dataset.field = 'sub';
    el.textContent = slide.sub || String(ctx.number ?? '');
  } else if (node.slot === 'sub') {
    if (!slide.sub) return null;
    el = document.createElement('p');
    el.className = 'sub';
    el.dataset.field = 'sub';
    renderSubtitle(el, slide.sub, theme.markShape);
  } else if (node.slot === 'body') {
    if (!slide.body) return null;
    el = renderBody(slide.body, { cards: layoutOf(env.flat) === 'cards' });
    el.dataset.field = 'body';
  } else return null;
  if (morph) el.setAttribute('data-id', morph);
  return el;
}

function renderNode(parent, node, env) {
  if (!node || typeof node !== 'object') return;
  const css = nodeCss(node.style, { media: node.type === 'media' });
  switch (node.type) {
    case 'frame': {
      const base = node.slot === 'copy' ? ['slide-copy', env.hidden && 'is-hidden'] : node.slot === 'pair' ? ['media-pair'] : [];
      const el = build(node.tag || 'div', { ...node, attrs: frameAttrs(node) }, css, env, base);
      renderNodes(el, node.children, env);
      parent.append(el);
      return;
    }
    case 'text': {
      if (node.slot && !node.tag) {
        const el = layoutText(node, env);
        if (el) parent.append(decorate(el, node, css, env));
        return;
      }
      const tag = node.tag || 'p';
      const el = build(tag, node, css, env);
      const inner = node.slot ? slotMarkup(node.slot, node.item ?? 0, tag, env.slide, env.theme.markShape)
        : typeof node.html === 'string' ? node.html : bodyInlineMarkup(node.text || '');
      if (inner) el.insertAdjacentHTML('beforeend', inner);
      parent.append(el);
      return;
    }
    case 'image':
    case 'video': {
      const el = build(node.tag || (node.type === 'image' ? 'img' : 'video'), node, css, env);
      if (typeof node.src === 'string') el.setAttribute('src', node.src);
      parent.append(el);
      return;
    }
    case 'svg':
      parent.insertAdjacentHTML('beforeend', svgMarkup(node, css, env));
      return;
    case 'media':
    case 'embed': {
      const suffix = node.slot === 'media2' ? '2' : '';
      const always = layoutOf(env.flat) === 'two-up';
      const el = mediaSlot(env.flat, suffix, env.ctx, always, env.animated, env.theme.markShape);
      if (!el) return;
      decorate(el, node, css, env);
      if (css.inner.length) {
        for (const child of el.children || []) {
          if (child && /^(img|video)$/i.test(child.tagName || '')) for (const [k, v] of css.inner) child.style.setProperty(k, v);
        }
      }
      parent.append(el);
      return;
    }
    default:
  }
}

function renderNodes(parent, nodes, env) {
  (Array.isArray(nodes) ? nodes : []).forEach((node, i) => {
    if (i && node?.space === true) parent.append(' ');
    renderNode(parent, node, env);
  });
}

/**
 * env: { slide, flat, kind, theme, ctx, animated, group, hidden, address }. With address (the editor's canvas),
 * every node carries data-node and data-node-type.
 */
export function renderTreeInto(section, tree, env) {
  renderNodes(section, tree.nodes, env);
}

/** The theme star's tag with the tree's mark style (and address), as build.py mark_decor() writes it. */
export function markDecor(decorHtml, style, withAddress) {
  const css = nodeCss(style);
  const decls = [...css.vars, ...css.decls].map(([k, v]) => `${k}: ${v};`).join(' ');
  if (!css.classes.length && !decls && !withAddress) return decorHtml;
  return decorHtml.replace(/(<svg\s+class="theme-mark[^"]*)(")/, (m, open, quote) => `${open}${css.classes.length ? ` ${css.classes.join(' ')}` : ''}${quote}`
    + `${decls ? ` style="${escapeAttr(decls)}"` : ''}${withAddress ? ' data-node="mark" data-node-type="mark"' : ''}`);
}
