// Property panel for one jig step: the decision split into its variables. Starting points set every variable at once;
// grouped controls tune each one; Compare lays one variable's values out as small cards under the stage to pick from.
// Load after stepper.js. Markup inside a [data-decision] section, after its .jig-stage:
//   <div data-props>
//     <div data-presets><button type="button" data-preset="show 0, rest 3">Label</button> …</div>
//     <div data-group="On hover" data-col="2"> <input type="range" …> … </div>
//   </div>
// Every variable is a shell range, so the shell saves, restores and exports it. An enum is an integer range (0…n-1)
// with data-choices="A|B|C" (and data-swatches="css|css|css" for colours): its slider is hidden and buttons drive it.
// Pages draw Compare cards: JigProps.compare[id] = (values) => html. Cards are buttons, so no links or buttons inside.
// Export adds a line in words beside the shell's numeric line.
(() => {
  window.JigProps = window.JigProps || { compare: {} };
  const ROW = 'jig-prop-row', LABEL = 'jig-prop-label', SEG = 'jig-prop-seg', SWATCH = 'jig-prop-swatch', GHOST = 'jig-prop-ghost', HEAD = 'jig-prop-head';

  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const parse = (s) => Object.fromEntries(s.split(',').map((p) => p.trim().split(/\s+/)).filter((p) => p.length === 2).map(([k, v]) => [k, Number(v)]));
  const roundTo = (v, step) => Math.round(v / step) * step;

  const build = (box) => {
    const sec = box.closest('[data-decision]'), id = sec.dataset.decision;
    const vars = []; // { name, label, r, choices, swatches, unit, sync }
    const set = (r, v) => { if (Number(r.value) === v) return; r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); };
    const values = () => Object.fromEntries(vars.map((x) => [x.name, Number(x.r.value)]));
    const text = (x, v = Number(x.r.value)) => (x.choices ? x.choices[v] : `${v}${x.unit ? ` ${x.unit}` : ''}`);

    // Compare: one strip under the stage, for one variable at a time.
    const strip = h('div', 'jig-props-compare');
    strip.hidden = true;
    sec.querySelector('.jig-stage')?.after(strip);
    let comparing = null;
    const paintCompare = () => {
      strip.hidden = !comparing;
      vars.forEach((x) => x.cmp?.setAttribute('aria-pressed', String(x === comparing)));
      if (!comparing) return strip.replaceChildren();
      const x = comparing, now = Number(x.r.value), min = Number(x.r.min), max = Number(x.r.max), step = Number(x.r.step) || 1;
      const opts = x.choices ? x.choices.map((_, i) => i) : [...new Set([0, 1, 2, 3, 4].map((k) => roundTo(min + ((max - min) * k) / 4, step)).concat(now))].sort((a, b) => a - b);
      const head = h('div', 'jig-props-compare-head');
      head.append(h('p', HEAD, `Compare: ${x.group} ${x.label.toLowerCase()}`));
      const done = h('button', GHOST, 'Done'); done.type = 'button';
      done.addEventListener('click', () => { comparing = null; paintCompare(); });
      head.append(done);
      const grid = h('div', 'jig-props-cards');
      const draw = window.JigProps.compare[id];
      for (const v of opts) {
        const card = h('button', 'jig-prop-card');
        card.type = 'button';
        card.setAttribute('aria-pressed', String(v === now));
        const pic = h('span', 'jig-prop-card-pic');
        pic.innerHTML = draw ? draw({ ...values(), [x.name]: v }) : '';
        card.append(pic, h('span', 'jig-prop-card-label', text(x, v)));
        card.addEventListener('click', () => set(x.r, v));
        grid.append(card);
      }
      strip.replaceChildren(head, grid);
    };

    // Starting points.
    const presets = [...box.querySelectorAll('[data-preset]')];
    const presetRow = box.querySelector('[data-presets]');
    if (presetRow) {
      presetRow.classList.add('jig-props-presets');
      presetRow.prepend(h('span', 'jig-prop-label is-fixed', presetRow.dataset.label || 'Start from'));
      presets.forEach((b) => {
        b.className = SEG;
        b.addEventListener('click', () => Object.entries(parse(b.dataset.preset)).forEach(([n, v]) => { const x = vars.find((y) => y.name === n); if (x) set(x.r, v); }));
      });
    }

    // Groups, in up to two columns.
    const cols = [h('div', 'jig-props-col'), h('div', 'jig-props-col')];
    const groups = [...box.querySelectorAll('[data-group]')];
    for (const g of groups) {
      const wrap = h('div', 'jig-props-group');
      wrap.append(h('p', HEAD, g.dataset.group));
      for (const row of [...g.querySelectorAll('.jig-range')]) {
        const r = row.querySelector('input[type="range"]');
        const x = { name: r.name, label: r.dataset.label || r.name, group: g.dataset.group, r, unit: r.dataset.unit || '', choices: r.dataset.choices?.split('|'), swatches: r.dataset.swatches?.split('|') };
        const line = h('div', 'jig-prop-line');
        if (x.choices) {
          row.hidden = true; // keeps the shell's saving and export; the buttons drive it
          const ctl = h('div', ROW);
          ctl.setAttribute('role', 'group'); ctl.setAttribute('aria-label', `${x.group} ${x.label}`);
          const lab = h('span', LABEL);
          // Options wrap onto a second line inside the row when they do not fit beside the label, so they never
          // spill over the Compare button.
          const opts = h('div', 'jig-prop-opts');
          ctl.append(lab, opts);
          const btns = x.choices.map((c, i) => {
            const b = h('button', x.swatches ? SWATCH : SEG);
            b.type = 'button';
            if (x.swatches) {
              b.title = c; b.setAttribute('aria-label', c);
              const chip = h('span', 'jig-prop-chip');
              chip.style.background = x.swatches[i];
              b.append(chip);
            } else b.textContent = c;
            b.addEventListener('click', () => set(r, i));
            opts.append(b);
            return b;
          });
          x.sync = () => {
            const v = Number(r.value);
            lab.textContent = x.swatches ? `${x.label}: ${x.choices[v]}` : x.label;
            btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === v)));
          };
          line.append(ctl);
          g.append(row);
        } else {
          row.classList.add('jig-prop-grow');
          line.append(row);
        }
        x.cmp = h('button', GHOST, 'Compare'); x.cmp.type = 'button';
        x.cmp.setAttribute('aria-label', `Compare ${x.group.toLowerCase()} ${x.label.toLowerCase()}`);
        x.cmp.addEventListener('click', () => { comparing = comparing === x ? null : x; paintCompare(); if (comparing) strip.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
        line.append(x.cmp);
        wrap.append(line);
        vars.push(x);
      }
      g.hidden = true;
      cols[g.dataset.col === '2' ? 1 : 0].append(wrap);
    }
    const grid = h('div', 'jig-props-grid');
    grid.append(...cols.filter((c) => c.childElementCount));
    box.classList.add('jig-props');
    box.append(grid);

    const paint = () => {
      vars.forEach((x) => x.sync?.());
      const v = values();
      presets.forEach((b) => b.setAttribute('aria-pressed', String(Object.entries(parse(b.dataset.preset)).every(([n, want]) => v[n] === want))));
      if (comparing) paintCompare();
    };
    paint();
    document.addEventListener('jig:value', (e) => { if (e.detail.id === id) paint(); });
    document.addEventListener('jig:change', () => { if (comparing) paintCompare(); });
    // Readable export beside the shell's numeric line.
    document.addEventListener('jig:export', (e) => {
      if (sec.dataset.decided || !vars.length) return; // decided steps export their settled value only
      e.detail.sections.push('', `${id} in words: ${vars.map((x) => `${x.group.toLowerCase()} ${x.label.toLowerCase()} ${text(x)}`).join(', ')}`);
    });
  };

  const init = () => document.querySelectorAll('[data-props]').forEach(build);
  if (document.readyState === 'complete') init(); else document.addEventListener('DOMContentLoaded', init);
})();
