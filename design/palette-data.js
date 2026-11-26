// LGTM palette jig: palettes, rhythms, roles, starting points and their defaults. No DOM here.
// Slide units: px at 1920 x 1080. x and y are % of slide width and height.
(() => {
  const Pal = (window.Pal = window.Pal || {});

  // Colour roles: paper (off-white), ink (off-black) and up to three accents. Option keys clay, pine and aubergine
  // are the first round's keys and must stay.
  const PALETTES = {
    clay: { name: "Clay and sage", paper: ["Cream", "#ECE2CC"], ink: ["Umber", "#2E211B"], a1: ["Burnt clay", "#9E4F26"], a2: ["Blue sage", "#9CB9B7"] },
    pine: { name: "Pine and lichen", paper: ["Lichen paper", "#ECE9DD"], ink: ["Pine black", "#22271F"], a1: ["Pine", "#44513D"], a2: ["Lichen", "#A8AF8A"], a3: ["Ochre", "#B98B47"] },
    aubergine: { name: "Aubergine and ochre", paper: ["Chalk", "#ECE6E0"], ink: ["Aubergine black", "#29252B"], a1: ["Aubergine", "#54465A"], a2: ["Lilac grey", "#9E9AA8"], a3: ["Ochre", "#C29548"] },
    stone: { name: "Stone and rust", paper: ["Limestone", "#E6E1D6"], ink: ["Charcoal", "#26231F"], a1: ["Rust", "#A4472B"], a2: ["Stone", "#B5AD9C"] },
    oxblood: { name: "Oxblood and cream", paper: ["Cream", "#EFE4CF"], ink: ["Bark", "#2A1D1B"], a1: ["Oxblood", "#6E2420"], a2: ["Straw", "#C9A66B"], a3: ["Smoke blue", "#7E9EA3"] },
    slate: { name: "Slate blue and clay", paper: ["Fog", "#E9E6DF"], ink: ["Slate black", "#1F2428"], a1: ["Slate blue", "#3F5566"], a2: ["Clay", "#B8643F"], a3: ["Sand", "#C9B99A"] },
    olive: { name: "Mustard and olive", paper: ["Corn paper", "#F1E7C9"], ink: ["Olive black", "#2B2718"], a1: ["Olive", "#5E5A2C"], a2: ["Mustard", "#B8932F"], a3: ["Sienna", "#8A4B2E"] },
    walnut: { name: "Walnut and teal", paper: ["Oat", "#EDE3D0"], ink: ["Walnut black", "#2B201A"], a1: ["Walnut", "#673C34"], a2: ["Muted teal", "#5D8E99"], a3: ["Moss", "#998731"] },
    desert: { name: "Wet clay and pollen", paper: ["Dry paper", "#F2EBDD"], ink: ["Pine shadow", "#2E2A22"], a1: ["Wet clay", "#894C29"], a2: ["Pollen", "#E0A85A"], a3: ["Pine needles", "#666A57"] },
  };
  const COLOUR_KEYS = ["paper", "ink", "a1", "a2", "a3"];
  const COLOUR_ROLE = { paper: "Off-white", ink: "Off-black", a1: "Accent 1", a2: "Accent 2", a3: "Accent 3" };

  const ROLES = [["title", "Title"], ["section", "Section"], ["content", "Content"], ["diagram", "Diagram"], ["transition", "Transition"]];
  const A = ["title", "section", "transition"];
  const rhythm = (a, b) => Object.fromEntries(ROLES.map(([r]) => [r, A.includes(r) ? a : b]));
  // Ground per slide role. dark, colour and inverse are the first round's keys.
  const RHYTHMS = {
    dark: { name: "Dark intros", grounds: rhythm("ink", "paper") },
    colour: { name: "Colour intros", grounds: rhythm("a1", "paper") },
    inverse: { name: "Dark content", grounds: rhythm("paper", "ink") },
    soft: { name: "Second-accent intros", grounds: rhythm("a2", "paper") },
    light: { name: "Light throughout", grounds: rhythm("paper", "paper") },
  };

  // Grain types. speckle is the first round's tile; old saved grain ("set") migrates to it.
  const GRAINS = {
    fibre: { name: "Paper fibre", d: { amount: 38, size: 1.5, light: 35, tint: "ink", blend: "multiply" } },
    fleck: { name: "Riso fleck", d: { amount: 45, size: 2, light: 15, tint: "ink", blend: "multiply" } },
    stipple: { name: "Stipple", d: { amount: 30, size: 2, light: 55, tint: "ink", blend: "normal" } },
    mottle: { name: "Mottled paper", d: { amount: 34, size: 3, light: 45, tint: "ink", blend: "soft-light" } },
    speckle: { name: "Fine speckle", d: { amount: 22, size: 2, light: 100, tint: "warm", blend: "normal" } },
    none: { name: "None", d: { amount: 0, size: 2, light: 0, tint: "ink", blend: "normal" } },
  };
  const TINTS = [["ink", "Ink"], ["warm", "Warm black"], ["a1", "Accent 1"]];
  const BLENDS = [["normal", "Normal"], ["multiply", "Multiply"], ["soft-light", "Soft light"]];

  // Starting motif sets (ordered: primary, secondary, extras). stars, shapes and none are the first round's keys.
  const SETS = {
    stars: { name: "Stars", set: ["sunburst", "asterisk"] },
    shapes: { name: "Shapes", set: ["arch", "half", "quarters"] },
    mixed: { name: "Stars and shapes", set: ["gear", "half", "leaf"] },
    none: { name: "None", set: [] },
  };
  const MAX_SET = 4;

  // How each shape is drawn: starting points, then per-shape overrides.
  const LOOKS = {
    solid: { name: "Solid", style: "fill", hole: false },
    hollow: { name: "Hollow centres", style: "fill", hole: true },
    outline: { name: "Outlined", style: "outline", hole: false },
  };

  // Placement layouts. Each lists the variables it uses and its defaults (px at 1920, % of the slide).
  const PARAMS = {
    x: ["Across", "%", 0, 100, 0.5], y: ["Down", "%", 0, 100, 0.5], size: ["Size", "px", 16, 960, 2],
    rot: ["Rotation", "°", -180, 180, 1], turn: ["Turn each", "°", 0, 180, 5], count: ["Count", "", 1, 40, 1],
    rows: ["Rows", "", 1, 8, 1], gap: ["Spacing", "px", 0, 400, 2], opacity: ["Opacity", "%", 10, 100, 1],
  };
  const LAYOUTS = {
    margin: { name: "Margin mark", uses: ["x", "y", "size", "rot", "count", "gap", "opacity"], max: { count: 3 }, d: { x: 92, y: 13, size: 64, rot: 0, turn: 0, count: 1, rows: 1, gap: 88, opacity: 100 } },
    corner: { name: "Corner anchor", uses: ["x", "y", "size", "rot", "opacity"], max: {}, d: { x: 96, y: 6, size: 620, rot: 8, turn: 0, count: 1, rows: 1, gap: 0, opacity: 100 } },
    cluster: { name: "Cluster", uses: ["x", "y", "size", "rot", "count", "gap", "opacity"], max: { count: 5 }, d: { x: 80, y: 30, size: 210, rot: 0, turn: 0, count: 3, rows: 1, gap: 40, opacity: 100 } },
    border: { name: "Edge repeat", uses: ["x", "y", "size", "rot", "turn", "count", "gap", "opacity"], max: {}, d: { x: 50, y: 94, size: 34, rot: 0, turn: 0, count: 19, rows: 1, gap: 92, opacity: 100 } },
    grid: { name: "Inset pattern", uses: ["x", "y", "size", "rot", "turn", "count", "rows", "gap", "opacity"], max: { count: 12 }, d: { x: 83, y: 26, size: 44, rot: 0, turn: 0, count: 4, rows: 3, gap: 92, opacity: 100 } },
    strip: { name: "Tiled strip", uses: ["x", "y", "size", "rot", "turn", "count", "gap", "opacity"], max: { count: 12 }, d: { x: 95.3, y: 0, size: 180, rot: 0, turn: 90, count: 6, rows: 1, gap: 0, opacity: 100 } },
  };

  // Which slides get marks, and how: off, the chosen layout, a single margin mark, or a small mark beside the label.
  const USES = [["off", "Off"], ["layout", "Layout"], ["margin", "Margin"], ["label", "Label"]];
  const USE_SETS = {
    intros: { name: "Intros, label marks", uses: { title: "layout", section: "layout", content: "label", diagram: "label", transition: "layout" } },
    bare: { name: "Intros only", uses: { title: "layout", section: "layout", content: "off", diagram: "off", transition: "layout" } },
    title: { name: "Title only", uses: { title: "layout", section: "off", content: "off", diagram: "off", transition: "off" } },
    all: { name: "Every slide", uses: { title: "layout", section: "layout", content: "margin", diagram: "margin", transition: "layout" } },
  };

  // ---- Colour maths (WCAG 2 contrast) ----
  const normHex = (v) => {
    let s = String(v || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
    return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null;
  };
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const grade = (r) => (r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "Large only" : "Low");

  Pal.data = { PALETTES, COLOUR_KEYS, COLOUR_ROLE, ROLES, RHYTHMS, GRAINS, TINTS, BLENDS, SETS, MAX_SET, LOOKS, PARAMS, LAYOUTS, USES, USE_SETS };
  Pal.colour = { normHex, lum, ratio, grade };
})();
