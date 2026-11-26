// LGTM palette jig: renders real deck slides from the current choices. Loaded after the shared stepper shell.
(() => {
  // ---- Palettes: paper, ink, primary (colour ground, labels), secondary and tertiary (marks, diagram) ----
  const PALETTES = {
    clay: {
      name: "Clay and sage",
      colours: { paper: ["Cream", "#ECE2CC"], ink: ["Umber", "#2E211B"], primary: ["Burnt clay", "#9E4F26"], secondary: ["Blue sage", "#9CB9B7"] },
      marks: { ink: ["secondary", "primary"], primary: ["ink", "secondary"], paper: ["primary", "secondary"] },
    },
    pine: {
      name: "Pine and lichen",
      colours: { paper: ["Lichen paper", "#ECE9DD"], ink: ["Pine black", "#22271F"], primary: ["Pine", "#44513D"], secondary: ["Lichen", "#A8AF8A"], tertiary: ["Ochre", "#B98B47"] },
      marks: { ink: ["tertiary", "secondary"], primary: ["secondary", "tertiary"], paper: ["primary", "tertiary"] },
    },
    aubergine: {
      name: "Aubergine and ochre",
      colours: { paper: ["Chalk", "#ECE6E0"], ink: ["Aubergine black", "#29252B"], primary: ["Aubergine", "#54465A"], secondary: ["Lilac grey", "#9E9AA8"], tertiary: ["Ochre", "#C29548"] },
      marks: { ink: ["tertiary", "secondary"], primary: ["tertiary", "secondary"], paper: ["primary", "tertiary"] },
    },
  };
  // Ground A (title, section, transition) and B (content); text and label colours on each.
  const RHYTHMS = {
    dark: { A: ["ink", "paper", "secondary"], B: ["paper", "ink", "primary"] },
    colour: { A: ["primary", "paper", "paper"], B: ["paper", "ink", "primary"] },
    inverse: { A: ["paper", "ink", "primary"], B: ["ink", "paper", "secondary"] },
  };
  const ROLES = [
    ["title", "Title", "A"], ["section", "Section", "A"], ["content", "Content", "B"], ["diagram", "Diagram", "B"], ["transition", "Transition", "A"],
  ];

  // ---- Contrast (WCAG 2) ----
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const grade = (r) => (r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "Large only" : "Decorative");

  // ---- Marks: drawn in a -1..1 box ----
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const asterisk = (seed) => {
    const r = rng(seed), pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (r() - 0.5) * 0.14, d = i % 2 ? 0.15 : 0.84 + r() * 0.14;
      pts.push(`${(Math.cos(a) * d).toFixed(3)},${(Math.sin(a) * d).toFixed(3)}`);
    }
    return `M${pts.join("L")}Z`;
  };
  const SPARKLE = "M0,-1C0.07,-0.07 0.07,-0.07 1,0C0.07,0.07 0.07,0.07 0,1C-0.07,0.07 -0.07,0.07 -1,0C-0.07,-0.07 -0.07,-0.07 0,-1Z";
  const STARS = [asterisk(7), SPARKLE, asterisk(19), SPARKLE, asterisk(3)];
  const SHAPES = [
    "M-0.75,1V0A0.75,0.75 0 0 1 0.75,0V1Z", // arch
    "M0,-0.6A0.6,0.6 0 1 1 0,0.6A0.6,0.6 0 1 1 0,-0.6Z", // circle
    "M-0.8,0.8V-0.8A1.6,1.6 0 0 1 0.8,0.8Z", // quarter
    "M-1,0.45A1,1 0 0 1 1,0.45Z", // half disc
    "M-0.4,-0.6A0.4,0.4 0 0 1 0.4,-0.6V0.6A0.4,0.4 0 0 1 -0.4,0.6Z", // pill
  ];
  const SHAPE_TURN = [0, 0, 90, 180, 35];
  // Centre x %, centre y %, scale of the chosen size. Kept clear of the text, which sits low and left.
  const SPOTS = {
    title: [[80, 30, 1], [90, 54, 0.42], [69, 15, 0.32], [92, 15, 0.26], [73, 50, 0.22]],
    section: [[77, 34, 1.15], [89, 60, 0.45], [67, 17, 0.3], [92, 20, 0.26], [70, 60, 0.24]],
  };
  SPOTS.transition = SPOTS.section;

  // Stars get a same-colour round stroke so their points read as soft, inked tips.
  const svgMark = (d, fill, style, cls = "pal-mark", star = false) => {
    const soft = star ? ` stroke="${fill}" stroke-width="0.07" stroke-linejoin="round"` : "";
    return `<svg class="${cls}" viewBox="-1 -1 2 2" style="${style}" aria-hidden="true"><path d="${d}" fill="${fill}"${soft}/></svg>`;
  };

  // ---- Grain: one warm speckle tile, scaled per slide ----
  const grainUrl = (() => {
    try {
      const n = 256, c = document.createElement("canvas"); c.width = c.height = n;
      const ctx = c.getContext("2d"), img = ctx.createImageData(n, n), r = rng(42);
      for (let i = 0; i < n * n; i++) {
        const v = (r() + r()) / 2 - 0.5, a = Math.min(1, Math.abs(v) * 2.6), o = i * 4;
        const [R, G, B] = v < 0 ? [28, 20, 14] : [255, 248, 235];
        img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = Math.round(a * 255);
      }
      ctx.putImageData(img, 0, 0);
      return `url("${c.toDataURL("image/png")}")`;
    } catch { return "none"; }
  })();

  // ---- Current state ----
  const keyOf = (v) => String(v || "").split(" ")[0];
  const chosen = (id) => document.querySelector(`[data-decision="${id}"]`)?.dataset.choice || "";
  const state = () => {
    const J = window.Jig;
    return {
      palette: keyOf(J.pick("palette")) in PALETTES ? keyOf(J.pick("palette")) : "clay",
      rhythm: keyOf(J.pick("rhythm")) in RHYTHMS ? keyOf(J.pick("rhythm")) : "dark",
      marks: keyOf(J.pick("marks")) || "stars",
      grain: J.value("grain", "amount") ?? 22,
      speck: J.value("grain", "size") ?? 2,
      size: J.value("marks", "size") ?? 120,
      count: J.value("marks", "count") ?? 2,
    };
  };
  const hexOf = (p, role) => p.colours[role]?.[1] || p.colours.secondary[1];
  const ground = (s, letter) => {
    const p = PALETTES[s.palette], [bg, fg, acc] = RHYTHMS[s.rhythm][letter];
    return { key: bg, bg: hexOf(p, bg), fg: hexOf(p, fg), acc: hexOf(p, acc), marks: p.marks[bg].map((r) => hexOf(p, r)) };
  };

  // ---- Slides ----
  const marksFor = (role, s, g) => {
    if (s.marks === "none" || !SPOTS[role]) return "";
    return SPOTS[role].slice(0, s.count).map(([x, y, k], i) => {
      const w = ((s.size * k) / 19.2).toFixed(3);
      const d = s.marks === "stars" ? STARS[i] : SHAPES[i], turn = s.marks === "stars" ? i * 11 : SHAPE_TURN[i];
      return svgMark(d, g.marks[i % 2], `left:${x}%;top:${y}%;width:${w}cqw;transform:translate(-50%,-50%) rotate(${turn}deg)`, "pal-mark", s.marks === "stars");
    }).join("");
  };
  const label = (s, g, text) => {
    const m = s.marks === "none" ? "" : svgMark(s.marks === "stars" ? STARS[0] : SHAPES[1], g.marks[0], "", "pal-inline-mark", s.marks === "stars");
    return `<p class="pal-label">${m}${text}</p>`;
  };
  const arrow = `<svg class="pal-arrow" viewBox="0 0 45 20" aria-hidden="true"><path d="M1 10H42M34 3l8 7-8 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const COPY = {
    title: () => `<p class="pal-label"><span>Maggie Appleton</span><span>GitHub Next</span></p><p class="pal-display">Speculative Design in Unreasonable Times</p>`,
    section: () => `<p class="pal-num">2</p><p class="pal-display">Think it through</p>`,
    transition: () => `<p class="pal-num">3</p><p class="pal-display">Make a bet tangible</p>`,
    content: (s, g) => `${label(s, g, "Think it through")}<p class="pal-heading">Write your bets down</p><p class="pal-body">Concrete enough to be wrong.</p>`,
    diagram: (s, g) => `${label(s, g, "Think it through")}<p class="pal-heading">Write your bets down</p><div class="pal-flow"><span class="pal-node is-1">Signals</span>${arrow}<span class="pal-node is-2">Bets</span>${arrow}<span class="pal-node is-3">Artefacts</span></div>`,
  };
  const slide = (role, letter, s) => {
    const g = ground(s, letter), p = PALETTES[s.palette];
    const vars = `--bg:${g.bg};--fg:${g.fg};--acc:${g.acc};--n1-bg:${hexOf(p, "secondary")};--n1-fg:${hexOf(p, "ink")};--n2-bg:${hexOf(p, "primary")};--n2-fg:${hexOf(p, "paper")}`;
    return `<div class="pal-slide pal-${role}" data-ground="${letter}" style="${vars}"><div class="pal-marks">${marksFor(role, s, g)}</div><div class="pal-copy">${COPY[role](s, g)}</div><div class="pal-grain"></div></div>`;
  };

  // ---- Facts: swatches with hex, and computed contrast of the text pairs the slides use ----
  const facts = (s) => {
    const p = PALETTES[s.palette], A = ground(s, "A"), B = ground(s, "B");
    const sw = Object.entries(p.colours).map(([role, [name, hex]]) =>
      `<div class="pal-sw"><span class="pal-chip" style="background:${hex}"></span><span class="pal-name">${name} <em>${role}</em></span><span class="pal-hex">${hex}</span></div>`).join("");
    const pairs = [["Titles on A", A.fg, A.bg], ["Labels on A", A.acc, A.bg], ["Text on B", B.fg, B.bg], ["Labels on B", B.acc, B.bg], ["Bets node", hexOf(p, "paper"), hexOf(p, "primary")]];
    const seen = new Set();
    const pr = pairs.filter(([, f, b]) => !seen.has(f + b) && seen.add(f + b)).map(([name, f, b]) => {
      const r = ratio(f, b);
      return `<div class="pal-pair"><span class="pal-aa" style="color:${f};background:${b}">Aa</span><span class="pal-name">${name}</span><span class="pal-ratio">${r.toFixed(2)}:1</span><span class="pal-grade">${grade(r)}</span></div>`;
    }).join("");
    return `<div class="pal-facts"><div class="pal-swatches">${sw}</div><div class="pal-pairs">${pr}</div></div>`;
  };

  // ---- Stages ----
  const ROLE_KEY = "lgtm-palettes-v1:role";
  let role = "title";
  try { role = localStorage.getItem(ROLE_KEY) || role; } catch {}
  if (!ROLES.some(([r]) => r === role)) role = "title";

  const paintGrain = (s) => {
    const root = document.querySelector(".jig-stepper");
    root.style.setProperty("--pal-grain", grainUrl);
    root.style.setProperty("--grain-amount", s.grain);
    root.style.setProperty("--grain-size", s.speck);
  };
  let last = "";
  const render = (force) => {
    const s = state();
    paintGrain(s);
    const sig = JSON.stringify([s.palette, s.rhythm, s.marks, s.size, s.count, role]);
    if (sig === last && !force) return;
    last = sig;
    const letter = ROLES.find(([r]) => r === role)[2];
    const strip = ROLES.map(([r, name, l]) =>
      `<div class="pal-thumb" role="button" tabindex="0" data-role="${r}" aria-pressed="${r === role}" aria-label="Show ${name} slide"><div class="pal-thumb-label"><span>${name}</span><span class="pal-thumb-ground">${l}</span></div>${slide(r, l, s)}</div>`).join("");
    for (const stage of document.querySelectorAll("[data-pal-stage]")) {
      stage.innerHTML = `${slide(role, letter, s)}<div class="pal-strip" role="group" aria-label="Slide role">${strip}</div>${stage.hasAttribute("data-pal-swatches") ? facts(s) : ""}`;
    }
  };
  const pickRole = (r) => {
    role = r;
    try { localStorage.setItem(ROLE_KEY, r); } catch {}
    render();
  };
  document.addEventListener("click", (e) => { const t = e.target.closest(".pal-thumb"); if (t) pickRole(t.dataset.role); });
  document.addEventListener("keydown", (e) => {
    const t = e.target.closest?.(".pal-thumb");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickRole(t.dataset.role); document.querySelector(`.jig-step:not([hidden]) .pal-thumb[data-role="${t.dataset.role}"]`)?.focus(); }
  });

  // ---- Export: exact values beside the shell's choices ----
  document.addEventListener("jig:export", (e) => {
    const s = state(), p = PALETTES[s.palette], A = ground(s, "A"), B = ground(s, "B");
    const note = (id) => (chosen(id) ? "" : " (preview default, not chosen)");
    e.detail.sections.push(
      "", "## Exact values",
      `- Palette: ${p.name}${note("palette")}; ${Object.entries(p.colours).map(([r, [n, h]]) => `${n} ${h} (${r})`).join(", ")}`,
      `- Rhythm${note("rhythm")}: A (title, section, transition) ground ${A.bg}, text ${A.fg}, labels ${A.acc}; B (content) ground ${B.bg}, text ${B.fg}, labels ${B.acc}`,
      `- Grain${chosen("grain") ? "" : " (not set)"}: ${s.grain}% opacity, ${s.speck} px specks at 1920 wide; warm dark #1C140E and light #FFF8EB specks`,
      `- Marks${note("marks")}: ${s.marks}${s.marks === "none" ? "" : `, ${s.size} px at 1920 wide, ${s.count} per intro slide; colours on A ${A.marks.join(" and ")}`}`,
      "- Type (provisional, for colour only): Newsreader 400 display 144 px and heading 112 px; Inter 400 body 48 px, 500 labels 30 px",
    );
  });

  const start = () => {
    render(true);
    for (const ev of ["jig:change", "jig:value"]) document.addEventListener(ev, () => render());
    document.fonts?.ready.then(() => window.dispatchEvent(new Event("resize")));
  };
  // The shell initialises on DOMContentLoaded; this deferred script registers after it, so Jig exists here.
  if (window.Jig) start(); else document.addEventListener("DOMContentLoaded", start);
})();
