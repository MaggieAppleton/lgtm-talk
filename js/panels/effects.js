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
    const opacity = numberField(ctx, { key: 'opacity', label: 'Opacity', unit: '%', step: 5, places: 0, scrub: false });
    const blur = numberField(ctx, { key: 'blur', label: 'Blur', unit: 'px', step: 1, places: 1, scrub: false });
    const blend = selectField(ctx, { key: 'blend', label: 'Blend', options: BLENDS, autoLabel: () => 'Normal' });
    const hide = toggle(ctx, {
      label: 'Hide',
      isOn: (c) => c.value('display') === 'none',
      set: (on) => ctx().edit({ display: on ? 'none' : null }, { key: null }),
    });
    const rows = [
      row('Opacity', opacity),
      row('Blur', blur),
      row('Blend', blend, { keys: ['blend'] }),
      row('Visibility', hide, { keys: [] }),
    ];
    for (const r of rows) p.add(r);
    return h('div', { class: 'ei-rows' }, rows.map((r) => r.el));
  },
});
