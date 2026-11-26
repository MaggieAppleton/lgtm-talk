// LGTM palette jig: vector mark library. Every shape is drawn in a -1..1 box (y down) as one path, filled
// with evenodd so optional centre holes cut through. Irregular stars take a wobble (0..1) and a seed, so the
// same settings always draw the same shape.
(() => {
  const Pal = (window.Pal = window.Pal || {});
  const f = (n) => (Math.abs(n) < 1e-4 ? "0" : n.toFixed(3).replace(/\.?0+$/, ""));
  const P = (r, a) => `${f(r * Math.cos(a))},${f(r * Math.sin(a))}`;
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const circle = (r, cx = 0, cy = 0) => `M${f(cx - r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx + r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx - r)},${f(cy)}Z`;

  // Rays around a centre. Without bw, rays meet at valleys (radius `inner`); with bw, rays of base half-width bw
  // grow out of a round core of radius `inner`. tw gives blunt tips; pattern scales ray lengths in turn.
  const star = ({ n, inner, bw = 0, tw = 0, len = 1, pattern = [1], angJ = 0.3, lenJ = 0.25 }) => ({ wob = 0, seed = 1 }) => {
    const r = rng(seed * 7919 + n), step = (2 * Math.PI) / n, angs = [], lens = [];
    for (let i = 0; i < n; i++) {
      angs.push(-Math.PI / 2 + i * step + (r() - 0.5) * angJ * wob * step);
      lens.push(len * pattern[i % pattern.length] * (1 - lenJ * wob * r()));
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = angs[i], L = lens[i], ta = tw / L, next = i + 1 < n ? angs[i + 1] : angs[0] + 2 * Math.PI;
      if (bw) {
        const h = Math.asin(Math.min(0.95, bw / inner)), from = a + h, span = next - h - from;
        pts.push(P(inner, a - h), P(L, a - ta), P(L, a + ta), P(inner, a + h));
        const k = span > 0 ? Math.ceil(span / 0.18) - 1 : 0;
        for (let j = 1; j <= k; j++) pts.push(P(inner, from + (span * j) / (k + 1)));
      } else {
        pts.push(P(L, a - ta));
        if (ta) pts.push(P(L, a + ta));
        pts.push(P(inner, (a + next) / 2));
      }
    }
    return `M${pts.join("L")}Z`;
  };
  // Separate spokes around a round core (a radial burst that does not touch its centre).
  const spokes = ({ wob = 0, seed = 1 }) => {
    const r = rng(seed * 104729), n = 16, out = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * 2 * Math.PI, r0 = 0.44, r1 = 1 - 0.3 * wob * r();
      out.push(`M${P(r0, a - 0.035 / r0)}L${P(r1, a - 0.05 / r1)}L${P(r1, a + 0.05 / r1)}L${P(r0, a + 0.035 / r0)}Z`);
    }
    return out.join("") + circle(0.25);
  };
  const capsule = (x1, x2, y, r) => `M${f(x1 + r)},${f(y - r)}H${f(x2 - r)}A${r},${r} 0 0 1 ${f(x2 - r)},${f(y + r)}H${f(x1 + r)}A${r},${r} 0 0 1 ${f(x1 + r)},${f(y - r)}Z`;
  const turn90 = (pts, k) => pts.map(([x, y]) => { for (let i = 0; i < k; i++) [x, y] = [-y, x]; return `${f(x)},${f(y)}`; });

  // soft: width of a same-colour round stroke that inks the tips. hole: radius of the optional centre cut.
  const LIB = [
    { id: "asterisk", name: "Ink asterisk", kind: "star", soft: 0.07, hole: 0.075, wobble: 60, draw: star({ n: 8, inner: 0.15, tw: 0.03, len: 0.97, angJ: 0.45, lenJ: 0.3 }) },
    { id: "print", name: "Print asterisk", kind: "star", soft: 0.1, hole: 0.13, wobble: 50, draw: star({ n: 6, inner: 0.34, tw: 0.14, len: 0.95, angJ: 0.35, lenJ: 0.22 }) },
    { id: "compass", name: "Compass", kind: "star", soft: 0.02, hole: 0, wobble: 0, draw: star({ n: 8, inner: 0.12, len: 1, pattern: [1, 0.46], angJ: 0.2, lenJ: 0.15 }) },
    { id: "sunburst", name: "Long-ray burst", kind: "star", soft: 0.06, hole: 0.16, wobble: 0, draw: star({ n: 8, inner: 0.34, bw: 0.09, tw: 0.06, len: 0.98, angJ: 0.3, lenJ: 0.2 }) },
    { id: "gear", name: "Cog sun", kind: "star", soft: 0.05, hole: 0.22, wobble: 0, draw: star({ n: 12, inner: 0.5, bw: 0.085, tw: 0.05, len: 0.95, angJ: 0.25, lenJ: 0.15 }) },
    { id: "spur", name: "Blunt five", kind: "star", soft: 0.08, hole: 0.14, wobble: 45, draw: star({ n: 5, inner: 0.3, bw: 0.17, tw: 0.09, len: 1, angJ: 0.5, lenJ: 0.3 }) },
    { id: "sawtooth", name: "Sawtooth", kind: "star", soft: 0, hole: 0.3, wobble: 0, draw: star({ n: 12, inner: 0.7, len: 1, angJ: 0.2, lenJ: 0.12 }) },
    { id: "radial", name: "Spoked ring", kind: "star", soft: 0.04, hole: 0.12, wobble: 0, draw: spokes },
    { id: "arch", name: "Arch", kind: "geo", soft: 0, hole: true, draw: ({ hole }) => "M-0.62,1V-0.38A0.62,0.62 0 0 1 0.62,-0.38V1Z" + (hole ? "M-0.3,1V-0.1A0.3,0.3 0 0 1 0.3,-0.1V1Z" : "") },
    { id: "half", name: "Half disc", kind: "geo", soft: 0, hole: true, draw: ({ hole }) => "M-1,0.5A1,1 0 0 1 1,0.5Z" + (hole ? "M-0.46,0.5A0.46,0.46 0 0 1 0.46,0.5Z" : "") },
    { id: "quarters", name: "Quarters", kind: "geo", soft: 0, hole: 0, draw: () => { const g = 0.06, r = 0.88, c = g + r * 0.42; return `M${-g},${-g}H${f(-g - r)}A${r},${r} 0 0 1 ${-g},${f(-g - r)}Z` + `M${-g},${g}V${f(g + r)}A${r},${r} 0 0 1 ${f(-g - r)},${g}Z` + `M${g},${g}H${f(g + r)}A${r},${r} 0 0 1 ${g},${f(g + r)}Z` + circle(r * 0.34, c, -c); } },
    { id: "leaf", name: "Leaf pair", kind: "geo", soft: 0, hole: 0, draw: () => "M-0.9,-0.08C-0.9,-0.6 -0.4,-0.92 0.9,-0.92C0.9,-0.4 0.4,-0.08 -0.9,-0.08Z" + "M0.9,0.08C0.9,0.6 0.4,0.92 -0.9,0.92C-0.9,0.4 -0.4,0.08 0.9,0.08Z" },
    { id: "pinwheel", name: "Pinwheel", kind: "geo", soft: 0, hole: 0, draw: () => [0, 1, 2, 3].map((k) => { const [a, b, c, d, e] = turn90([[0, -0.95], [0.6, -0.95], [0.75, -0.3], [0, 0], [0, 0]], k); return `M${e}L${a}C${b} ${c} ${d}Z`; }).join("") },
    { id: "pills", name: "Stacked pills", kind: "geo", soft: 0, hole: 0, draw: () => capsule(-0.95, 0.35, -0.64, 0.27) + capsule(-0.5, 0.95, 0, 0.27) + capsule(-0.95, 0.6, 0.64, 0.27) },
    { id: "tulip", name: "Tulip", kind: "geo", soft: 0, hole: 0, draw: () => "M0,-0.9C0.3,-0.6 0.35,-0.3 0.3,-0.1C0.5,-0.35 0.7,-0.45 0.88,-0.5C0.92,0.3 0.5,0.86 0,0.86C-0.5,0.86 -0.92,0.3 -0.88,-0.5C-0.7,-0.45 -0.5,-0.35 -0.3,-0.1C-0.35,-0.3 -0.3,-0.6 0,-0.9Z" },
  ];
  const BY = Object.fromEntries(LIB.map((s) => [s.id, s]));
  const cache = new Map();
  const path = (id, { hole = false, wobble, seed = 1 } = {}) => {
    const s = BY[id]; if (!s) return "";
    const wob = (wobble ?? s.wobble ?? 0) / 100, h = !!(hole && s.hole), k = `${id}|${h}|${wob}|${wob ? seed : 0}`;
    if (!cache.has(k)) {
      let d = s.draw({ hole: h, wob, seed });
      if (h && typeof s.hole === "number") d += circle(s.hole);
      cache.set(k, d);
    }
    return cache.get(k);
  };
  // One mark as inline SVG. o: { colour, style: "fill" | "outline", hole, wobble, seed, cls, css }.
  const svg = (id, o = {}) => {
    const s = BY[id]; if (!s) return "";
    const c = o.colour || "currentColor", join = s.soft || s.kind === "geo" ? "round" : "miter";
    const paint = o.style === "outline"
      ? `fill="none" stroke="${c}" stroke-width="0.085" stroke-linejoin="${join}"`
      : `fill="${c}"${s.soft ? ` stroke="${c}" stroke-width="${s.soft}" stroke-linejoin="round"` : ""}`;
    return `<svg class="${o.cls || "pal-mark"}" viewBox="-1 -1 2 2"${o.css ? ` style="${o.css}"` : ""} aria-hidden="true"><path d="${path(id, o)}" fill-rule="evenodd" ${paint}/></svg>`;
  };
  Pal.shapes = { LIB, BY, svg, path, canHole: (id) => !!BY[id]?.hole, canWobble: (id) => BY[id]?.wobble != null && BY[id]?.kind === "star" };
})();
