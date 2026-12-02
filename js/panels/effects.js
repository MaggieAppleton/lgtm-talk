// Effects panel: opacity, blur, blend mode and Hide (display: none).

import { registerPanel, h, row, numberField, selectField, toggle } from '../element-inspector.js';

const BLENDS = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['darken', 'Darken'], ['lighten', 'Lighten']];

registerPanel({
  id: 'effects',
  title: 'Effects',
  order: 60,
  applies: (ctx) => ctx.nodes.every((n) => n.type !== 'mark'),
  render(p) {
    const ctx = p.ctx;
    const pair = (...f) => ({ el: h('div', { class: 'ei-pair' }, f.map((x) => x.el)), sync: (c) => f.forEach((x) => x.sync(c)) });
    const opacity = numberField(ctx, { key: 'opacity', prefix: 'Opacity', label: 'Opacity', unit: '%', step: 5, places: 0 });
    const blur = numberField(ctx, { key: 'blur', prefix: 'Blur', label: 'Blur', unit: 'px', step: 1, places: 1 });
    const blend = selectField(ctx, { key: 'blend', label: 'Blend', options: BLENDS, autoLabel: () => 'Normal' });
    const hide = toggle(ctx, {
      label: 'Hide',
      isOn: (c) => c.value('display') === 'none',
      set: (on) => ctx().edit({ display: on ? 'none' : null }, { key: null }),
    });
    const rows = [
      row('Opacity', pair(opacity, blur)),
      row('Blend', blend, { keys: ['blend'] }),
      row('Visibility', hide, { keys: [] }),
    ];
    for (const r of rows) p.add(r);
    return h('div', { class: 'ei-rows' }, rows.map((r) => r.el));
  },
});
