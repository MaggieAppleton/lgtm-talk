// Deck theme runtime, shared by the editor, the live presenter, the generated index.html and theme/build.mjs.
// A classic script (no import/export) so index.html can load it from file://; ES modules import it for its
// side effect. It defines globalThis.DeckThemeRuntime and reads palette data from globalThis.DECK_THEME.
(function (root) {
  'use strict';
  const SLIDE_W = 1280;

  // ---- Colour: WCAG 2 contrast, as in design/palette-data.js ----
  const normHex = (v) => {
    let s = String(v || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
    return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null;
  };
  let probe;
  // Any CSS colour to #RRGGBB (alpha ignored). Hex works everywhere; other syntaxes need a browser canvas.
  const hexOf = (color) => {
    const hex = normHex(color);
    if (hex || typeof document === 'undefined' || !color) return hex;
    probe ||= document.createElement('canvas').getContext('2d');
    probe.fillStyle = '#010203';
    probe.fillStyle = String(color);
    const v = probe.fillStyle;
    if (v === '#010203' && String(color).trim().toLowerCase() !== '#010203') return null;
    if (v.startsWith('#')) return normHex(v);
    const m = v.match(/[\d.]+/g);
    return m ? '#' + m.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase() : null;
  };
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // The deck's existing dark threshold (on-dark / on-light classes).
  const isDark = (color) => { const hex = hexOf(color); return Boolean(hex) && lum(hex) < 0.32; };

  // The palette jig's ground() algorithm: text is whichever of paper and ink contrasts most; the label is the
  // first accent at 3.5:1 or more (else the text colour); auto marks are accents at 1.5:1 or more, most
  // contrasting first, then the text colour. Accents equal to the ground are skipped.
  function colours(bg, palette = root.DECK_THEME?.palette) {
    const ground = hexOf(bg);
    if (!ground || !palette) return null;
    const fg = [palette.paper, palette.ink].sort((a, b) => ratio(b, ground) - ratio(a, ground))[0];
    const acs = ['a1', 'a2', 'a3'].map((k) => palette[k] && normHex(palette[k])).filter((c) => c && c !== ground);
    const label = acs.find((c) => ratio(c, ground) >= 3.5) || fg;
    const marks = [...acs.filter((c) => ratio(c, ground) >= 1.5).sort((a, b) => ratio(b, ground) - ratio(a, ground)), fg];
    return { bg: ground, fg, label, mark: marks[0], marks, dark: lum(ground) < 0.32 };
  }

  // ---- Custom backgrounds ----
  // Role defaults are static classes and CSS. A custom ground gets its colours here, in every view, so the
  // generated deck and the editor use one algorithm. An unusable colour falls back to the role's ground.
  function applyCustom(section, data = root.DECK_THEME) {
    if (!section.classList.contains('custom-bg')) return;
    const raw = section.dataset.backgroundColor;
    const valid = typeof CSS === 'undefined' ? Boolean(hexOf(raw)) : CSS.supports('color', raw);
    const c = valid && colours(raw, data.palette);
    section.classList.remove('custom-bg', 'on-dark', 'on-light');
    for (const v of ['--slide-bg', '--slide-fg', '--slide-label', '--slide-mark']) section.style.removeProperty(v);
    if (!c) {
      const role = data.roles[section.dataset.themeRole] || data.roles.content;
      section.dataset.backgroundColor = role.bg;
      section.classList.add(role.dark ? 'on-dark' : 'on-light');
      return;
    }
    section.classList.add('custom-bg', c.dark ? 'on-dark' : 'on-light');
    section.style.setProperty('--slide-bg', raw);
    section.style.setProperty('--slide-fg', c.fg);
    section.style.setProperty('--slide-label', c.label);
    section.style.setProperty('--slide-mark', c.mark);
  }

  // ---- Keep marks clear of text (the jig's clearText) ----
  // Hides any mark within 16px at 1920 (10.67px at 1280) of a rendered line of text, or of a media block.
  // Needs the section laid out; works at any scale. Returns the number hidden.
  const BLOCKS = '.media, .media-frame, .custom-html';
  function clearMarks(section, data = root.DECK_THEME) {
    const marks = [...section.querySelectorAll('.theme-marks > .theme-mark')];
    marks.forEach((m) => m.classList.remove('is-cleared'));
    if (!marks.length) return 0;
    const k = section.getBoundingClientRect().width / SLIDE_W;
    if (!k) return 0;
    const pad = (data?.marks?.clearPad ?? 16 * (2 / 3)) * k;
    const text = [];
    for (const el of section.children) {
      if (el.classList.contains('theme-decor') || el.classList.contains('notes')) continue;
      if (el.matches(BLOCKS)) { text.push(el.getBoundingClientRect()); continue; }
      const range = document.createRange();
      range.selectNodeContents(el);
      text.push(...range.getClientRects());
    }
    const hit = (a, b, inset) => a.left + inset < b.right + pad && a.right - inset > b.left - pad && a.top + inset < b.bottom + pad && a.bottom - inset > b.top - pad;
    let n = 0;
    for (const m of marks) {
      const r = m.getBoundingClientRect();
      if (text.some((t) => t.width && hit(r, t, r.width * 0.14))) { m.classList.add('is-cleared'); n++; }
    }
    return n;
  }

  root.DeckThemeRuntime = { normHex, hexOf, lum, ratio, isDark, colours, applyCustom, clearMarks };
})(globalThis);
