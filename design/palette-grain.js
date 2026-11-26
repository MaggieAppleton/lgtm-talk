// LGTM palette jig: grain tiles. Each type is two seamless 256 px alpha masks, one for dark specks and one for
// light, drawn once from fixed seeds so the texture never changes between renders. Slides colour the masks with
// CSS (mask-image), so tint, blend and amount stay independent of the tile.
(() => {
  const Pal = (window.Pal = window.Pal || {});
  const N = 256;
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const canvas = () => { const c = document.createElement("canvas"); c.width = c.height = N; return [c, c.getContext("2d")]; };
  // Draw something at its position and at the wrapped copies near the edges, so the tile repeats without seams.
  const wrap = (x, y, reach, fn) => {
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      const X = x + dx, Y = y + dy;
      if (X > -reach && X < N + reach && Y > -reach && Y < N + reach) fn(X, Y);
    }
  };
  const pixels = (fn) => {
    const [c, ctx] = canvas(), img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const o = i * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = Math.round(255 * Math.max(0, Math.min(1, fn(i % N, (i / N) | 0)))); }
    ctx.putImageData(img, 0, 0);
    return c;
  };
  const blob = (ctx, x, y, rad, r) => {
    const k = 6 + ((r() * 3) | 0);
    ctx.beginPath();
    for (let i = 0; i < k; i++) { const a = (i / k) * 2 * Math.PI, d = rad * (0.65 + r() * 0.6); ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * d, y + Math.sin(a) * d); }
    ctx.closePath(); ctx.fill();
  };
  // Tileable value noise, 0..1, with octaves.
  const valueNoise = (seed, cells) => {
    const r = rng(seed), g = Array.from({ length: cells * cells }, r), s = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
      const v = (i, j) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
      const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx, b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
      return a + (b - a) * ty;
    };
  };

  const MAKERS = {
    speckle: () => {
      const r = rng(42), v = new Float32Array(N * N).map(() => (r() + r()) / 2 - 0.5);
      return [pixels((x, y) => Math.max(0, -v[y * N + x]) * 2.6), pixels((x, y) => Math.max(0, v[y * N + x]) * 2.6)];
    },
    fibre: () => {
      const draw = (seed, count, maxLen, alpha) => {
        const [c, ctx] = canvas(), r = rng(seed);
        ctx.lineCap = "round";
        for (let i = 0; i < count; i++) {
          const x = r() * N, y = r() * N, a = (r() - 0.5) * Math.PI * 0.9, len = 2 + r() ** 2 * maxLen, bend = (r() - 0.5) * len * 0.5;
          ctx.lineWidth = 0.35 + r() * 0.6;
          ctx.strokeStyle = `rgba(255,255,255,${(alpha * (0.35 + r() * 0.65)).toFixed(3)})`;
          const ex = Math.cos(a) * len, ey = Math.sin(a) * len;
          wrap(x, y, len + 2, (X, Y) => { ctx.beginPath(); ctx.moveTo(X, Y); ctx.quadraticCurveTo(X + ex / 2 - ey * bend / len, Y + ey / 2 + ex * bend / len, X + ex, Y + ey); ctx.stroke(); });
        }
        const n = rng(seed + 1), fine = ctx.getImageData(0, 0, N, N);
        for (let i = 3; i < fine.data.length; i += 4) { fine.data[i - 3] = fine.data[i - 2] = fine.data[i - 1] = 255; if (n() < 0.3) fine.data[i] = Math.max(fine.data[i], n() * 60); }
        ctx.putImageData(fine, 0, 0);
        return c;
      };
      return [draw(11, 1500, 14, 0.75), draw(12, 700, 20, 0.6)];
    },
    fleck: () => {
      const dark = (() => {
        const [c, ctx] = canvas(), r = rng(21);
        ctx.fillStyle = "#fff";
        for (let k = 0; k < 60; k++) {
          const cx = r() * N, cy = r() * N, spread = 3 + r() * 12, count = 3 + ((r() * 14) | 0);
          for (let i = 0; i < count; i++) {
            const rad = 0.4 + r() ** 3 * 2.8, x = cx + (r() + r() - 1) * spread, y = cy + (r() + r() - 1) * spread;
            ctx.globalAlpha = 0.55 + r() * 0.45;
            wrap(x, y, rad * 2, (X, Y) => blob(ctx, X, Y, rad, r));
          }
        }
        for (let i = 0; i < 900; i++) { const x = r() * N, y = r() * N, rad = 0.3 + r() * 0.5; ctx.globalAlpha = 0.3 + r() * 0.5; wrap(x, y, 2, (X, Y) => blob(ctx, X, Y, rad, r)); }
        return c;
      })();
      const light = (() => {
        const [c, ctx] = canvas(), r = rng(22);
        ctx.fillStyle = "#fff";
        for (let i = 0; i < 420; i++) { const x = r() * N, y = r() * N, rad = 0.4 + r() ** 2 * 1.4; ctx.globalAlpha = 0.5 + r() * 0.5; wrap(x, y, 4, (X, Y) => blob(ctx, X, Y, rad, r)); }
        return c;
      })();
      return [dark, light];
    },
    stipple: () => {
      const dots = (seed, count) => {
        const [c, ctx] = canvas(), r = rng(seed);
        ctx.fillStyle = "#fff";
        for (let i = 0; i < count; i++) {
          const x = r() * N, y = r() * N, rad = 0.45 + r() ** 2 * 0.75;
          ctx.globalAlpha = 0.5 + r() * 0.5;
          wrap(x, y, 3, (X, Y) => { ctx.beginPath(); ctx.arc(X, Y, rad, 0, 2 * Math.PI); ctx.fill(); });
        }
        return c;
      };
      return [dots(31, 5200), dots(32, 3600)];
    },
    mottle: () => {
      const a = valueNoise(41, 8), b = valueNoise(42, 16), c = valueNoise(43, 32), r = rng(44), fine = new Float32Array(N * N).map(() => r() - 0.5);
      const n = (x, y) => (a(x, y) * 0.6 + b(x, y) * 0.28 + c(x, y) * 0.12);
      return [
        pixels((x, y) => Math.max(0, (n(x, y) - 0.5) * 2.4) * 0.85 + Math.max(0, fine[y * N + x]) * 0.25),
        pixels((x, y) => Math.max(0, (0.5 - n(x, y)) * 2.4) * 0.85 + Math.max(0, -fine[y * N + x]) * 0.2),
      ];
    },
  };

  const tiles = new Map();
  // { dark, light } as CSS url() values, or "none" when the type is none or canvas is unavailable.
  const tile = (type) => {
    if (!MAKERS[type]) return { dark: "none", light: "none" };
    if (!tiles.has(type)) {
      try {
        const [d, l] = MAKERS[type]();
        tiles.set(type, { dark: `url('${d.toDataURL("image/png")}')`, light: `url('${l.toDataURL("image/png")}')` });
      } catch { tiles.set(type, { dark: "none", light: "none" }); }
    }
    return tiles.get(type);
  };
  Pal.grain = { tile, TILE: N };
})();
