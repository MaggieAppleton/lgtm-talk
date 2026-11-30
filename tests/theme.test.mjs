// Theme runtime: the jig's contrast algorithm and custom grounds. Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME, runtime, themeOf, isLegacyBackground, setActiveTheme, PALETTE_SLOTS } from '../js/theme.js';

const P = THEME.palette;

test('role grounds give the approved text, label, mark and smallMark colours', () => {
  for (const [role, choice] of Object.entries(THEME.spec.roles)) {
    const c = runtime.colours(P[choice.ground]);
    assert.equal(c.fg, P[choice.text], role);
    assert.equal(c.label, P[choice.label], role);
    assert.equal(c.mark, THEME.roles[role].mark, role);
    assert.equal(c.smallMark, THEME.roles[role].smallMark, role);
    // a3 when contrast >= 1.5 (title/section/content/diagram); falls back to big mark on transition (a2 sage).
    assert.equal(c.smallMark, role === 'transition' ? c.mark : P.a3, role);
  }
});

test('a custom ground gets colours by contrast, skipping an accent equal to it', () => {
  assert.deepEqual(runtime.colours('#f6f3ee'), { ...runtime.colours('#F6F3EE') });
  const onA2 = runtime.colours(P.a2.toLowerCase());
  assert.ok(!onA2.marks.includes(P.a2));
  assert.equal(onA2.fg, P.ink);
  // a3 (#E0A85A) has < 1.5 contrast on a2 (#9CB9B7), so smallMark falls back to marks[0] (#673C34).
  assert.equal(onA2.smallMark, onA2.mark);
  // When the ground IS a3, smallMark also falls back to the contrasting big mark.
  const onA3 = runtime.colours(P.a3.toLowerCase());
  assert.equal(onA3.smallMark, onA3.mark);
  assert.notEqual(onA3.smallMark, P.a3);
  assert.equal(runtime.colours('#000').fg, P.paper);
  assert.equal(runtime.colours('#000').smallMark, P.a3);
  assert.equal(runtime.colours('nonsense'), null);
});

test('legacy white and teal are defaults, other colours are custom', () => {
  for (const v of ['#ffffff', ' #FFF ', 'White', '#0F3B3A']) assert.ok(isLegacyBackground(v), v);
  for (const v of ['#f6f3ee', '#16181d', '#e3eefb', '']) assert.ok(!isLegacyBackground(v), v);
  assert.equal(themeOf({ kind: 'divider', background: '#0f3b3a' }).background, THEME.roles.section.bg);
});

// A stand-in section: enough of classList, dataset and style for applyCustom().
const section = (classes, bg, role) => {
  const props = new Map();
  return {
    classList: Object.assign(new Set(classes), {
      contains(c) { return this.has(c); },
      remove(...c) { c.forEach((x) => this.delete(x)); },
      add(...c) { c.forEach((x) => Set.prototype.add.call(this, x)); },
    }),
    dataset: { backgroundColor: bg, themeRole: role },
    style: {
      setProperty: (k, v) => props.set(k, v),
      getPropertyValue: (k) => props.get(k) || '',
      removeProperty: (k) => props.delete(k),
    },
    props,
  };
};

test('applyCustom colours a valid custom ground, preserves slot overrides, and falls back for invalid ground', () => {
  const ok = section(['theme', 'role-title', 'custom-bg'], '#f6f3ee', 'title');
  runtime.applyCustom(ok);
  assert.ok(ok.classList.has('custom-bg') && ok.classList.has('on-light'));
  assert.equal(ok.props.get('--slide-fg'), P.ink);
  assert.equal(ok.props.get('--slide-label'), P.a1);
  assert.equal(ok.props.get('--slide-small-mark'), P.a3);

  // Per-slide semantic overrides (var(--theme-...)) survive applyCustom on a custom ground.
  const overridden = section(['theme', 'role-content', 'custom-bg'], P.ink, 'content');
  overridden.props.set('--slide-small-mark', 'var(--theme-a2)');
  overridden.props.set('--slide-label', 'var(--theme-paper)');
  runtime.applyCustom(overridden);
  assert.equal(overridden.props.get('--slide-small-mark'), 'var(--theme-a2)');
  assert.equal(overridden.props.get('--slide-label'), 'var(--theme-paper)');

  const bad = section(['theme', 'role-title', 'custom-bg'], 'nope', 'title');
  bad.props.set('--slide-bg', 'nope');
  bad.props.set('--slide-small-mark', P.a3);
  runtime.applyCustom(bad);
  assert.ok(!bad.classList.has('custom-bg') && bad.classList.has('on-dark'));
  assert.equal(bad.dataset.backgroundColor, THEME.roles.title.bg);
  assert.equal(bad.props.size, 0);

  const plain = section(['theme', 'role-content', 'on-light'], THEME.roles.content.bg, 'content');
  runtime.applyCustom(plain);
  assert.deepEqual([...plain.classList], ['theme', 'role-content', 'on-light']);
});

test('palette slot tokens resolve dynamically via themeOf and applyCustom', () => {
  assert.deepEqual(PALETTE_SLOTS, ['paper', 'ink', 'a1', 'a2', 'a3']);
  try {
    setActiveTheme(runtime.resolveDeckTheme({ preset: 'oxblood' }));
    const a2 = themeOf({ kind: 'text', background: 'a2' });
    assert.equal(a2.slot, 'a2');
    assert.equal(a2.custom, true);
    assert.equal(a2.background, '#C9A66B');

    // Missing a3 on Stone & rust falls back to a1.
    setActiveTheme(runtime.resolveDeckTheme({ preset: 'stone' }));
    const a3 = themeOf({ kind: 'text', background: 'a3' });
    assert.equal(a3.slot, 'a3');
    assert.equal(a3.background, '#A4472B');

    const s = section(['theme', 'role-content', 'custom-bg'], '#9cb9b7', 'content');
    s.dataset.backgroundSlot = 'a2';
    runtime.applyCustom(s, runtime.resolveDeckTheme({ preset: 'oxblood' }));
    assert.equal(s.dataset.backgroundColor, '#C9A66B');
    assert.equal(s.props.get('--slide-bg'), '#C9A66B');
    assert.ok(s.classList.has('on-light'));
  } finally {
    setActiveTheme(null);
  }
});

test('clearMarks skips user-positioned marks (.has-box) while still clearing colliding default marks', () => {
  const makeClassList = (...init) => Object.assign(new Set(init), {
    contains(c) { return this.has(c); },
    add(...c) { c.forEach((x) => Set.prototype.add.call(this, x)); },
    remove(...c) { c.forEach((x) => this.delete(x)); },
  });
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const movedMark = { classList: makeClassList('theme-mark', 'is-label', 'has-box'), getBoundingClientRect: () => rect(100, 100, 24, 24) };
  const defaultMark = { classList: makeClassList('theme-mark', 'is-label'), getBoundingClientRect: () => rect(100, 100, 24, 24) };
  const mediaBlock = {
    classList: makeClassList('media-frame'),
    matches: (sel) => sel.includes('.media-frame'),
    getBoundingClientRect: () => rect(90, 90, 200, 200),
  };
  const fakeSection = {
    children: [mediaBlock],
    querySelectorAll: () => [movedMark, defaultMark],
    getBoundingClientRect: () => rect(0, 0, 1280, 720),
  };
  const cleared = runtime.clearMarks(fakeSection);
  assert.equal(cleared, 1);
  assert.equal(movedMark.classList.contains('is-cleared'), false);
  assert.equal(defaultMark.classList.contains('is-cleared'), true);
});
