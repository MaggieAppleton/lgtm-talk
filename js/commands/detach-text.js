// Detach text: turn a slide's bound Body into literal nodes (a .body frame holding its lists, items and
// paragraphs), so single items can be moved and styled. The detached nodes render exactly what the bound body drew,
// so the slide looks the same until it's edited. It unbinds the copy from the Body field (the field keeps its text,
// and Reset to layout binds it again); one undo restores the binding.
//
// detachBody() is pure (tests/lists.test.mjs); the command asks before it runs.

import { registerCommand } from '../commands.js';
import { editTree } from '../edit.js';
import { findNode, newNodeId, walk } from '../tree.js';
import { bodyInlineMarkup, splitCardItem, layoutOf, animateOf, isAutoAnimated, textHidden } from '../slides.js';

const BULLET = /^\s*[-*]\s+/;
const NUMBER = /^\s*(\d+)\.\s+/;

/** A bound body node: text bound to the Body field, drawn by the renderer's own body markup. */
export const isBoundBody = (node) => Boolean(node && node.type === 'text' && node.slot === 'body' && !node.tag);

// Inline markup of one line, as renderBody() draws it (bodyInlineMarkup of a single line is just its inline markup).
const inline = (text) => bodyInlineMarkup(String(text).replace(/\n/g, ' '));

function cardHtml(raw, numbered, n) {
  const [title, desc] = splitCardItem(raw);
  let out = numbered ? `<span class="card-num">${String(n).padStart(2, '0')}</span>` : '';
  out += `<span class="card-title">${inline(title)}</span>`;
  if (desc) out += `<span class="card-desc">${inline(desc)}</span>`;
  return out;
}

/**
 * The literal nodes for a slide's Body: { tag 'div', class 'body' } with a ul/ol frame per list (an li text node
 * per item) and a p per paragraph, mirroring renderBody(). `take(base)` hands out unique ids.
 */
export function bodyNodes(slide, take) {
  const cards = layoutOf(slide) === 'cards';
  const children = [];
  for (const block of String(slide.body || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    const bulleted = lines.every((l) => BULLET.test(l));
    const numbered = !bulleted && lines.every((l) => NUMBER.test(l));
    if (bulleted || numbered) {
      const list = { id: take('list'), type: 'frame', tag: numbered && !cards ? 'ol' : 'ul' };
      if (cards && numbered) list.class = 'is-numbered';
      if (cards) list.attrs = { 'data-cards': String(lines.length) };
      list.children = lines.map((l, i) => {
        const raw = numbered ? l.replace(NUMBER, '') : l.replace(BULLET, '');
        const html = cards ? cardHtml(raw, numbered, Number(NUMBER.exec(l)?.[1] || i + 1)) : inline(raw);
        return { id: take('item'), type: 'text', tag: 'li', html };
      });
      children.push(list);
    } else {
      children.push({ id: take('para'), type: 'text', tag: 'p', html: bodyInlineMarkup(lines.join('\n')) });
    }
  }
  return children;
}

/**
 * Replace the bound body node `id` in `tree` with literal nodes, in place. The frame keeps the node's id, style
 * and Magic Move key. Returns the frame, or null when `id` isn't a bound body or the slide has no body text.
 */
export function detachBody(tree, slide, id = 'body') {
  const hit = findNode(tree, id);
  if (!hit || !isBoundBody(hit.node) || !String(slide.body || '').trim()) return null;
  const old = hit.node;
  const used = new Set();
  walk(tree, (n) => used.add(n.id));
  const take = (base) => {
    const nid = newNodeId({ nodes: [...used].map((u) => ({ id: u })) }, base);
    used.add(nid);
    return nid;
  };
  const attrs = { ...(old.attrs || {}), 'data-plain': String(!/^\s*(?:[-*]|\d+\.)\s+/m.test(slide.body)) };
  const group = animateOf(slide);
  if (old.morph && group && isAutoAnimated(slide) && !textHidden(slide)) attrs['data-id'] = `${group}:body`;
  const frame = { id: old.id, type: 'frame', tag: 'div', class: ['body', old.class].filter(Boolean).join(' '), attrs };
  if (old.css) frame.css = old.css;
  if (old.style) frame.style = old.style;
  if (old.space) frame.space = true;
  frame.children = bodyNodes(slide, take);
  const siblings = hit.parent ? hit.parent.children : tree.nodes;
  siblings[hit.index] = frame;
  return frame;
}

// The selected bound body, if that's what's selected (one node).
function selectedBody(ctx) {
  const ids = ctx.selection?.ids || [];
  if (!ctx.slide || ids.length !== 1) return null;
  const node = ctx.tree && findNode(ctx.tree, ids[0])?.node;
  return isBoundBody(node) && String(ctx.slide.body || '').trim() ? node : null;
}

export const DETACH_CONFIRM = 'Detach the body text? Its items become separate elements you can move and style. '
  + 'Edits to the Body field will no longer show on this slide (Reset to layout binds it again).';

registerCommand('detach-text', {
  label: 'Detach text',
  enabled: (ctx) => Boolean(selectedBody(ctx)),
  run(ctx) {
    const node = selectedBody(ctx);
    if (!node) return;
    const ask = ctx.confirm || globalThis.confirm;
    if (typeof ask === 'function' && !ask(DETACH_CONFIRM)) return;
    const slideId = ctx.slide.id;
    editTree(ctx.store, slideId, (tree, slide) => { detachBody(tree, slide, node.id); }, {
      key: null, detail: { nodes: [node.id], source: 'detach-text' },
    });
    ctx.selection?.set(slideId, [node.id]);
  },
});
