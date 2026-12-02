// Fill, border and shadow: background, border width (None, Hairline, 1…16), style, sides, colour, radius, and
// shadow presets or a custom shadow. Also the Image panel (object fit and focus) for images, video and media, and
// the star's colour.

import { registerPanel, h, row, numberField, chips, selectField, colourRow, colourField, readKey, subhead, MIXED } from '../element-inspector.js';

const SURFACES = new Set(['frame', 'text', 'image', 'video', 'svg', 'media', 'embed']);
const PRESETS = [['none', 'None'], ['hairline', 'Hairline'], ['frame', 'Frame'], ['soft', 'Soft'], ['lifted', 'Lifted']];
const isCustomShadow = (v) => v && typeof v === 'object' && v !== MIXED;

registerPanel({
  id: 'fill',
  title: 'Fill, border, shadow',
  order: 50,
  applies: (ctx) => ctx.nodes.every((n) => SURFACES.has(n.type)),
  render(p) {
    const ctx = p.ctx;
    const pair = (...f) => ({ el: h('div', { class: 'ei-pair' }, f.map((x) => x.el)), sync: (c) => f.forEach((x) => x.sync(c)) });

    const width = selectField(ctx, {
      key: 'borderWidth', label: 'Border width',
      options: [['hairline', 'Hairline'], ...[1, 2, 3, 4, 6, 8, 12, 16].map((v) => [v, `${v}px`])],
      parse: (v) => (v === 'hairline' ? v : Number(v)),
      autoLabel: (c) => (c ? `${c}px` : 'None'),
    });
    const style = selectField(ctx, { key: 'borderStyle', label: 'Border style', options: [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], autoLabel: () => 'Solid' });
    const sides = selectField(ctx, {
      key: 'borderSides', label: 'Border sides',
      options: [['all', 'All sides'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right'], ['x', 'Left and right'], ['y', 'Top and bottom']],
      autoLabel: () => 'All sides',
    });
    const radius = numberField(ctx, { key: 'radius', prefix: 'R', label: 'Corner radius', step: 1, places: 0 });

    const shadow = chips(ctx, {
      key: 'shadow', label: 'Shadow',
      options: [...PRESETS, ['custom', 'Custom']],
      write: (v) => {
        if (v !== 'custom') { ctx().edit({ shadow: v }, { key: null }); return; }
        const cur = readKey(ctx(), 'shadow').value;
        if (!isCustomShadow(cur)) ctx().edit({ shadow: { x: 0, y: 4, blur: 16, spread: 0, color: 'fg/20' } }, { key: null });
      },
      current: (c) => {
        const s = readKey(c, 'shadow');
        return { ...s, value: isCustomShadow(s.value) ? 'custom' : s.value };
      },
    });
    shadow.el.classList.add('ei-wrap');

    // Custom shadow: x, y, blur, spread and a colour token, written as one object.
    const shadowPart = (part, prefix, range) => {
      const field = numberField(ctx, {
        key: 'shadow', prefix, label: `Shadow ${part}`, places: 0,
        patchFor: (v, c) => ({ shadow: { ...readKey(c, 'shadow').value, [part]: Math.max(range[0], Math.min(range[1], v)) } }),
      });
      const sync = field.sync;
      field.sync = (c) => {
        sync(c);
        const v = readKey(c, 'shadow').value;
        if (document.activeElement !== field.input) field.input.value = isCustomShadow(v) ? String(v[part] ?? 0) : '';
      };
      return field;
    };
    const sx = shadowPart('x', 'X', [-100, 100]);
    const sy = shadowPart('y', 'Y', [-100, 100]);
    const sb = shadowPart('blur', 'Blur', [0, 200]);
    const ss = shadowPart('spread', 'Spread', [-100, 100]);
    // The shadow colour is a field of the shadow object: the colour control reads and writes it through a view.
    const scCtx = (base = ctx()) => {
      const v = readKey(base, 'shadow').value;
      return {
        ...base,
        value: (k) => (k === 'shadow' ? (isCustomShadow(v) ? v.color || 'fg/20' : undefined) : base.value(k)),
        edit: (patch) => base.edit({ shadow: { ...(isCustomShadow(v) ? v : {}), color: patch.shadow ?? 'fg/20' } }, { key: null }),
      };
    };
    const scField = colourField(() => scCtx(), { key: 'shadow', label: 'Shadow colour' });
    const scRow = row('Colour', { el: scField.el, sync: (c) => scField.sync(scCtx(c)) });
    const customRows = [row('Offset', pair(sx, sy)), row('Blur', pair(sb, ss)), scRow];
    const custom = h('div', { class: 'ei-rows ei-shadow-custom' },
      customRows[0].el, customRows[1].el, h('div', { class: 'ei-colour-row' }, scRow.el, scField.strip));

    const rows = [
      colourRow(ctx, 'Fill', 'background'),
      subhead('Border'),
      row('Width', pair(width, style), { keys: ['borderWidth', 'borderStyle'] }),
      row('Sides', sides, { keys: ['borderSides'] }),
      colourRow(ctx, 'Colour', 'borderColor'),
      row('Radius', pair(radius, chips(ctx, { key: 'radius', label: 'Pill', options: [[999, 'Pill']] }))),
      subhead('Shadow'),
      row('Shadow', shadow, { keys: ['shadow'] }),
      custom,
    ];
    for (const r of rows) if (r.sync) p.add(r);
    for (const r of customRows) p.add(r);
    const body = h('div', { class: 'ei-rows' }, rows.map((r) => r.el || r));
    body._custom = custom;
    return body;
  },
  sync(ctx, body) {
    body._custom.hidden = !isCustomShadow(ctx.value('shadow'));
  },
});

registerPanel({
  id: 'image',
  title: 'Image',
  order: 55,
  applies: (ctx) => ctx.nodes.every((n) => n.type === 'image' || n.type === 'video' || n.type === 'media'),
  render(p) {
    const ctx = p.ctx;
    const rows = [
      row('Fit', chips(ctx, { key: 'fit', label: 'Fit', options: [['contain', 'Contain'], ['cover', 'Cover'], ['fill', 'Fill'], ['none', 'None']] }), { keys: ['fit'] }),
      row('Focus', selectField(ctx, {
        key: 'focus', label: 'Focus',
        options: [['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right'],
          ['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']],
        autoLabel: () => 'Center',
      }), { keys: ['focus'] }),
    ];
    for (const r of rows) p.add(r);
    return h('div', { class: 'ei-rows' }, rows.map((r) => r.el));
  },
});

// The theme star: its colour (it scales, moves and turns in Layout).
registerPanel({
  id: 'star',
  title: 'Star',
  order: 50,
  applies: (ctx) => ctx.nodes.every((n) => n.type === 'mark'),
  render(p) {
    const r = colourRow(p.ctx, 'Colour', 'color');
    p.add(r);
    return h('div', { class: 'ei-rows' }, r.el);
  },
});

