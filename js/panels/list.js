// List panel: star bullet size, bullet colour (theme tokens only), indent and item gap, on a bound Body, a list
// (ul/ol) or a detached body frame, and bullet size, colour and indent on a single item. A bound Body also offers
// Detach text. Clicking a star bullet selects its list and opens this panel (tree-dom.js bulletAt).

import { registerPanel, h, row, numberField, colourRow } from '../element-inspector.js';
import { takeBulletPick } from '../tree-dom.js';
import { isBoundBody } from '../commands/detach-text.js';

const isListFrame = (n) => n.type === 'frame' && (n.tag === 'ul' || n.tag === 'ol');
const isBodyFrame = (n) => n.type === 'frame' && /(^| )body( |$)/.test(n.class || '');
const isItem = (n) => n.type === 'text' && n.tag === 'li';
export const isListNode = (n) => Boolean(n) && (isBoundBody(n) || isListFrame(n) || isBodyFrame(n) || isItem(n));

const round = (v, places) => { const f = 10 ** places; return Math.round(v * f) / f; };

// The first item and list a selected element draws.
function parts(el) {
  if (!el?.matches) return {};
  const li = el.matches('li') ? el : el.querySelector('li');
  const list = el.matches('ul, ol') ? el : li?.parentElement?.matches?.('ul, ol') ? li.parentElement : el.querySelector('ul, ol');
  return { li, list };
}

/** What an unset list key reads as in the browser, from the first item's star (or the list's own gap). */
export function listComputed(key, el) {
  if (typeof getComputedStyle !== 'function') return undefined;
  const { li, list } = parts(el);
  if (!li) return undefined;
  const cs = getComputedStyle(li);
  const size = parseFloat(cs.fontSize) || 16;
  const star = getComputedStyle(li, '::before');
  const hasStar = star && star.content !== 'none' && star.display !== 'none';
  switch (key) {
    case 'bulletSize': return hasStar ? round(((parseFloat(star.width) || 0) / size) * 100, 0) : undefined;
    case 'bulletIndent': return hasStar ? round((parseFloat(cs.paddingLeft) || 0) / size, 2) : undefined;
    case 'bulletColor': return hasStar ? star.backgroundColor : getComputedStyle(li, '::marker')?.color;
    case 'itemGap':
    case 'gap': { const g = list && parseFloat(getComputedStyle(list).rowGap); return Number.isFinite(g) ? round(g, 1) : undefined; }
    default: return undefined;
  }
}

// Controls read list keys from the rendered star rather than the generic computed style.
const withList = (c) => ({ ...c, computedValue: (k) => listComputed(k, c.els?.[c.els.length - 1]) ?? c.computedValue(k) });
const listed = (control) => ({ el: control.el, sync: (c) => control.sync(withList(c)) });

// The star hangs in the indent; a star that outgrows it would touch the text, so the indent grows with it (keeping
// the 0.25em gap today's largest bullet has).
export const MIN_STAR_GAP = 0.25;
export function sizePatch(v, c) {
  const patch = { bulletSize: v };
  const set = c.value('bulletIndent');
  const indent = typeof set === 'number' ? set : c.computedValue('bulletIndent') ?? 1.25;
  const need = round(Math.min(v, 200) / 100 + MIN_STAR_GAP, 2);
  if (typeof indent === 'number' && need > indent) patch.bulletIndent = need;
  return patch;
}

registerPanel({
  id: 'list',
  title: 'List',
  order: 35,
  applies: (ctx) => ctx.nodes.length > 0 && ctx.nodes.every(isListNode),
  render(p) {
    const ctx = () => withList(p.ctx());
    const size = numberField(ctx, { key: 'bulletSize', prefix: '✦', label: 'Bullet size', unit: '%', step: 5, places: 0, patchFor: sizePatch });
    const indent = numberField(ctx, { key: 'bulletIndent', label: 'Indent', unit: 'em', step: 0.05, places: 2, scrub: false });
    // A list node spaces its items with its own gap; a body (bound or detached) sets the gap of the lists inside it.
    const gap = numberField(ctx, {
      key: 'itemGap', label: 'Item gap', unit: 'px', step: 1, places: 1, scrub: false,
      alt: { key: 'gap', when: (c) => isListFrame(c.primary) },
    });
    const gapRow = row('Item gap', gap);
    const rows = [row('Size', size), colourRow(ctx, 'Colour', 'bulletColor', { fallback: 'mark' }), row('Indent', indent), gapRow];
    for (const r of rows) p.add(listed(r));

    const detach = h('button', {
      type: 'button', class: 'ei-action',
      onclick: () => ctx().runCommand?.('detach-text'),
    }, 'Detach text');
    const detachRow = h('div', { class: 'ei-list-detach', title: 'Turn the bound Body into items you can move and style one by one' }, detach);
    p.add({ el: detachRow, sync: (c) => { detachRow.hidden = !(c.ids.length === 1 && isBoundBody(c.primary) && c.hasCommand?.('detach-text')); } });
    p.add({ el: gapRow.el, sync: (c) => { gapRow.el.hidden = c.nodes.every(isItem); } });
    return h('div', { class: 'ei-rows' }, rows.map((r) => r.el), detachRow);
  },
  // Picked by its star bullet: make sure the panel is open and in view.
  sync(ctx, body) {
    if (ctx.ids.length !== 1 || !takeBulletPick(ctx.ids[0])) return;
    const panel = body?.parentElement?.parentElement;
    const head = panel?.querySelector?.('.ei-panel-head');
    if (head?.getAttribute('aria-expanded') === 'false') head.click();
    panel?.scrollIntoView?.({ block: 'nearest' });
  },
});
