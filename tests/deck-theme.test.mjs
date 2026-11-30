// Deck colour schemes (deck.theme): presets, rhythms, slot and hex grounds, contrast and live application.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME, runtime } from '../js/theme.js';

const { PRESETS, RHYTHMS, SLOTS, resolveDeckTheme, normalizeDeckTheme, schemePalette, themeVars, applyDeckTheme, ratio } = runtime;
const ROLES = THEME.roleOrder;

test('no deck.theme resolves to exactly the generated default', () => {
  for (const t of [undefined, null, {}, { preset: 'default' }, { palette: { paper: THEME.palette.paper.toLowerCase() } }]) {
    const r = resolveDeckTheme(t);
    assert.equal(r.custom, false);
    assert.equal(r.preset, 'default');
    assert.deepEqual(r.palette, THEME.palette);
    assert.deepEqual(r.roles, THEME.roles);
  }
  const r = resolveDeckTheme(null);
  // The placeholder and grain tints css/theme.css was generated with.
  assert.deepEqual(r.placeholders, { visual: { bg: '#D0E0D7', edge: '#7E948D' }, demo: { bg: '#EAD3B2', edge: '#AA7F47' } });
  assert.deepEqual(r.grain, { dark: '#673C34', light: '#EFEAE1' });
});

test('ten presets: the approved default and the nine curated palettes', () => {
  assert.deepEqual(Object.keys(PRESETS), ['default', 'clay', 'pine', 'aubergine', 'stone', 'oxblood', 'slate', 'olive', 'walnut', 'desert']);
  assert.equal(PRESETS.default.name, 'Walnut & sage');
  assert.deepEqual(resolveDeckTheme({ preset: 'slate' }).palette, { paper: '#E9E6DF', ink: '#1F2428', a1: '#3F5566', a2: '#B8643F', a3: '#C9B99A' });
  assert.equal(resolveDeckTheme({ preset: 'stone' }).palette.a3, undefined);
});

test('every preset and rhythm gives readable text and labels on every role', () => {
  for (const preset of Object.keys(PRESETS)) {
    for (const rhythm of Object.keys(RHYTHMS)) {
      const r = resolveDeckTheme({ preset, grounds: runtime.rhythmGrounds(rhythm) });
      for (const role of ROLES) {
        const c = r.roles[role];
        const other = c.fg === r.palette.paper ? r.palette.ink : r.palette.paper;
        assert.ok([r.palette.paper, r.palette.ink].includes(c.fg), `${preset}/${rhythm}/${role}`);
        assert.ok(ratio(c.fg, c.bg) >= ratio(other, c.bg), `${preset}/${rhythm}/${role} text`);
        assert.ok(c.label === c.fg || ratio(c.label, c.bg) >= 3.5, `${preset}/${rhythm}/${role} label`);
        assert.equal(c.dark, runtime.isDark(c.bg));
      }
    }
  }
});

test('rhythms fill grounds by role; the default rhythm is the approved one', () => {
  assert.deepEqual(runtime.rhythmGrounds('default'), { title: 'ink', section: 'a1', content: 'paper', diagram: 'paper', transition: 'a2' });
  const r = resolveDeckTheme({ preset: 'pine', grounds: runtime.rhythmGrounds('inverse') });
  assert.equal(r.roles.content.bg, '#22271F');
  assert.equal(r.roles.content.fg, '#ECE9DD');
  assert.equal(r.roles.title.bg, '#ECE9DD');
  assert.equal(resolveDeckTheme({ grounds: runtime.rhythmGrounds('colour') }).roles.transition.bg, THEME.palette.a1);
});

test('a ground can be any slot or any hex; a missing slot falls back to paper', () => {
  const r = resolveDeckTheme({ preset: 'oxblood', grounds: { content: 'a3', section: '#0a1b2c' } });
  assert.equal(r.roles.content.bg, '#7E9EA3');
  assert.equal(r.roles.section.bg, '#0A1B2C');
  assert.equal(r.roles.section.ground, '#0A1B2C');
  assert.equal(r.roles.section.fg, '#EFE4CF');
  assert.equal(resolveDeckTheme({ preset: 'stone', grounds: { title: 'a3' } }).roles.title.bg, '#E6E1D6');
});

test('a palette edit recalculates contrast on every role that uses it', () => {
  const r = resolveDeckTheme({ palette: { paper: '#1A1A1A' } });
  assert.equal(r.roles.content.bg, '#1A1A1A');
  assert.equal(r.roles.content.dark, true);
  // Paper is now the darkest colour, so text on it is whichever of paper and ink contrasts more: ink.
  assert.equal(r.roles.content.fg, THEME.palette.ink);
  assert.equal(r.placeholders.visual.bg, '#5B6D6A'); // 45% of the way from #1A1A1A to Accent 2
  assert.equal(r.grain.light, '#1A1A1A');
  // Accent 2 recoloured: the title's label follows.
  assert.equal(resolveDeckTheme({ palette: { a2: '#FFCC00' } }).roles.title.label, '#FFCC00');
});

test('normalizeDeckTheme keeps only what differs from each preset and default rhythm, migrating legacy palette', () => {
  assert.equal(normalizeDeckTheme(null), null);
  assert.equal(normalizeDeckTheme({ preset: 'default', palette: { ink: '#2b201a' }, grounds: { title: 'ink' } }), null);
  assert.deepEqual(
    normalizeDeckTheme({ preset: 'pine', palette: { paper: '#ece9dd', a1: '#abcdef' }, grounds: { content: 'ink', title: 'ink', diagram: '#aabbcc' } }),
    { preset: 'pine', palettes: { pine: { a1: '#ABCDEF' } }, grounds: { content: 'ink', diagram: '#AABBCC' } },
  );
  // Existing slides.json with flat palette (like Maggie's walnut teal) migrates cleanly into palettes[preset].
  assert.deepEqual(
    normalizeDeckTheme({ preset: 'walnut', palette: { a2: '#87c3c4' } }),
    { preset: 'walnut', palettes: { walnut: { a2: '#87C3C4' } } },
  );
  // Unknown or invalid parts are dropped.
  assert.deepEqual(
    normalizeDeckTheme({ preset: 'nope', palette: { paper: 'red', x: '#000000' }, palettes: { nope: { a1: '#111111' } }, grounds: { content: 'a9', foo: 'ink', section: '#fff' }, extra: 1 }),
    null,
  );
});

test('per-scheme colour edits survive switching presets and drive each preset preview strip', () => {
  // Start with legacy walnut edit, switch to pine, edit pine, switch back to walnut.
  let theme = normalizeDeckTheme({ preset: 'walnut', palette: { a2: '#87C3C4' } });
  theme = normalizeDeckTheme({ ...theme, preset: 'pine' });
  assert.equal(resolveDeckTheme(theme).palette.a2, PRESETS.pine.palette.a2);
  assert.equal(schemePalette('walnut', theme).a2, '#87C3C4');

  theme = normalizeDeckTheme({ ...theme, palettes: { ...theme.palettes, pine: { paper: '#FBF9F4', a1: '#2A5C48' } } });
  assert.equal(schemePalette('pine', theme).paper, '#FBF9F4');
  assert.equal(schemePalette('walnut', theme).a2, '#87C3C4');

  theme = normalizeDeckTheme({ ...theme, preset: 'walnut' });
  const resolvedWalnut = resolveDeckTheme(theme);
  assert.equal(resolvedWalnut.palette.a2, '#87C3C4');
  assert.equal(resolvedWalnut.custom, true);

  // Switching to untouched default keeps inactive edits saved, while resolving as default (custom: false).
  const onDefault = normalizeDeckTheme({ ...theme, preset: 'default' });
  assert.deepEqual(onDefault, { palettes: { pine: { paper: '#FBF9F4', a1: '#2A5C48' }, walnut: { a2: '#87C3C4' } } });
  assert.equal(resolveDeckTheme(onDefault).custom, false);
  assert.deepEqual(resolveDeckTheme(onDefault).palette, THEME.palette);
});

test('themeVars lists palette, placeholders, grain and every role', () => {
  const vars = Object.fromEntries(themeVars(resolveDeckTheme({ preset: 'stone' })));
  assert.equal(vars['--theme-paper'], '#E6E1D6');
  assert.equal(vars['--theme-a3'], undefined);
  // Diagrams still get a third accent and readable text on every accent.
  assert.equal(vars['--theme-a3-fill'], '#AC755E');
  assert.deepEqual(['a1', 'a2', 'a3'].map((k) => vars[`--theme-on-${k}`]), ['#E6E1D6', '#26231F', '#26231F']);
  assert.equal(vars['--ink'], '#26231F');
  for (const role of ROLES) for (const k of ['bg', 'fg', 'label', 'mark', 'small-mark']) assert.ok(vars[`--role-${role}-${k}`], `${role} ${k}`);
  assert.ok(vars['--visual'] && vars['--demo-edge'] && vars['--grain-dark'] && vars['--grain-light']);
});

test('deck.theme.smallMark defaults to a3, supports match or any slot, and falls back on matching grounds', () => {
  assert.equal(normalizeDeckTheme({ smallMark: 'a3' }), null);
  assert.deepEqual(normalizeDeckTheme({ smallMark: 'match' }), { smallMark: 'match' });
  assert.deepEqual(normalizeDeckTheme({ smallMark: 'a1' }), { smallMark: 'a1' });
  assert.equal(normalizeDeckTheme({ smallMark: 'bogus' }), null);

  const matched = resolveDeckTheme({ smallMark: 'match' });
  assert.equal(matched.custom, true);
  assert.equal(matched.smallMark, 'match');
  for (const role of ROLES) assert.equal(matched.roles[role].smallMark, matched.roles[role].mark, role);

  // On a ground equal to a3, default a3 smallMark falls back to the contrasting big mark.
  const onA3 = resolveDeckTheme({ grounds: { content: 'a3' } });
  assert.equal(onA3.roles.content.smallMark, onA3.roles.content.mark);
  assert.notEqual(onA3.roles.content.smallMark, THEME.palette.a3);

  // Four-colour Stone & rust derives a3 via accentFill.
  const stone = resolveDeckTheme({ preset: 'stone' });
  assert.equal(stone.roles.title.smallMark, '#AC755E');
  assert.equal(stone.roles.content.smallMark, '#AC755E');
});

// A stand-in root and sections: enough of classList, dataset, style and querySelectorAll for applyDeckTheme().
const classes = (list) => Object.assign(new Set(list), {
  contains(c) { return this.has(c); },
  remove(...c) { c.forEach((x) => this.delete(x)); },
  add(...c) { c.forEach((x) => Set.prototype.add.call(this, x)); },
});
const node = (list, dataset = {}) => {
  const props = new Map();
  return {
    classList: classes(list), dataset, props,
    style: {
      setProperty: (k, v) => props.set(k, v),
      getPropertyValue: (k) => props.get(k) || '',
      removeProperty: (k) => props.delete(k),
    },
  };
};

test('applyDeckTheme recolours a live view in place, and removing the theme restores the default', () => {
  const content = node(['theme', 'role-content', 'on-light'], { themeRole: 'content', backgroundColor: THEME.roles.content.bg });
  const custom = node(['theme', 'role-title', 'custom-bg', 'on-light'], { themeRole: 'title', backgroundColor: '#f6f3ee' });
  const root = { ...node([]), querySelectorAll: () => [content, custom], matches: () => false };

  const t = applyDeckTheme(root, { preset: 'pine', grounds: { content: 'ink' } });
  assert.equal(root.dataset.deckTheme, 'pine');
  assert.equal(root.props.get('--role-content-bg'), '#22271F');
  assert.equal(root.props.get('--theme-paper'), '#ECE9DD');
  assert.equal(content.dataset.backgroundColor, '#22271F');
  assert.ok(content.classList.has('on-dark') && !content.classList.has('on-light'));
  // A custom ground keeps its colour and takes text, label and mark from the new palette.
  assert.ok(custom.classList.has('custom-bg') && custom.classList.has('on-light'));
  assert.equal(custom.props.get('--slide-fg'), t.palette.ink);
  assert.equal(custom.props.get('--slide-label'), '#44513D');

  applyDeckTheme(root, null);
  assert.equal(root.dataset.deckTheme, undefined);
  assert.equal(root.props.size, 0);
  assert.equal(content.dataset.backgroundColor, THEME.roles.content.bg);
  assert.ok(content.classList.has('on-light') && !content.classList.has('on-dark'));
  assert.equal(custom.props.get('--slide-label'), THEME.palette.a1);
});

test('applyDeckTheme dynamically resolves data-background-slot slides across scheme switches and edits', () => {
  const slotA2 = node(['theme', 'role-content', 'custom-bg', 'on-light'], { themeRole: 'content', backgroundColor: THEME.palette.a2, backgroundSlot: 'a2' });
  const slotInk = node(['theme', 'role-diagram', 'custom-bg', 'on-dark'], { themeRole: 'diagram', backgroundColor: THEME.palette.ink, backgroundSlot: 'ink' });
  const slotA3 = node(['theme', 'role-content', 'custom-bg', 'on-light'], { themeRole: 'content', backgroundColor: THEME.palette.a3, backgroundSlot: 'a3' });
  const literal = node(['theme', 'role-diagram', 'custom-bg', 'on-light'], { themeRole: 'diagram', backgroundColor: '#ecedf1' });
  const root = { ...node([]), querySelectorAll: () => [slotA2, slotInk, slotA3, literal], matches: () => false };

  // Switch to Pine & lichen: slot backgrounds update to Pine's palette while literal hex stays fixed.
  applyDeckTheme(root, { preset: 'pine' });
  assert.equal(slotA2.dataset.backgroundColor, '#A8AF8A');
  assert.equal(slotA2.props.get('--slide-bg'), '#A8AF8A');
  assert.ok(slotA2.classList.has('custom-bg') && slotA2.classList.has('on-light'));
  assert.equal(slotInk.dataset.backgroundColor, '#22271F');
  assert.equal(slotInk.props.get('--slide-bg'), '#22271F');
  assert.ok(slotInk.classList.has('on-dark') && !slotInk.classList.has('on-light'));
  assert.equal(slotA3.dataset.backgroundColor, '#B98B47');
  assert.equal(literal.dataset.backgroundColor, '#ecedf1');
  assert.equal(literal.props.get('--slide-bg'), '#ecedf1');

  // Switch to Stone & rust (no a3): slotA3 falls back gracefully to a1 (#A4472B, dark).
  applyDeckTheme(root, { preset: 'stone' });
  assert.equal(slotA3.dataset.backgroundColor, '#A4472B');
  assert.equal(slotA3.props.get('--slide-bg'), '#A4472B');
  assert.ok(slotA3.classList.has('on-dark'));

  // Editing a2 to a dark colour flips on-light -> on-dark and updates text contrast live.
  applyDeckTheme(root, { preset: 'pine', palettes: { pine: { a2: '#1A2420' } } });
  assert.equal(slotA2.dataset.backgroundColor, '#1A2420');
  assert.equal(slotA2.props.get('--slide-fg'), '#ECE9DD');
  assert.ok(slotA2.classList.has('on-dark') && !slotA2.classList.has('on-light'));

  // Returning to default restores Walnut & sage slot colours, including a3.
  applyDeckTheme(root, null);
  assert.equal(slotA2.dataset.backgroundColor, THEME.palette.a2);
  assert.ok(slotA2.classList.has('on-light'));
  assert.equal(slotA3.dataset.backgroundColor, THEME.palette.a3);
});

test('deck.theme.grain normalizes, resolves per-tone grain variables, and cleans up on reset', () => {
  // All-default grain drops out completely.
  assert.equal(
    normalizeDeckTheme({
      grain: { light: { amount: 30, light: 10.8, blend: 'soft-light', tint: 'a1', lightTint: 'paper', scale: 100 } },
    }),
    null,
  );
  // Only non-default settings are persisted.
  const norm = normalizeDeckTheme({
    grain: {
      light: { amount: 55, light: 0, blend: 'multiply', tint: 'ink', scale: 100 },
      dark: { amount: 30, light: 18, blend: 'soft-light', lightTint: 'a2', scale: 150 },
    },
  });
  assert.deepEqual(norm, {
    grain: {
      light: { amount: 55, light: 0, blend: 'multiply', tint: 'ink' },
      dark: { light: 18, lightTint: 'a2', scale: 150 },
    },
  });

  // Resolving grain-only theme marks custom: true and keeps legacy r.grain intact.
  const resolved = resolveDeckTheme(norm);
  assert.equal(resolved.custom, true);
  assert.deepEqual(resolved.grain, { dark: THEME.palette.a1, light: THEME.palette.paper });
  assert.equal(resolved.grainTuning.light.darkColour, THEME.palette.ink);
  assert.equal(resolved.grainTuning.dark.lightColour, THEME.palette.a2);

  // applyDeckTheme sets all 12 per-tone grain vars and removes them cleanly when reset.
  const root = { ...node([]), querySelectorAll: () => [], matches: () => false };
  applyDeckTheme(root, norm);
  assert.equal(root.dataset.deckTheme, 'default');
  assert.equal(root.props.get('--grain-light-dark-opacity'), '0.55');
  assert.equal(root.props.get('--grain-light-light-opacity'), '0');
  assert.equal(root.props.get('--grain-light-blend'), 'multiply');
  assert.equal(root.props.get('--grain-light-dark-tint'), THEME.palette.ink);
  assert.equal(root.props.get('--grain-light-scale'), '170.6667px');
  assert.equal(root.props.get('--grain-dark-light-opacity'), '0.18');
  assert.equal(root.props.get('--grain-dark-light-tint'), THEME.palette.a2);
  assert.equal(root.props.get('--grain-dark-scale'), '256px');

  // Four-colour palette (stone) gracefully falls back when a3 is selected.
  const stone = resolveDeckTheme({ preset: 'stone', grain: { light: { tint: 'a3' }, dark: { lightTint: 'a3' } } });
  assert.equal(stone.grainTuning.light.darkColour, stone.palette.a1);
  assert.equal(stone.grainTuning.dark.lightColour, stone.palette.paper);

  applyDeckTheme(root, null);
  assert.equal(root.dataset.deckTheme, undefined);
  assert.equal(root.props.size, 0);
});
