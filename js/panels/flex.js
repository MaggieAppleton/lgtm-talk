// Flex panel (slice 5): the container side of flexbox and grid, for frames and anything that computes to flex or
// grid. Display, direction, wrap, gap, align-items, justify-content, padding and grid columns, plus the children in
// order with buttons to move each one earlier or later.
//
// Group and ungroup (⌘G, ⇧⌘G) live in js/commands/group.js. The inspector loads this file at startup, so importing it
// here registers them without touching the canvas.

import '../commands/group.js';
import { findNode, moveNode } from '../tree.js';
import { editTree } from '../edit.js';
import { registerPanel, h, row, numberField, chips, selectField, toggle, subhead, nodeLabel, MIXED } from '../element-inspector.js';

const FLEX_KEYS = new Set(['display', 'direction', 'wrap', 'gap', 'align', 'justify', 'columns', 'padding']);
const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0; };

const DISPLAY = { flex: 'flex', 'inline-flex': 'flex', grid: 'grid', 'inline-grid': 'grid', contents: 'contents', none: 'none' };
const ALIGN = { normal: 'stretch', 'flex-start': 'start', 'self-start': 'start', start: 'start', 'flex-end': 'end', 'self-end': 'end', end: 'end', center: 'center', stretch: 'stretch', baseline: 'baseline', 'first baseline': 'baseline' };
const JUSTIFY = { normal: 'start', 'flex-start': 'start', start: 'start', left: 'start', 'flex-end': 'end', end: 'end', right: 'end', center: 'center', 'space-between': 'space-between', 'space-around': 'space-around', 'space-evenly': 'space-evenly' };

/** What a flex key computes to on an element (its computed style), in the vocabulary's terms. */
export function flexComputed(key, cs) {
  if (!cs) return undefined;
  const display = DISPLAY[cs.display] || 'block';
  const column = /column/.test(cs.flexDirection || '');
  switch (key) {
    case 'display': return display;
    case 'direction': return cs.flexDirection || 'row';
    case 'wrap': return /wrap/.test(cs.flexWrap || '') && cs.flexWrap !== 'nowrap' ? 'wrap' : 'nowrap';
    case 'gap': return px(display === 'flex' && !column ? cs.columnGap : cs.rowGap);
    case 'align': return ALIGN[cs.alignItems] || 'stretch';
    case 'justify': return JUSTIFY[cs.justifyContent] || 'start';
    case 'columns': { const t = String(cs.gridTemplateColumns || '').trim(); return t && t !== 'none' ? t.split(/\s+(?![^(]*\))/).length : 1; }
    case 'padding': return px(cs.paddingTop);
    default: return undefined;
  }
}

const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
const sidesOf = (v) => (Array.isArray(v) ? v : typeof v === 'number' ? [v, v, v, v] : null);

// The panel's view of the inspector context: flex keys compute from the element, and padding reads as one number
// (Mixed when its sides differ).
function flexView(c) {
  if (!c) return c;
  return {
    ...c,
    computedValue: (k) => (FLEX_KEYS.has(k) ? flexComputed(k, c.computed) : c.computedValue(k)),
    value: (k) => {
      const v = c.value(k);
      if (k !== 'padding' || !Array.isArray(v)) return v;
      return v.every((x) => x === v[0]) ? v[0] : MIXED;
    },
  };
}

// One side of the padding as its own number.
function sideView(c, i) {
  return {
    ...c,
    computedValue: (k) => (k === 'padding' ? px(c.computed?.[`padding${SIDES[i]}`]) : c.computedValue(k)),
    value: (k) => {
      const v = c.value(k);
      if (k !== 'padding' || v === undefined || v === MIXED) return v;
      return sidesOf(v)?.[i];
    },
  };
}

// The effective display of the selection's primary element: what it's set to, else what it computes to.
function displayOf(c) {
  const set = c.value('display');
  return set && set !== MIXED ? set : flexComputed('display', c.computed);
}

function directionOf(c) {
  const set = c.value('direction');
  return String(set && set !== MIXED ? set : flexComputed('direction', c.computed) || 'row');
}

// --- icons -----------------------------------------------------------------------------------------------------------
// Drawn for a row; a column turns them a quarter (align toward the left, justify toward the top).

const svg = (inner) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">${inner}</svg>`;
const bar = (x, y, w, hh) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="1"/>`;
const ALIGN_ICONS = {
  start: svg(bar(3, 2, 3, 7) + bar(9, 2, 3, 11)),
  center: svg(bar(3, 4.5, 3, 7) + bar(9, 2.5, 3, 11)),
  end: svg(bar(3, 7, 3, 7) + bar(9, 3, 3, 11)),
  stretch: svg(bar(3, 2, 3, 12) + bar(9, 2, 3, 12)),
  baseline: svg(bar(3, 4, 3, 5) + bar(9, 2, 3, 7) + bar(1.5, 10.25, 13, 1.5)),
};
const JUSTIFY_ICONS = {
  start: svg(bar(1.5, 4, 3, 8) + bar(6, 4, 3, 8)),
  center: svg(bar(4, 4, 3, 8) + bar(8.5, 4, 3, 8)),
  end: svg(bar(7, 4, 3, 8) + bar(11.5, 4, 3, 8)),
  'space-between': svg(bar(1.5, 4, 3, 8) + bar(6.5, 4, 3, 8) + bar(11.5, 4, 3, 8)),
  'space-around': svg(bar(2.5, 4, 2.5, 8) + bar(6.75, 4, 2.5, 8) + bar(11, 4, 2.5, 8)),
  'space-evenly': svg(bar(3, 4, 2, 8) + bar(7, 4, 2, 8) + bar(11, 4, 2, 8)),
};
const DIRECTION_ICONS = { row: '→', column: '↓', 'row-reverse': '←', 'column-reverse': '↑' };

function icon(markup) {
  const el = h('span', { 'aria-hidden': 'true', style: 'display:inline-flex;vertical-align:middle' });
  el.innerHTML = markup;
  return el;
}

function iconChips(ctx, { key, label, icons, names, turn }) {
  const glyphs = [];
  const options = Object.keys(icons).map((value) => {
    const g = icon(icons[value]);
    glyphs.push(g);
    return [value, g];
  });
  const control = chips(ctx, { key, label, options });
  Array.from(control.el.children).forEach((b, i) => { b.setAttribute('aria-label', names[i]); b.setAttribute('data-tip', names[i]); });
  return {
    el: control.el,
    sync(c) {
      control.sync(c);
      const column = /column/.test(directionOf(c));
      for (const g of glyphs) g.style.setProperty('rotate', column ? `${turn}deg` : '0deg');
    },
  };
}

// --- children ------------------------------------------------------------------------------------------------------------

function snippet(node) {
  const raw = node.text ?? (node.html ? node.html.replace(/<[^>]*>/g, ' ') : '');
  const text = String(raw).replace(/[*=_]+/g, '').replace(/\s+/g, ' ').trim();
  return text ? (text.length > 28 ? `${text.slice(0, 27)}…` : text) : nodeLabel(node);
}

/** Move a child one place earlier (-1) or later (+1) among its siblings. One undo step. */
export function moveChild(store, slideId, id, step) {
  return editTree(store, slideId, (tree) => {
    const hit = findNode(tree, id);
    if (!hit?.parent) return;
    const to = hit.index + step;
    if (to < 0 || to >= hit.parent.children.length) return;
    moveNode(tree, id, hit.parent.id, to);
  }, { detail: { ids: [slideId], source: 'inspector' } });
}

function renderChildren(list, c) {
  const frame = c.ids.length === 1 && c.primary.type === 'frame' ? c.primary : null;
  const kids = frame?.children || [];
  list.hidden = kids.length < 2;
  if (list.hidden) { list.replaceChildren(); return; }
  const arrows = /row/.test(directionOf(c)) && displayOf(c) === 'flex' ? ['←', '→'] : ['↑', '↓'];
  list.replaceChildren(subhead('Order'), ...kids.map((kid, i) => h('div', { class: 'ei-row', 'data-child': kid.id },
    h('button', { type: 'button', class: 'ei-crumb', title: kid.id, style: 'justify-self:start;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', onclick: () => c.select([kid.id]) }, snippet(kid)),
    h('div', { class: 'ei-arrange', style: 'justify-self:end' },
      h('button', { type: 'button', class: 'ei-icon-btn', 'aria-label': 'Move earlier', 'data-tip': 'Move earlier', disabled: i === 0, onclick: () => moveChild(c.store, c.slideId, kid.id, -1) }, arrows[0]),
      h('button', { type: 'button', class: 'ei-icon-btn', 'aria-label': 'Move later', 'data-tip': 'Move later', disabled: i === kids.length - 1, onclick: () => moveChild(c.store, c.slideId, kid.id, 1) }, arrows[1])),
    null)));
}

// --- the panel -----------------------------------------------------------------------------------------------------------

// Frames, and text elements that lay out as flex or grid. A media node's wrapper is flex only to centre its image.
const isContainer = (node, el) => node.type === 'frame'
  || (node.type === 'text' && typeof getComputedStyle === 'function' && el && /flex|grid/.test(getComputedStyle(el).display));

let sidesOpen = false;

registerPanel({
  id: 'flex',
  title: 'Flex',
  order: 25,
  applies: (ctx) => ctx.nodes.length > 0 && ctx.nodes.every((n, i) => n.type !== 'mark' && isContainer(n, ctx.els[i])),
  render(p) {
    const ctx = () => flexView(p.ctx());
    const display = selectField(ctx, {
      key: 'display', label: 'Display',
      options: [['block', 'Block'], ['flex', 'Flex'], ['grid', 'Grid'], ['contents', 'Contents']],
      autoLabel: (c) => `Auto (${{ block: 'Block', flex: 'Flex', grid: 'Grid', contents: 'Contents', none: 'Hidden' }[c] || 'Block'})`,
    });
    const direction = chips(ctx, {
      key: 'direction', label: 'Direction',
      options: Object.entries(DIRECTION_ICONS).map(([v, g]) => [v, g]),
    });
    ['Row', 'Column', 'Row reverse', 'Column reverse'].forEach((name, i) => {
      const b = direction.el.children[i];
      b?.setAttribute('aria-label', name);
      b?.setAttribute('data-tip', name);
    });
    const wrap = chips(ctx, { key: 'wrap', label: 'Wrap', options: [['nowrap', 'No wrap'], ['wrap', 'Wrap']] });
    const gap = numberField(ctx, { key: 'gap', prefix: 'G', unit: 'px', label: 'Gap', step: 1, places: 0 });
    const columns = numberField(ctx, { key: 'columns', prefix: '#', label: 'Columns', step: 1, places: 0 });
    const align = iconChips(ctx, { key: 'align', label: 'Align items', icons: ALIGN_ICONS, names: ['Start', 'Center', 'End', 'Stretch', 'Baseline'], turn: -90 });
    const justify = iconChips(ctx, { key: 'justify', label: 'Justify content', icons: JUSTIFY_ICONS, names: ['Start', 'Center', 'End', 'Space between', 'Space around', 'Space evenly'], turn: 90 });

    // Padding: one number, or each side.
    const padding = numberField(ctx, { key: 'padding', prefix: 'P', unit: 'px', label: 'Padding', step: 1, places: 0 });
    const sides = SIDES.map((name, i) => {
      const field = numberField(() => sideView(ctx(), i), {
        key: 'padding', prefix: name[0], label: `Padding ${name.toLowerCase()}`, step: 1, places: 0,
        patchFor: (v) => {
          const c = p.ctx();
          const cur = c.value('padding');
          const base = sidesOf(cur === MIXED ? undefined : cur) || SIDES.map((s) => px(c.computed?.[`padding${s}`]));
          const next = [...base];
          next[i] = v;
          return { padding: next };
        },
      });
      return { el: field.el, sync: (c) => field.sync(sideView(c, i)) };
    });
    const sidesToggle = toggle(ctx, {
      label: 'Each side', isOn: () => sidesOpen,
      set: (v) => { sidesOpen = v; sync(p.ctx()); },
      icon: icon(svg('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2"/>')),
    });
    const sidesRow = { el: h('div', { class: 'ei-row' }, h('span', { class: 'ei-label' }), h('div', { class: 'ei-pair' }, sides.map((s) => s.el)), null), sync: (c) => sides.forEach((s) => s.sync(c)) };

    const pair = (...fields) => ({ el: h('div', { class: 'ei-pair' }, fields.map((f) => f.el)), sync: (c) => fields.forEach((f) => f.sync(c)) });
    const rows = {
      display: row('Display', display, { keys: ['display'] }),
      direction: row('Direction', direction, { keys: ['direction'] }),
      wrap: row('Wrap', wrap, { keys: ['wrap'] }),
      columns: row('Columns', columns),
      gap: row('Gap', gap),
      align: row('Align', align, { keys: ['align'] }),
      justify: row('Justify', justify, { keys: ['justify'] }),
      padding: row('Padding', pair(padding, sidesToggle)),
      sides: sidesRow,
    };
    const list = h('div', { class: 'ei-rows', 'data-children': '' });
    const body = h('div', { class: 'ei-rows' }, Object.values(rows).map((r) => r.el), list);

    function sync(raw) {
      const c = flexView(raw);
      const shown = displayOf(c);
      const flex = shown === 'flex';
      const grid = shown === 'grid';
      rows.direction.el.hidden = !flex;
      rows.wrap.el.hidden = !flex;
      rows.columns.el.hidden = !grid;
      rows.gap.el.hidden = !(flex || grid);
      rows.align.el.hidden = !(flex || grid);
      rows.justify.el.hidden = !(flex || grid);
      rows.padding.el.hidden = shown === 'contents';
      const v = raw.value('padding');
      rows.sides.el.hidden = rows.padding.el.hidden || !(sidesOpen || (Array.isArray(v) && v !== MIXED));
      for (const r of Object.values(rows)) r.sync(c);
      renderChildren(list, raw);
    }
    // The inspector syncs added controls with its own context: give them the panel's view.
    p.add({ el: body, sync });
    body._sync = sync;
    return body;
  },
});
