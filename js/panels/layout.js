// Layout panel: position, offset, size (with an aspect lock), scale, rotation, z-index and arrange, and align-self
// and grow inside a flex or grid parent.

import { registerPanel, h, row, numberField, chips, selectField, toggle, readKey } from '../element-inspector.js';

const isAbsolute = (ctx) => ctx.value('position') === 'absolute';
const inFlexParent = (ctx) => {
  const parent = ctx.els[ctx.els.length - 1]?.parentElement;
  if (!parent || typeof getComputedStyle !== 'function') return false;
  return /flex|grid/.test(getComputedStyle(parent).display);
};

// Arrange commands are registered by slice 3 (js/commands/arrange.js); buttons show when a runner is present.
export const ARRANGE = [
  ['arrange.front', 'To front', '⤒'],
  ['arrange.forward', 'Forward', '↑'],
  ['arrange.backward', 'Backward', '↓'],
  ['arrange.back', 'To back', '⤓'],
];

let aspectLocked = false;

registerPanel({
  id: 'layout',
  title: 'Layout',
  order: 10,
  applies: () => true,
  render(p) {
    const ctx = p.ctx;
    const ratio = (c) => {
      const w = readKey(c, 'w'); const hh = readKey(c, 'h');
      const wv = w.set ? w.value : w.computed; const hv = hh.set ? hh.value : hh.computed;
      return wv > 0 && hv > 0 ? hv / wv : null;
    };
    const lockPatch = (key) => (v, c) => {
      if (!aspectLocked || c.ids.length !== 1) return { [key]: v };
      const r = ratio(c);
      if (!r) return { [key]: v };
      return key === 'w' ? { w: v, h: Math.round(v * r) } : { h: v, w: Math.round(v / r) };
    };

    const position = chips(ctx, {
      key: 'position', label: 'Position',
      options: [[null, 'In flow'], ['absolute', 'Absolute']],
      current: (c) => {
        const s = readKey(c, 'position');
        return { ...s, value: s.value === 'static' ? null : s.value, computed: null };
      },
    });
    const x = numberField(ctx, { key: 'x', prefix: 'X', label: 'X', alt: { key: 'left', when: isAbsolute } });
    const y = numberField(ctx, { key: 'y', prefix: 'Y', label: 'Y', alt: { key: 'top', when: isAbsolute } });
    const w = numberField(ctx, { key: 'w', prefix: 'W', label: 'Width', patchFor: lockPatch('w') });
    const hgt = numberField(ctx, { key: 'h', prefix: 'H', label: 'Height', patchFor: lockPatch('h') });
    const lock = toggle(ctx, { label: 'Lock aspect ratio', isOn: () => aspectLocked, set: (v) => { aspectLocked = v; lock.sync(ctx()); }, icon: h('span', { class: 'ei-lock', 'aria-hidden': 'true' }) });
    const scale = numberField(ctx, { key: 'scale', prefix: '×', label: 'Scale', step: 0.05, places: 2 });
    const rotate = numberField(ctx, { key: 'rotate', prefix: '°', label: 'Rotation', step: 1 });
    const z = numberField(ctx, { key: 'z', prefix: 'Z', label: 'Z-index', step: 1, places: 0 });
    const arrange = h('div', { class: 'ei-arrange' }, ARRANGE.map(([name, label, glyph]) => h('button', {
      type: 'button', class: 'ei-icon-btn', 'aria-label': label, 'data-tip': label, 'data-command': name,
      onclick: () => ctx().runCommand?.(name),
    }, glyph)));
    const alignSelf = selectField(ctx, { key: 'alignSelf', label: 'Align self', options: [['auto', 'Auto'], ['start', 'Start'], ['center', 'Center'], ['end', 'End'], ['stretch', 'Stretch']], autoLabel: (c) => (c && c !== 'auto' ? `Auto (${c})` : 'Auto') });
    const grow = numberField(ctx, { key: 'grow', prefix: '', label: 'Grow', step: 1, places: 0, scrub: false });

    const pair = (...fields) => ({ el: h('div', { class: 'ei-pair' }, fields.map((f) => f.el)), sync: (c) => fields.forEach((f) => f.sync(c)) });
    const rows = {
      position: row('Position', position, { keys: ['position'] }),
      offset: row('Offset', pair(x, y)),
      size: row('Size', pair(w, hgt, lock)),
      transform: row('Transform', pair(rotate, scale)),
      z: row('Stack', pair(z, { el: arrange, sync: (c) => { for (const b of arrange.children) b.hidden = !c.hasCommand?.(b.getAttribute('data-command')); } })),
      alignSelf: row('Align self', alignSelf, { keys: ['alignSelf'] }),
      grow: row('Grow', grow),
    };
    const body = h('div', { class: 'ei-rows' }, Object.values(rows).map((r) => r.el));
    body._rows = rows;
    for (const r of Object.values(rows)) p.add(r);
    return body;
  },
  sync(ctx, body) {
    const rows = body._rows;
    const mark = ctx.primary.type === 'mark';
    const flex = !mark && inFlexParent(ctx);
    rows.position.el.hidden = mark;
    rows.z.el.hidden = mark;
    rows.alignSelf.el.hidden = !flex;
    rows.grow.el.hidden = !flex;
    rows.size.el.hidden = mark;
  },
});
