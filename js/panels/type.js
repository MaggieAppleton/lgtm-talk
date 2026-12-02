// Typography panel: font, size (deck roles or the type scale), weight, line height, letter spacing, alignment, wrap
// and colour. Sizes and weights come only from the deck's allowed sets.

import { TYPE_SCALE, TYPE_ROLES, WEIGHTS } from '../tree.js';
import { registerPanel, h, row, numberField, chips, selectField, colourRow } from '../element-inspector.js';

const ROLE_LABELS = { title: 'Title', heading: 'Heading', sub: 'Subtitle', body: 'Body', label: 'Label', byline: 'Byline' };
const TEXTY = new Set(['text', 'frame', 'media']);

registerPanel({
  id: 'type',
  title: 'Typography',
  order: 30,
  applies: (ctx) => ctx.nodes.every((n) => TEXTY.has(n.type)),
  render(p) {
    const ctx = p.ctx;
    const font = chips(ctx, { key: 'font', label: 'Font', options: [['allo', 'Allo'], ['lyon', 'Lyon'], ['family', 'Family']] });
    font.el.classList.add('ei-fonts');
    const size = selectField(ctx, {
      key: 'fontSize', label: 'Size',
      options: [
        { group: 'Deck roles', options: TYPE_ROLES.map((r) => [r, ROLE_LABELS[r]]) },
        { group: 'Scale', options: TYPE_SCALE.map((v) => [v, `${v}`]) },
      ],
      parse: (v) => (TYPE_ROLES.includes(v) ? v : Number(v)),
    });
    const weight = selectField(ctx, { key: 'fontWeight', label: 'Weight', options: WEIGHTS.map((w) => [w, String(w)]), parse: Number });
    const leading = numberField(ctx, { key: 'lineHeight', prefix: 'Line', label: 'Line height', step: 0.05, places: 2 });
    const tracking = numberField(ctx, { key: 'tracking', prefix: 'Track', label: 'Letter spacing', step: 0.005, places: 3, unit: 'em' });
    const align = chips(ctx, { key: 'textAlign', label: 'Align', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] });
    const wrap = chips(ctx, { key: 'textWrap', label: 'Wrap', options: [['wrap', 'Wrap'], ['balance', 'Balance'], ['pretty', 'Pretty']] });
    const pair = (...f) => ({ el: h('div', { class: 'ei-pair' }, f.map((x) => x.el)), sync: (c) => f.forEach((x) => x.sync(c)) });
    const rows = [
      row('Font', font, { keys: ['font'] }),
      row('Size', pair(size, weight), { keys: ['fontSize', 'fontWeight'] }),
      row('Spacing', pair(leading, tracking)),
      row('Align', align, { keys: ['textAlign'] }),
      row('Wrap', wrap, { keys: ['textWrap'] }),
      colourRow(ctx, 'Colour', 'color'),
    ];
    for (const r of rows) p.add(r);
    return h('div', { class: 'ei-rows' }, rows.map((r) => r.el));
  },
});
