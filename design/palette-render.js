// LGTM palette jig: resolves the current choices and draws real slides. Slides are authored at 1920 x 1080 and
// sized in cqw (1cqw = 19.2 px at full size); layouts work in px at 1920 and convert at the end.
(() => {
  const Pal = (window.Pal = window.Pal || {});
  const D = Pal.data, C = Pal.colour, S = Pal.shapes;
  const keyOf = (v) => String(v || "").split(" ")[0];
  const cq = (px) => `${(px / 19.2).toFixed(3)}cqw`;
  const ACCENTS = ["a1", "a2", "a3"];

  // ---- Everything a slide needs, from shell choices (starting points) plus stored edits ----
  const resolve = () => {
    const J = window.Jig, st = Pal.store;
    const pick = (id, table, fb) => { const k = keyOf(J?.pick(id)); return k in table ? k : fb; };
    const palKey = pick("palette", D.PALETTES, "clay"), base = D.PALETTES[palKey], over = st.get(`colours.${palKey}`) || {};
    const colours = {}, names = {};
    for (const k of D.COLOUR_KEYS) {
      if (over[k] === null && ACCENTS.includes(k) && k !== "a1") continue; // removed accent
      const hex = C.normHex(over[k]) || base[k]?.[1];
      if (!hex) continue;
      colours[k] = hex;
      names[k] = base[k] && hex === base[k][1] ? base[k][0] : "Custom";
    }
    const col = (k) => colours[k] || colours.a1;

    const rhKey = pick("rhythm", D.RHYTHMS, "dark");
    const grounds = { ...D.RHYTHMS[rhKey].grounds, ...(st.get(`grounds.${rhKey}`) || {}) };
    for (const [r] of D.ROLES) if (!colours[grounds[r]]) grounds[r] = "a1";

    const memo = {};
    const ground = (gk) => memo[gk] || (memo[gk] = (() => {
      const bg = col(gk);
      const fg = [colours.paper, colours.ink].sort((a, b) => C.ratio(b, bg) - C.ratio(a, bg))[0];
      const acs = ACCENTS.filter((k) => colours[k] && k !== gk && colours[k] !== bg);
      const accK = acs.find((k) => C.ratio(colours[k], bg) >= 3.5);
      const marks = acs.filter((k) => C.ratio(colours[k], bg) >= 1.5).sort((a, b) => C.ratio(colours[b], bg) - C.ratio(colours[a], bg)).map((k) => colours[k]);
      return { key: gk, bg, fg, acc: accK ? colours[accK] : fg, marks: [...marks, fg] };
    })());

    const grKey = pick("grain", D.GRAINS, "fibre");
    const grain = { ...D.GRAINS[grKey].d, ...(st.get(`grain.${grKey}`) || {}) };

    const setKey = pick("marks", D.SETS, "stars");
    const stored = st.get(`sets.${setKey}`);
    const set = setKey === "none" ? [] : (Array.isArray(stored) ? stored : D.SETS[setKey].set).filter((id) => S.BY[id]).slice(0, D.MAX_SET);

    const lookKey = pick("mark-look", D.LOOKS, "solid");
    const look = (id) => {
      const L = D.LOOKS[lookKey];
      return { colour: "auto", style: L.style, hole: L.hole && S.canHole(id), scale: 100, rot: 0, wobble: S.BY[id]?.wobble ?? 0, ...(st.get(`look.${lookKey}.${id}`) || {}) };
    };

    const layKey = pick("placement", D.LAYOUTS, "cluster");
    const params = (lk) => ({ ...D.LAYOUTS[lk].d, ...(st.get(`place.${lk}`) || {}) });
    const useKey = pick("mark-roles", D.USE_SETS, "intros");
    const uses = { ...D.USE_SETS[useKey].uses, ...(st.get(`uses.${useKey}`) || {}) };
    const avoid = st.get("avoid") ?? true;
    return { palKey, colours, names, col, rhKey, grounds, ground, grKey, grain, setKey, set, lookKey, look, layKey, params, useKey, uses, avoid };
  };

  // ---- Layouts: mark instances in px at 1920 x 1080 ----
  const CLUSTER = [[0, 1], [60, 0.42], [200, 0.32], [-35, 0.26], [130, 0.22]];
  const LAYOUT = {
    margin: (p) => Array.from({ length: Math.min(3, p.count) }, (_, i) => ({ x: p.x * 19.2 - i * p.gap, y: p.y * 10.8, w: p.size, rot: p.rot, m: i })),
    corner: (p) => [{ x: p.x * 19.2, y: p.y * 10.8, w: p.size, rot: p.rot, m: 0 }],
    cluster: (p) => CLUSTER.slice(0, Math.min(5, p.count)).map(([deg, k], i) => {
      const w = p.size * k, d = i ? p.size / 2 + w / 2 + p.gap : 0, a = (deg * Math.PI) / 180;
      return { x: p.x * 19.2 + Math.cos(a) * d, y: p.y * 10.8 + Math.sin(a) * d, w, rot: p.rot + i * 11, m: i };
    }),
    border: (p) => Array.from({ length: p.count }, (_, i) => ({ x: p.x * 19.2 + (i - (p.count - 1) / 2) * p.gap, y: p.y * 10.8, w: p.size, rot: p.rot + i * p.turn, m: i })),
    grid: (p) => {
      const out = [], c = Math.min(12, p.count);
      for (let j = 0; j < p.rows; j++) for (let i = 0; i < c; i++) out.push({ x: p.x * 19.2 + (i - (c - 1) / 2) * p.gap, y: p.y * 10.8 + (j - (p.rows - 1) / 2) * p.gap, w: p.size, rot: p.rot + (i + j) * p.turn, m: i + j });
      return out;
    },
    strip: (p) => Array.from({ length: Math.min(12, p.count) }, (_, i) => ({ x: p.x * 19.2, y: p.y * 10.8 + p.size / 2 + i * (p.size + p.gap), w: p.size * 0.62, cell: p.size, rot: p.rot + i * p.turn, m: i })),
  };

  const markColour = (s, lk, bg, list, m) => {
    const c = lk.colour !== "auto" && s.colours[lk.colour];
    return c && C.ratio(c, bg) >= 1.2 ? c : list[m % list.length];
  };
  const marksFor = (role, s, g) => {
    const use = s.uses[role];
    if (!s.set.length || use === "off" || use === "label") return "";
    const lk = use === "margin" ? "margin" : s.layKey, p = s.params(lk);
    const cells = [...ACCENTS, "ink", "paper"].filter((k) => s.colours[k] && s.colours[k] !== g.bg).map((k) => s.ground(k));
    return LAYOUT[lk](p).map((it, i) => {
      const id = s.set[it.m % s.set.length], look = s.look(id);
      const local = it.cell ? cells[i % cells.length] || g : g;
      const colour = markColour(s, look, local.bg, local.marks, it.cell ? 0 : it.m);
      const w = it.w * (look.scale / 100), op = `opacity:${p.opacity / 100}`;
      const cell = it.cell ? `<span class="pal-cell" style="left:${cq(it.x)};top:${cq(it.y)};width:${cq(it.cell)};height:${cq(it.cell)};background:${local.bg};${op}"></span>` : "";
      return cell + S.svg(id, { ...look, colour, seed: i + 1, css: `left:${cq(it.x)};top:${cq(it.y)};width:${cq(w)};transform:translate(-50%,-50%) rotate(${it.rot + look.rot}deg);${op}` });
    }).join("");
  };

  // ---- Slide copy (from the deck; type is provisional) ----
  const arrow = `<svg class="pal-arrow" viewBox="0 0 45 20" aria-hidden="true"><path d="M1 10H42M34 3l8 7-8 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const label = (s, g, role, text) => {
    const id = s.set[0], look = id && s.look(id);
    const m = s.uses[role] === "label" && id ? S.svg(id, { ...look, colour: markColour(s, look, g.bg, g.marks, 0), cls: "pal-inline-mark", css: `transform:rotate(${look.rot}deg)` }) : "";
    return `<p class="pal-label">${m}${text}</p>`;
  };
  const COPY = {
    title: () => `<p class="pal-label"><span>Maggie Appleton</span><span>GitHub Next</span></p><p class="pal-display">Speculative Design in Unreasonable Times</p>`,
    section: () => `<p class="pal-num">2</p><p class="pal-display">Think it through</p>`,
    transition: () => `<p class="pal-num">3</p><p class="pal-display">Make a bet tangible</p>`,
    content: (s, g) => `${label(s, g, "content", "Think it through")}<p class="pal-heading">Write your bets down</p><p class="pal-body">Concrete enough to be wrong.</p>`,
    diagram: (s, g) => `${label(s, g, "diagram", "Think it through")}<p class="pal-heading">Write your bets down</p><div class="pal-flow"><span class="pal-node is-1">Signals</span>${arrow}<span class="pal-node is-2">Bets</span>${arrow}<span class="pal-node is-3">Artefacts</span></div>`,
  };

  // Grain variables for one type; set on the stage root and overridden inline for samples.
  const grainVars = (s, type = s.grKey, gp = type === s.grKey ? s.grain : { ...D.GRAINS[type].d, ...(Pal.store.get(`grain.${type}`) || {}) }) => {
    const t = Pal.grain.tile(type), on = type !== "none";
    const dark = gp.tint === "warm" ? "#1C140E" : gp.tint === "a1" ? s.col("a1") : s.colours.ink;
    const light = gp.tint === "warm" ? "#FFF8EB" : s.colours.paper;
    return `--gt-dark:${t.dark};--gt-light:${t.light};--gs:${gp.size};--g-dark:${dark};--g-light:${light};--g-blend:${gp.blend};--ga-dark:${on ? gp.amount / 100 : 0};--ga-light:${on ? ((gp.amount / 100) * gp.light) / 100 : 0};--g-pixel:${type === "speckle" ? "pixelated" : "auto"}`;
  };

  const slide = (role, s, extra = "", style = "") => {
    const g = s.ground(s.grounds[role]);
    const best = (bg) => [s.colours.paper, s.colours.ink].sort((a, b) => C.ratio(b, bg) - C.ratio(a, bg))[0];
    const n1 = s.col("a2"), n2 = s.col("a1");
    const vars = `--bg:${g.bg};--fg:${g.fg};--acc:${g.acc};--n1-bg:${n1};--n1-fg:${best(n1)};--n2-bg:${n2};--n2-fg:${best(n2)};${style}`;
    return `<div class="pal-slide pal-${role}${extra}" data-role="${role}" style="${vars}"><div class="pal-marks">${marksFor(role, s, g)}</div><div class="pal-grain is-dark"></div><div class="pal-grain is-light"></div><div class="pal-copy">${COPY[role](s, g)}</div></div>`;
  };

  // Hide marks that touch text (with a 16 px margin at 1920), so no default or setting puts a motif under copy.
  // Returns the number hidden. Needs the slide to be laid out.
  const clearText = (el, on) => {
    const marks = [...el.querySelectorAll(".pal-marks > *")];
    marks.forEach((m) => m.classList.remove("is-cleared"));
    if (!on || !marks.length) return 0;
    const k = el.getBoundingClientRect().width / 1920, pad = 16 * k;
    if (!k) return 0;
    const text = [];
    for (const t of el.querySelectorAll(".pal-copy > *")) {
      if (t.classList.contains("pal-flow")) { text.push(t.getBoundingClientRect()); continue; }
      const r = document.createRange(); r.selectNodeContents(t);
      text.push(...r.getClientRects());
    }
    const hit = (a, b, inset) => a.left + inset < b.right + pad && a.right - inset > b.left - pad && a.top + inset < b.bottom + pad && a.bottom - inset > b.top - pad;
    let n = 0;
    for (const m of marks) {
      const r = m.getBoundingClientRect(), inset = m.classList.contains("pal-cell") ? 0 : r.width * 0.14;
      if (text.some((t) => t.width && hit(r, t, inset))) { m.classList.add("is-cleared"); if (m.tagName.toLowerCase() === "svg") n++; }
    }
    return n;
  };

  Pal.render = { resolve, slide, grainVars, clearText, keyOf, LAYOUT };
})();
