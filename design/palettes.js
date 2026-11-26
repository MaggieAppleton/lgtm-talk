// LGTM palette jig: wires the steps. The shell's radio choice on each step is a starting point; the panel beside
// it edits that starting point's variables (kept per key in Pal.store). Editing a variable commits the starting
// point it belongs to. Loaded after the shell and the palette-* modules.
(() => {
  const { data: D, colour: C, shapes: S, store: ST, render: R, ui: U } = window.Pal;
  const root = () => document.querySelector(".jig-stepper");
  const sec = (id) => document.querySelector(`[data-decision="${id}"]`);
  const chosen = (id) => sec(id)?.dataset.choice || "";
  const radio = (id, key) => [...(sec(id)?.querySelectorAll('input[type="radio"]') || [])].find((i) => R.keyOf(i.value) === key);
  // Editing a variable of the previewed starting point commits that starting point.
  const commit = (id) => { if (!chosen(id)) radio(id, R.keyOf(window.Jig.pick(id)))?.click(); };
  const edit = (id, path, v) => { ST.set(path, v); commit(id); };
  const SHORT = { paper: "Paper", ink: "Ink", a1: "Accent 1", a2: "Accent 2", a3: "Accent 3" };
  const roleName = Object.fromEntries(D.ROLES);
  let active = null;

  // ---- Panels: one per step, rebuilt only when their structure changes ----
  const fk = (c, key) => { (c.el || c).dataset.fk = key; return c; };
  const reset = (id, path, name) => U.action(`Reset to ${name}`, () => ST.clear(path), { disabled: () => !ST.edited(path) });
  const PANELS = {
    palette: (s) => {
      const k = s.palKey, base = D.PALETTES[k], present = D.COLOUR_KEYS.filter((c) => s.colours[c]), acc = present.filter((c) => c[0] === "a");
      const rows = present.map((c) => U.colour({
        label: D.COLOUR_ROLE[c], get: () => R.resolve().colours[c], name: () => R.resolve().names[c],
        set: (v) => edit("palette", `colours.${k}.${c}`, v),
        remove: c.startsWith("a") && c !== "a1" && acc.length > 1 ? () => edit("palette", `colours.${k}.${c}`, base[c] ? null : undefined) : null,
      }));
      const missing = ["a2", "a3"].find((c) => !s.colours[c]);
      const add = missing && fk(U.action("Add accent", () => edit("palette", `colours.${k}.${missing}`, base[missing] ? undefined : "#9C8C6E")), "add");
      return { kids: [U.group("Colours", [...rows, ...(add ? [add] : [])]), fk(reset("palette", `colours.${k}`, base.name), "reset")] };
    },
    rhythm: (s) => {
      const k = s.rhKey, present = D.COLOUR_KEYS.filter((c) => s.colours[c]);
      const opts = present.map((c) => ({ value: c, label: SHORT[c], css: s.colours[c] }));
      const rows = D.ROLES.map(([r, name]) => U.choice({
        label: name, options: opts, swatch: true, get: () => R.resolve().grounds[r],
        set: (v) => edit("rhythm", `grounds.${k}.${r}`, v === D.RHYTHMS[k].grounds[r] ? undefined : v),
      }));
      return { kids: [U.group("Ground for each slide", rows), fk(reset("rhythm", `grounds.${k}`, D.RHYTHMS[k].name), "reset")] };
    },
    grain: (s) => {
      const k = s.grKey;
      if (k === "none") return { kids: [] };
      const p = (n) => ({ get: () => R.resolve().grain[n], set: (v) => edit("grain", `grain.${k}.${n}`, v) });
      return {
        kids: [
          U.group("Texture", [
            U.range({ label: "Amount", unit: "%", min: 0, max: 100, step: 1, ...p("amount") }),
            U.range({ label: "Scale", unit: "px", min: 0.5, max: 4, step: 0.25, ...p("size") }),
            U.range({ label: "Light flecks", unit: "%", min: 0, max: 100, step: 1, ...p("light") }),
          ]),
          U.group("Ink", [
            U.choice({ label: "Dark flecks", options: D.TINTS.map(([value, label]) => ({ value, label })), ...p("tint") }),
            U.choice({ label: "Blend", options: D.BLENDS.map(([value, label]) => ({ value, label })), ...p("blend") }),
          ]),
          fk(reset("grain", `grain.${k}`, D.GRAINS[k].name), "reset"),
        ],
      };
    },
    marks: (s) => {
      const k = s.setKey;
      if (k === "none") return { kids: [] };
      const write = (next) => edit("marks", `sets.${k}`, next);
      const lib = (kind, title) => {
        const g = U.h("div", "pal-library");
        for (const sh of S.LIB.filter((x) => x.kind === kind)) {
          const on = s.set.includes(sh.id), b = U.btn("pal-shape-btn");
          b.innerHTML = `${S.svg(sh.id, { cls: "pal-shape-icon", wobble: sh.wobble })}<span>${sh.name}</span>`;
          b.setAttribute("aria-pressed", String(on));
          b.disabled = !on && s.set.length >= D.MAX_SET;
          b.dataset.fk = `shape:${sh.id}`;
          b.addEventListener("click", () => write(on ? s.set.filter((x) => x !== sh.id) : [...s.set, sh.id]));
          g.append(b);
        }
        return U.group(title, [g]);
      };
      const order = s.set.map((id, i) => {
        const row = U.h("div", "jig-prop-row pal-order-row");
        row.innerHTML = `${S.svg(id, { cls: "pal-shape-icon" })}<span class="jig-prop-label">${["Primary", "Secondary", "Third", "Fourth"][i]} <span class="pal-colour-name">${S.BY[id].name}</span></span>`;
        if (i) { const up = U.btn("jig-prop-ghost", "Up"); up.dataset.fk = `up:${id}`; up.setAttribute("aria-label", `Move ${S.BY[id].name} up`); up.addEventListener("click", () => { const n = [...s.set]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; write(n); }); row.append(up); }
        const x = U.btn("jig-prop-ghost", "Remove"); x.dataset.fk = `rm:${id}`; x.setAttribute("aria-label", `Remove ${S.BY[id].name}`); x.addEventListener("click", () => write(s.set.filter((y) => y !== id))); row.append(x);
        return row;
      });
      return { kids: [U.group(`In use, ${s.set.length} of ${D.MAX_SET}`, order), lib("star", "Stars"), lib("geo", "Shapes"), fk(reset("marks", `sets.${k}`, D.SETS[k].name), "reset")] };
    },
    "mark-look": (s) => {
      const k = s.lookKey;
      if (!s.set.length) return { kids: [] };
      const m = Math.min(ST.get("ui.member") || 0, s.set.length - 1), id = s.set[m];
      const p = (n) => ({ get: () => R.resolve().look(id)[n], set: (v) => edit("mark-look", `look.${k}.${id}.${n}`, v) });
      const tabs = fk(U.choice({ label: "Shape", options: s.set.map((x, i) => ({ value: i, label: S.BY[x].name })), get: () => m, set: (v) => ST.set("ui.member", v) }), "tabs");
      const colours = [{ value: "auto", label: "Auto", css: "conic-gradient(from 45deg, var(--jig-ink) 0 50%, transparent 0)", auto: true }, ...D.COLOUR_KEYS.filter((c) => s.colours[c]).map((c) => ({ value: c, label: SHORT[c], css: s.colours[c] }))];
      const kids = [
        U.choice({ label: "Colour", options: colours, swatch: true, ...p("colour") }),
        U.choice({ label: "Drawn as", options: [{ value: "fill", label: "Fill" }, { value: "outline", label: "Outline" }], ...p("style") }),
        ...(S.canHole(id) ? [U.choice({ label: "Centre hole", options: [{ value: false, label: "Off" }, { value: true, label: "On" }], ...p("hole") })] : []),
        U.range({ label: "Relative size", unit: "%", min: 25, max: 250, step: 1, ...p("scale") }),
        U.range({ label: "Rotation", unit: "°", min: -180, max: 180, step: 1, ...p("rot") }),
        ...(S.canWobble(id) ? [U.range({ label: "Wobble", unit: "%", min: 0, max: 100, step: 1, ...p("wobble") })] : []),
      ];
      return { kids: [tabs, U.group(S.BY[id].name, kids), fk(reset("mark-look", `look.${k}`, D.LOOKS[k].name), "reset")] };
    },
    placement: (s) => {
      const k = s.layKey, L = D.LAYOUTS[k];
      const ranges = L.uses.map((n) => {
        const [label, unit, min, max, step] = D.PARAMS[n];
        return U.range({ label, unit, min, max: L.max[n] ?? max, step, get: () => R.resolve().params(k)[n], set: (v) => edit("placement", `place.${k}.${n}`, v) });
      });
      const avoid = U.choice({ label: "Keep clear of text", options: [{ value: true, label: "On" }, { value: false, label: "Off" }], get: () => R.resolve().avoid, set: (v) => edit("placement", "avoid", v) });
      const note = U.h("p", "pal-note"); note.dataset.palHidden = ""; note.setAttribute("aria-live", "polite");
      return { kids: [U.group(L.name, ranges), U.group("Text", [avoid, note]), fk(reset("placement", `place.${k}`, L.name), "reset")] };
    },
    "mark-roles": (s) => {
      const k = s.useKey;
      const rows = D.ROLES.map(([r, name]) => U.choice({
        label: name, options: D.USES.map(([value, label]) => ({ value, label })), get: () => R.resolve().uses[r],
        set: (v) => edit("mark-roles", `uses.${k}.${r}`, v === D.USE_SETS[k].uses[r] ? undefined : v),
      }));
      return { kids: [U.group("Marks on each slide", rows), fk(reset("mark-roles", `uses.${k}`, D.USE_SETS[k].name), "reset")] };
    },
  };
  // A panel's structure: when this changes it is rebuilt; otherwise its controls are synced in place.
  const present = (s) => D.COLOUR_KEYS.filter((c) => s.colours[c]).join();
  const SIG = {
    palette: (s) => `${s.palKey}|${present(s)}`,
    rhythm: (s) => `${s.rhKey}|${present(s)}|${D.COLOUR_KEYS.map((c) => s.colours[c])}`,
    grain: (s) => s.grKey,
    marks: (s) => `${s.setKey}|${s.set}`,
    "mark-look": (s) => `${s.lookKey}|${s.set}|${ST.get("ui.member") || 0}|${present(s)}`,
    placement: (s) => s.layKey,
    "mark-roles": (s) => s.useKey,
  };
  // Every control made while a panel builds is recorded, so the panel can sync them all.
  const recorded = [];
  for (const name of ["range", "choice", "colour", "action"]) {
    const make = U[name];
    U[name] = (...a) => { const c = make(...a); recorded.push(c); return c; };
  }
  const built = {};
  const paintPanel = (id, s) => {
    const box = document.querySelector(`[data-pal-panel="${id}"]`);
    if (!box || !PANELS[id]) return;
    const sig = SIG[id](s);
    if (built[id]?.sig !== sig) {
      const focus = box.contains(document.activeElement) ? document.activeElement.closest("[data-fk]")?.dataset.fk : null;
      recorded.length = 0;
      const { kids } = PANELS[id](s);
      box.replaceChildren(...kids.map((c) => c.el || c));
      built[id] = { sig, controls: recorded.splice(0) };
      if (focus) (box.querySelector(`[data-fk="${CSS.escape(focus)}"]`) || box.querySelector("button:not(:disabled), input"))?.focus();
    }
    for (const c of built[id].controls) c.sync();
  };

  // ---- Stage ----
  const thumbs = (s, role) => `<div class="pal-strip" role="group" aria-label="Slide role">${D.ROLES.map(([r, name]) =>
    `<div class="pal-thumb" role="button" tabindex="0" data-role="${r}" aria-pressed="${r === role}" aria-label="Show ${name} slide"><div class="pal-thumb-label"><span>${name}</span><span class="pal-thumb-ground">${SHORT[s.grounds[r]]}</span></div>${R.slide(r, s)}</div>`).join("")}</div>`;
  const ratioCell = (fg, bg) => { const r = C.ratio(fg, bg); return `<span class="pal-aa${r < 3 ? " is-low" : ""}" style="color:${fg};background:${bg}" title="${C.grade(r)}"><b>Aa</b><span>${r.toFixed(1)}</span></span>`; };
  const matrix = (s) => {
    const ks = D.COLOUR_KEYS.filter((c) => s.colours[c]);
    return `<div class="pal-matrix" style="--n:${ks.length}"><span></span>${ks.map((c) => `<span class="pal-mx-head">${SHORT[c]}</span>`).join("")}${ks.map((g) =>
      `<span class="pal-mx-head">On ${SHORT[g].toLowerCase()}</span>${ks.map((f) => (f === g ? `<span class="pal-aa is-self" style="background:${s.colours[g]}"></span>` : ratioCell(s.colours[f], s.colours[g]))).join("")}`).join("")}</div>`;
  };
  const pairs = (s) => `<div class="pal-pairs">${D.ROLES.map(([r, name]) => {
    const g = s.ground(s.grounds[r]), t = C.ratio(g.fg, g.bg), l = C.ratio(g.acc, g.bg);
    const low = t < 4.5 || l < 3 ? `<span class="pal-warn">${t < 4.5 ? "Text below 4.5" : "Label below 3"}</span>` : `<span class="pal-grade">${C.grade(t)}</span>`;
    return `<div class="pal-pair"><span class="pal-aa" style="color:${g.fg};background:${g.bg}"><b>Aa</b><i style="color:${g.acc}">Aa</i></span><span class="pal-name">${name}</span><span class="pal-ratio">${t.toFixed(2)}</span><span class="pal-ratio is-2">${l.toFixed(2)}</span>${low}</div>`;
  }).join("")}<div class="pal-pair is-head"><span></span><span></span><span class="pal-ratio">Text</span><span class="pal-ratio is-2">Label</span><span></span></div></div>`;
  const groundCards = (s, role) => `<div class="pal-gcards" role="group" aria-label="${roleName[role]} ground">${D.COLOUR_KEYS.filter((c) => s.colours[c]).map((c) =>
    `<button type="button" class="pal-gcard" data-ground="${c}" aria-pressed="${s.grounds[role] === c}"><span class="pal-thumb-label"><span>${SHORT[c]}</span><span class="pal-thumb-ground">${C.ratio(s.ground(c).fg, s.colours[c]).toFixed(1)}</span></span>${R.slide(role, { ...s, grounds: { ...s.grounds, [role]: c } })}</button>`).join("")}</div>`;
  const FOCUS = { title: [0.03, 0.6], section: [0.03, 0.7], transition: [0.03, 0.7], content: [0.03, 0.36], diagram: [0.03, 0.3] };
  const crop = (s, role, vars, cls = "") => { const [x, y] = FOCUS[role]; return `<div class="pal-crop${cls}" style="--fx:${x};--fy:${y}">${R.slide(role, s, "", vars)}</div>`; };

  const EXTRA = {
    palette: (s) => matrix(s),
    rhythm: (s, role) => groundCards(s, role) + pairs(s),
    grain: (s, role) => (s.grKey === "none" ? "" : `<div class="pal-true"><p class="pal-caption">Projected size, 1:1 at 1920 × 1080</p>${crop(s, role, "", " is-true")}</div>`),
  };

  // Option pictures in the controls column: the real effect of each starting point.
  const PICS = {
    palette: (s, k) => { const base = D.PALETTES[k], o = ST.get(`colours.${k}`) || {}; return `<span class="pal-bars">${D.COLOUR_KEYS.map((c) => (o[c] === null ? "" : C.normHex(o[c]) || base[c]?.[1])).filter(Boolean).map((hex) => `<i style="background:${hex}"></i>`).join("")}</span>`; },
    grain: (s, k, role) => crop(s, role, R.grainVars(s, k)),
    marks: (s, k) => { const set = k === "none" ? [] : (ST.get(`sets.${k}`) || D.SETS[k].set); return `<span class="pal-sil" style="background:${s.colours.paper};color:${s.colours.ink}">${set.slice(0, 4).map((id) => S.svg(id, { cls: "pal-shape-icon" })).join("") || "<em>No marks</em>"}</span>`; },
    "mark-look": (s, k) => { const look = (id) => ({ colour: "auto", style: D.LOOKS[k].style, hole: D.LOOKS[k].hole && S.canHole(id), rot: 0, ...(ST.get(`look.${k}.${id}`) || {}) }), g = s.ground("ink"); return `<span class="pal-sil" style="background:${g.bg}">${s.set.slice(0, 3).map((id, i) => { const lk = look(id); return S.svg(id, { ...lk, colour: lk.colour !== "auto" && s.colours[lk.colour] ? s.colours[lk.colour] : g.marks[i % g.marks.length], cls: "pal-shape-icon" }); }).join("") || "<em>No marks</em>"}</span>`; },
    placement: (s, k, role) => { const r = s.uses[role] === "layout" ? role : "title"; return `<span class="pal-mini">${R.slide(r, { ...s, layKey: k, uses: { ...s.uses, [r]: "layout" } })}</span>`; },
  };

  const render = () => {
    const s = R.resolve(), st = root();
    if (!st || !active) return;
    st.setAttribute("style", R.grainVars(s));
    paintPanel(active, s);
    let role = ST.get("ui.role");
    if (!D.ROLES.some(([r]) => r === role)) role = "title";
    const stage = sec(active)?.querySelector("[data-pal-stage]");
    if (stage) {
      const focus = stage.contains(document.activeElement) ? (document.activeElement.dataset.role ? `[data-role="${document.activeElement.dataset.role}"].pal-thumb` : document.activeElement.dataset.ground ? `[data-ground="${document.activeElement.dataset.ground}"]` : null) : null;
      stage.innerHTML = `<div class="pal-main${active === "placement" ? " is-draggable" : ""}">${R.slide(role, s)}</div>${thumbs(s, role)}${EXTRA[active]?.(s, role) || ""}`;
      const main = stage.querySelector(".pal-main .pal-slide");
      st.style.setProperty("--main-w", `${main.getBoundingClientRect().width}px`);
      R.clearText(main, s.avoid);
      const hidden = {};
      for (const t of stage.querySelectorAll(".pal-thumb .pal-slide")) { const n = R.clearText(t, s.avoid); if (n) hidden[t.dataset.role] = n; }
      for (const t of stage.querySelectorAll(".pal-gcard .pal-slide, .pal-crop .pal-slide")) R.clearText(t, s.avoid);
      lastHidden = hidden;
      const note = document.querySelector("[data-pal-hidden]");
      if (note) note.textContent = Object.keys(hidden).length ? `Hidden near text: ${Object.entries(hidden).map(([r, n]) => `${roleName[r]} ${n}`).join(", ")}` : s.avoid ? "No marks touch text" : "";
      if (focus) stage.querySelector(focus)?.focus();
    }
    // Option pictures for this step.
    if (PICS[active]) for (const pic of sec(active).querySelectorAll("[data-pic]")) {
      pic.innerHTML = PICS[active](s, pic.dataset.pic, role);
      for (const sl of pic.querySelectorAll(".pal-slide")) R.clearText(sl, s.avoid);
    }
  };
  let lastHidden = {};
  let queued = false;
  const update = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); };

  // ---- Interactions ----
  const pickRole = (r) => { ST.set("ui.role", r); };
  document.addEventListener("click", (e) => {
    const t = e.target.closest(".pal-thumb"); if (t) return pickRole(t.dataset.role);
    const g = e.target.closest(".pal-gcard");
    if (g) { const s = R.resolve(), role = ST.get("ui.role") || "title"; return edit("rhythm", `grounds.${s.rhKey}.${role}`, g.dataset.ground === D.RHYTHMS[s.rhKey].grounds[role] ? undefined : g.dataset.ground); }
    // A card's picture selects it too (the card holds no other controls).
    const card = e.target.closest(".pal-cards .jig-card");
    if (card && !e.target.closest(".jig-pick")) card.querySelector('input[type="radio"]')?.click();
  });
  document.addEventListener("keydown", (e) => {
    const t = e.target.closest?.(".pal-thumb");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickRole(t.dataset.role); }
  });
  // Drag on the main slide to place the layout's anchor.
  let dragging = false;
  const place = (e) => {
    const sl = e.target.closest?.(".pal-main.is-draggable .pal-slide") || (dragging && document.querySelector(".pal-main.is-draggable .pal-slide"));
    if (!sl) return;
    const b = sl.getBoundingClientRect(), s = R.resolve();
    const x = Math.round(Math.min(100, Math.max(0, ((e.clientX - b.left) / b.width) * 100)) * 2) / 2, y = Math.round(Math.min(100, Math.max(0, ((e.clientY - b.top) / b.height) * 100)) * 2) / 2;
    ST.set(`place.${s.layKey}.x`, x); ST.set(`place.${s.layKey}.y`, y); commit("placement");
  };
  document.addEventListener("pointerdown", (e) => { if (e.button === 0 && e.target.closest(".pal-main.is-draggable") && !root().classList.contains("is-commenting")) { dragging = true; e.preventDefault(); place(e); } });
  document.addEventListener("pointermove", (e) => { if (dragging) place(e); });
  for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { dragging = false; });

  // ---- First round migration ----
  const migrate = () => {
    if (ST.get("ui.migrated")) return;
    const raw = (id) => { try { return JSON.parse(localStorage.getItem(`jig:lgtm-palettes-v1:${id}`)) || {}; } catch { return {}; } };
    // Grain was one tile with amount and speck size, saved as "set"; that tile is now Fine speckle.
    if (chosen("grain") === "set") {
      const v = raw("grain").values || {}, o = {};
      if (Number.isFinite(v.amount)) o.amount = v.amount;
      if (Number.isFinite(v.size)) o.size = v.size;
      if (Object.keys(o).length) ST.set("grain.speckle", o);
      radio("grain", "speckle")?.click();
    }
    // Marks had one size and count for intro slides; they seed the Cluster layout.
    const mv = chosen("marks") ? raw("marks").values || {} : {};
    const seed = {};
    if (Number.isFinite(mv.size)) seed.size = mv.size;
    if (Number.isFinite(mv.count)) seed.count = Math.min(5, mv.count);
    if (Object.keys(seed).length) ST.set("place.cluster", seed);
    ST.set("ui.migrated", 1);
  };

  // ---- Export: exact values beside the shell's choices ----
  document.addEventListener("jig:export", (e) => {
    const s = R.resolve(), out = e.detail.sections;
    const note = (id, path) => `${chosen(id) ? "" : " (preview default, not chosen)"}${path && ST.edited(path) ? " (edited)" : ""}`;
    const P = D.PALETTES[s.palKey];
    out.push("", "## Exact values", "Units: px on a 1920 × 1080 slide; x and y are % of slide width and height.");
    out.push(`- Palette: ${P.name}${note("palette", `colours.${s.palKey}`)}: ${D.COLOUR_KEYS.filter((c) => s.colours[c]).map((c) => `${D.COLOUR_ROLE[c]} ${s.names[c]} ${s.colours[c]}`).join(", ")}`);
    out.push(`- Grounds (${D.RHYTHMS[s.rhKey].name})${note("rhythm", `grounds.${s.rhKey}`)}: ${D.ROLES.map(([r, n]) => { const g = s.ground(s.grounds[r]); return `${n} on ${SHORT[s.grounds[r]].toLowerCase()} ${g.bg}, text ${g.fg} ${C.ratio(g.fg, g.bg).toFixed(2)}:1, label ${g.acc} ${C.ratio(g.acc, g.bg).toFixed(2)}:1`; }).join("; ")}`);
    const gp = s.grain;
    out.push(s.grKey === "none" ? `- Grain: none${note("grain")}` : `- Grain: ${D.GRAINS[s.grKey].name}${note("grain", `grain.${s.grKey}`)}: amount ${gp.amount} %, scale ${gp.size} px per tile pixel (256 px tile at ${256 * gp.size} px), light flecks ${gp.light} % of amount in ${gp.tint === "warm" ? "#FFF8EB" : s.colours.paper}, dark flecks ${D.TINTS.find(([k]) => k === gp.tint)[1].toLowerCase()} ${gp.tint === "warm" ? "#1C140E" : gp.tint === "a1" ? s.col("a1") : s.colours.ink}, blend ${gp.blend}; above marks, below text`);
    const ORD = ["primary", "secondary", "third", "fourth"];
    out.push(`- Shapes (${D.SETS[s.setKey].name})${note("marks", `sets.${s.setKey}`)}: ${s.set.length ? s.set.map((id, i) => `${ORD[i]} ${S.BY[id].name} (${id})`).join(", ") : "none"}`);
    if (s.set.length) out.push(`- Shape look (${D.LOOKS[s.lookKey].name})${note("mark-look", `look.${s.lookKey}`)}: ${s.set.map((id) => { const l = s.look(id); return `${S.BY[id].name}: colour ${l.colour === "auto" ? "auto (best contrast on each ground)" : `${SHORT[l.colour].toLowerCase()} ${s.colours[l.colour] || ""}`}, ${l.style}, centre hole ${S.canHole(id) ? (l.hole ? "on" : "off") : "n/a"}, size ${l.scale} %, rotation ${l.rot}°${S.canWobble(id) ? `, wobble ${l.wobble} %` : ""}`; }).join("; ")}`);
    const params = (k) => D.LAYOUTS[k].uses.map((n) => `${D.PARAMS[n][0].toLowerCase()} ${s.params(k)[n]}${D.PARAMS[n][1] ? ` ${D.PARAMS[n][1]}` : ""}`).join(", ");
    out.push(`- Placement: ${D.LAYOUTS[s.layKey].name}${note("placement", `place.${s.layKey}`)}: ${params(s.layKey)}; keep clear of text ${s.avoid ? "on" : "off"}`);
    if (s.layKey !== "margin" && Object.values(s.uses).includes("margin")) out.push(`- Margin mark (for slides set to Margin): ${params("margin")}`);
    out.push(`- Mark use (${D.USE_SETS[s.useKey].name})${note("mark-roles", `uses.${s.useKey}`)}: ${D.ROLES.map(([r, n]) => `${n.toLowerCase()} ${s.uses[r]}`).join(", ")}`);
    if (Object.keys(lastHidden).length) out.push(`- Marks hidden to keep text clear: ${Object.entries(lastHidden).map(([r, n]) => `${roleName[r].toLowerCase()} ${n}`).join(", ")}`);
    out.push("- Type (provisional, for colour only): Newsreader 400 display 144 px and heading 112 px; Inter 400 body 48 px, 500 labels 30 px");
  });

  const start = () => {
    migrate();
    ST.flush(); // the shell rewrote the fragment on start; put these variables back beside it
    active = document.querySelector(".jig-step:not([hidden])")?.dataset.decision || null;
    document.addEventListener("jig:step", (e) => { active = e.detail.id; update(); });
    for (const ev of ["jig:change", "jig:value", "pal:change"]) document.addEventListener(ev, update);
    if (window.ResizeObserver) new ResizeObserver(() => update()).observe(root());
    render();
    document.fonts?.ready.then(update);
  };
  if (window.Jig) start(); else document.addEventListener("DOMContentLoaded", start);
})();
