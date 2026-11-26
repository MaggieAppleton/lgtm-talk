// Build the deck theme from theme/spec.json: node theme/build.mjs
// Writes js/theme-data.js (shared by JS and build.py), css/theme.css and the grain masks in assets/theme/.
// Shapes and grain come from the palette jig's own code (design/palette-shapes.js, design/palette-grain.js), run
// here with a minimal canvas stand-in, so the deck draws exactly what was chosen. No dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const write = (p, s) => { writeFileSync(new URL(p, root), s); console.log('wrote', p); };
const spec = JSON.parse(read('theme/spec.json'));
const K = spec.deckWidth / spec.jigWidth;
const px = (n) => `${+(n * K).toFixed(4)}px`;

// ---- PNG (RGBA, 8 bit) ----
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---- Run the jig's shape and grain modules ----
const canvas = () => {
  let image = null;
  const c = {
    width: 0, height: 0,
    getContext: () => ({
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img) => { image = img; },
    }),
    toDataURL: () => `data:image/png;base64,${png(image.width, image.height, image.data).toString('base64')}`,
  };
  return c;
};
const sandbox = { Math, Float32Array, Uint8ClampedArray, Array, Object, Map, String, Number };
sandbox.window = sandbox;
sandbox.document = { createElement: () => canvas() };
vm.createContext(sandbox);
for (const f of ['design/palette-shapes.js', 'design/palette-grain.js', 'js/theme-runtime.js']) vm.runInContext(read(f), sandbox, { filename: f });
const { shapes: S, grain: G } = sandbox.Pal;
const R = sandbox.DeckThemeRuntime;

// ---- Grain masks ----
if (spec.grain.tile !== G.TILE) throw new Error(`Jig grain tile is ${G.TILE}px, spec says ${spec.grain.tile}`);
const tile = G.tile(spec.grain.type);
if (tile.dark === 'none') throw new Error('Grain tile failed to draw');
mkdirSync(new URL('assets/theme/', root), { recursive: true });
for (const side of ['dark', 'light']) {
  const b64 = tile[side].match(/base64,([^']+)/)[1];
  writeFileSync(new URL(`assets/theme/grain-${spec.grain.type}-${side}.png`, root), Buffer.from(b64, 'base64'));
  console.log(`wrote assets/theme/grain-${spec.grain.type}-${side}.png`);
}

// ---- Roles: the jig's contrast algorithm, checked against the approved choice ----
const P = Object.fromEntries(Object.entries(spec.palette).map(([k, v]) => [k, R.normHex(v)]));
const roles = {};
for (const [role, r] of Object.entries(spec.roles)) {
  const c = R.colours(P[r.ground], P);
  if (c.fg !== P[r.text] || c.label !== P[r.label]) throw new Error(`${role}: contrast gives text ${c.fg} label ${c.label}, spec says ${r.text} ${r.label}`);
  const markKey = spec.shapes.look[spec.shapes.set[0]].colour;
  const mark = markKey !== 'auto' && P[markKey] && R.ratio(P[markKey], c.bg) >= 1.2 ? P[markKey] : c.marks[0];
  roles[role] = { ground: r.ground, bg: c.bg, fg: c.fg, label: c.label, mark, dark: c.dark, use: spec.uses[role] };
}

// ---- Marks: the selected set's primary shape, as the jig draws it (seed 1 for the first mark) ----
const primary = spec.shapes.set[0];
const look = spec.shapes.look[primary];
const svg = (cls, colour) => S.svg(primary, { style: look.style, hole: look.hole, wobble: look.wobble, seed: 1, colour, cls });
const p = spec.placement;
const markW = p.size * (look.scale / 100);
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
const ph = Object.fromEntries(Object.entries(spec.placeholders).map(([k, v]) => [k, { bg: mix(P.paper, P[v.accent], v.tint / 100), edge: mix(P[v.accent], P.ink, v.edge / 100) }]));

const data = {
  spec,
  palette: P,
  roleOrder: Object.keys(spec.roles),
  roles,
  legacyBackgrounds: spec.legacyBackgrounds,
  marks: { clearPad: +(p.clearPad * K).toFixed(4) },
  decor: {
    margin: svg('theme-mark is-margin', 'currentColor'),
    label: svg('theme-mark is-label', 'currentColor'),
  },
};
const json = JSON.stringify(data, null, 2);
write('js/theme-data.js', `// Generated by theme/build.mjs from theme/spec.json. Do not edit; run node theme/build.mjs.\n// build.py reads the JSON after the first "=".\nglobalThis.DECK_THEME = ${json};\n`);

// ---- CSS ----
const labelMask = `url("data:image/svg+xml,${encodeURIComponent(S.svg(primary, { style: look.style, hole: look.hole, wobble: look.wobble, seed: 1, colour: '#000', cls: 'm' }).replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'))}")`;
const g = spec.grain;
const css = `/* Generated by theme/build.mjs from theme/spec.json. Do not edit; run node theme/build.mjs.
   Approved palette, role grounds, grain and marks. Units: px at 1280x720 (jig px x 2/3). See docs/palette.md. */
:root {
${Object.entries(P).map(([k, v]) => `  --theme-${k}: ${v};`).join('\n')}
  --visual: ${ph.visual.bg};
  --visual-edge: ${ph.visual.edge};
  --demo: ${ph.demo.bg};
  --demo-edge: ${ph.demo.edge};
}
${Object.entries(roles).map(([r, c]) => `.reveal section.role-${r} { --slide-bg: ${c.bg}; --slide-fg: ${c.fg}; --slide-label: ${c.label}; --slide-mark: ${c.mark}; }`).join('\n')}

/* Margin mark: x ${p.x}%, y ${p.y}%, ${p.size}px at 1920 x ${look.scale}%, rotation ${p.rot + look.rot}deg, opacity ${p.opacity}%. */
.reveal .theme-mark.is-margin { left: ${p.x}%; top: ${p.y}%; width: ${px(markW)}; transform: translate(-50%, -50%) rotate(${p.rot + look.rot}deg); opacity: ${p.opacity / 100}; }
/* Label mark with no subtitle or tag to sit beside: label-sized, at the jig's label position. */
.reveal .theme-mark.is-label { left: var(--slide-pad-x); top: ${px(spec.label.inset)}; width: ${px(spec.label.size)}; transform: rotate(${look.rot}deg); }
.reveal section.mark-sub .sub::before,
.reveal section.mark-tag .media .tag::before {
  content: ""; display: inline-block; width: ${px(spec.label.size)}; height: ${px(spec.label.size)}; margin-right: ${px(spec.label.gap)};
  vertical-align: calc(0.35em - ${px(spec.label.size / 2)}); transform: rotate(${look.rot}deg); pointer-events: none;
  background: var(--slide-mark);
  -webkit-mask: ${labelMask} center / contain no-repeat; mask: ${labelMask} center / contain no-repeat;
}

/* Grain: ${g.type}, seed ${g.seed}, ${g.tile}px tiles at ${g.scale} slide px per tile pixel at 1920. Dark ${g.amount}% in ${g.tint}, ${g.blend}; light ${g.amount}% x ${g.light}% in ${g.lightTint}, ${g.lightBlend}. */
.reveal .theme-grain { -webkit-mask-size: ${px(g.tile * g.scale)}; mask-size: ${px(g.tile * g.scale)}; image-rendering: pixelated; }
.reveal .theme-grain.is-dark { background: ${P[g.tint]}; opacity: ${g.amount / 100}; mix-blend-mode: ${g.blend}; -webkit-mask-image: url("../assets/theme/grain-${g.type}-dark.png"); mask-image: url("../assets/theme/grain-${g.type}-dark.png"); }
.reveal .theme-grain.is-light { background: ${P[g.lightTint]}; opacity: ${+((g.amount / 100) * (g.light / 100)).toFixed(4)}; mix-blend-mode: ${g.lightBlend}; -webkit-mask-image: url("../assets/theme/grain-${g.type}-light.png"); mask-image: url("../assets/theme/grain-${g.type}-light.png"); }
`;
write('css/theme.css', css);
