// LGTM typography jig, round 3: classic-modern headings with normal proportions, real cuts and axes only.
// Runs after the shared shell (type-shell/stepper.js, props.js) has built the steps. type-migrate.js has already
// retired earlier rounds' rejected heading faces. Sources and rationale: design/typography-notes.md.
(() => {
  const V = "1126f";
  const BASE = "../assets/fonts/";

  // Every file the page draws with, all self-hosted OFL. Weights and axes were read from each file; see assets/fonts/manifest.json.
  const FILES = {
    allo: { label: "Allo", family: "Allo", file: "allo/AlloVariable.woff2", weight: "100 900" },
    manrope: { label: "Manrope", family: "Manrope", file: "manrope/Manrope-VF.ttf", weight: "200 800" },
    instrument: { label: "Instrument Sans", family: "Instrument Sans", file: "instrument-sans/InstrumentSans-VF.ttf", weight: "400 700", stretch: "75% 100%" },
    lora: { label: "Lora", family: "Lora", file: "lora/Lora-VF.ttf", weight: "400 700" },
    "lora-italic": { label: "Lora Italic", family: "Lora", file: "lora/Lora-Italic-VF.ttf", weight: "400 700", style: "italic" },
    fraunces: { label: "Fraunces", family: "Fraunces", file: "fraunces/Fraunces-VF.ttf", weight: "100 900" },
    "fraunces-italic": { label: "Fraunces Italic", family: "Fraunces", file: "fraunces/Fraunces-Italic-VF.ttf", weight: "100 900", style: "italic" },
    sourcesans: { label: "Source Sans 3", family: "Source Sans 3", file: "source-sans-3/SourceSans3-VF.ttf", weight: "200 900" },
  };

  // Heading faces: each offers only its real variable axes (control name per axis). Nothing is synthesised.
  // Italic emphasis is offered for Lora and Fraunces only, the two faces with a true italic in this comparison.
  const FACES = {
    allo: { name: "Allo", group: "Allo", file: "allo", wght: [100, 900], weightKey: "allo-weight", axes: [["opsz", "allo-opsz"], ["ROND", "allo-rond"]], noItalic: "Allo has no italic", range: "variable wght 100–900, opsz 9–32, ROND 0–100; no italic" },
    manrope: { name: "Manrope", group: "Manrope", file: "manrope", wght: [200, 800], weightKey: "manrope-weight", axes: [], noItalic: "Manrope has no italic", range: "variable wght 200–800; no italic" },
    instrument: { name: "Instrument Sans", group: "Instrument Sans", file: "instrument", wght: [400, 700], weightKey: "inst-weight", axes: [["wdth", "inst-wdth"]], noItalic: "Italic is compared for Lora and Fraunces only", range: "variable wght 400–700, wdth 75–100; italic not used in this comparison" },
    lora: { name: "Lora", group: "Lora", file: "lora", italic: "lora-italic", wght: [400, 700], weightKey: "lora-weight", axes: [], range: "variable wght 400–700, true italic 400–700; no optical size or width axis" },
    fraunces: { name: "Fraunces", group: "Fraunces", file: "fraunces", italic: "fraunces-italic", wght: [100, 900], weightKey: "head-weight", axes: [["opsz", "head-opsz"], ["SOFT", "head-soft"], ["WONK", "head-wonk"]], range: "variable wght 100–900, opsz 9–144, SOFT 0–100, WONK 0–1, true italic" },
  };
  const FACE_ORDER = ["allo", "manrope", "instrument", "lora", "fraunces"];
  const faceKeys = fk => [FACES[fk].weightKey, ...FACES[fk].axes.map(a => a[1])];

  // Body and label families. A heading face can also set the body.
  const BODYFAM = {
    allo: { name: "Allo", file: "allo", wght: [100, 900], opsz: [9, 32], rond: [0, 100] },
    manrope: { name: "Manrope", file: "manrope", wght: [200, 800] },
    sourcesans: { name: "Source Sans 3", file: "sourcesans", wght: [200, 900] },
    instrument: { name: "Instrument Sans", file: "instrument", wght: [400, 700], wdth: [75, 100] },
    lora: { name: "Lora", file: "lora", wght: [400, 700] },
    fraunces: { name: "Fraunces", file: "fraunces", wght: [100, 900], opsz: [9, 144] },
  };
  const SANS = ["allo", "manrope", "sourcesans", "instrument"];

  // Starting points per face, in unscaled 1280 × 720 px; tracking is % of the em. The first is the preview default.
  // Sizes match across faces so their shapes compare fairly. Normal widths and gentle tracking only.
  const head = (title, size, leading, tracking) => ({ "title-size": title, "head-size": size, "head-leading": leading, "head-tracking": tracking });
  const PRESETS = {
    allo: [
      ["650", { "allo-weight": 650, "allo-opsz": 32, "allo-rond": 30, ...head(112, 88, 1.06, -1) }],
      ["700", { "allo-weight": 700, "allo-opsz": 32, "allo-rond": 30, ...head(112, 88, 1.06, -1) }],
      ["Larger", { "allo-weight": 700, "allo-opsz": 32, "allo-rond": 30, ...head(120, 96, 1.04, -1.5) }],
    ],
    manrope: [
      ["600", { "manrope-weight": 600, ...head(112, 88, 1.06, -1.5) }],
      ["700", { "manrope-weight": 700, ...head(112, 88, 1.06, -1.5) }],
      ["Larger", { "manrope-weight": 700, ...head(120, 96, 1.04, -2) }],
    ],
    instrument: [
      ["600", { "inst-weight": 600, "inst-wdth": 100, ...head(112, 88, 1.06, -1.5) }],
      ["650", { "inst-weight": 650, "inst-wdth": 100, ...head(112, 88, 1.06, -1.5) }],
      ["700", { "inst-weight": 700, "inst-wdth": 100, ...head(112, 88, 1.06, -1.5) }],
    ],
    lora: [
      ["600", { "lora-weight": 600, ...head(112, 88, 1.08, -1) }],
      ["700", { "lora-weight": 700, ...head(112, 88, 1.08, -1) }],
      ["Larger", { "lora-weight": 700, ...head(120, 96, 1.06, -1.5) }],
    ],
    fraunces: [
      ["Restrained", { "head-weight": 650, "head-opsz": 72, "head-soft": 0, "head-wonk": 0, ...head(112, 88, 1.04, -2) }],
      ["Heavier", { "head-weight": 700, "head-opsz": 72, "head-soft": 0, "head-wonk": 0, ...head(112, 88, 1.04, -2) }],
      ["Lighter", { "head-weight": 600, "head-opsz": 72, "head-soft": 0, "head-wonk": 0, ...head(112, 88, 1.04, -1.5) }],
    ],
  };
  const BODY = {
    allo: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0, "body-opsz": 24, "body-rond": 30 },
    manrope: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0 },
    sourcesans: { "body-size": 38, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0 },
    instrument: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0, "body-wdth": 100 },
    lora: { "body-size": 36, "body-weight": 400, "body-leading": 1.34, "body-tracking": 0 },
    fraunces: { "body-size": 36, "body-weight": 400, "body-leading": 1.32, "body-tracking": 0, "body-opsz": 24 },
  };
  const LABELS = { "label-size": 30, "label-weight": 550 };

  // Specimen words from the talk. Authored breaks use "|"; em is the short phrase that takes emphasis.
  const HEADS = {
    title: { text: "Speculative Design in Unreasonable Times", em: "Unreasonable Times", br: "Speculative Design|in Unreasonable Times" },
    section: { text: "Think it through", em: "through", br: "Think it through" },
    claim: { text: "Hard decisions need thicker interfaces", em: "thicker interfaces", br: "Hard decisions need|thicker interfaces" },
    long: { text: "Where does a human see the agent’s way of seeing?", em: "way of seeing", br: "Where does a human see|the agent’s way of seeing?" },
    body: { text: "A practice and a problem", em: "a problem", br: "A practice|and a problem" },
    diagram: { text: "The practice", em: "practice", br: "The practice" },
  };
  const ROLES = [["title", "Title"], ["section", "Section"], ["claim", "Claim"], ["long", "Long heading"], ["body", "Body"], ["diagram", "Diagram"]];

  const init = () => {
    if (!window.Jig) return;
    const sec = id => document.querySelector(`[data-decision="${id}"]`);
    const range = (id, n) => sec(id).querySelector(`input[type="range"][name="${n}"]`);
    const val = (id, n) => Number(range(id, n).value);
    const values = id => Object.fromEntries([...sec(id).querySelectorAll('input[type="range"][name]')].map(r => [r.name, Number(r.value)]));
    const answered = id => !!sec(id).dataset.choice;
    const key = id => String(Jig.pick(id) || "").split(" ")[0];
    const fmt = n => String(Math.round(n * 1000) / 1000).replace("-", "−");
    const em = pct => Math.round(pct * 10) / 1000; // tracking % of the em, to em
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
    // Saved state as the shell stores it: localStorage, or the #jig= fragment when storage is blocked.
    const stored = id => {
      const k = `jig:${document.body.dataset.jig}:${id}`;
      try { return JSON.parse(localStorage.getItem(k)) || {}; } catch {}
      try {
        const m = location.hash.match(/(?:^#|&)jig=([^&]+)/);
        const memo = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
        return JSON.parse(memo[k]) || {};
      } catch { return {}; }
    };
    // A face's own weight and axes count as chosen only after the heading step is edited while that face is showing.
    // The shell's choose() saves every control at once, so saved values alone can't say which face was seen; the
    // tuned faces are kept beside the state, including in fragment recovery.
    // Saved defaults for hidden controls never approve an unseen face's axes.
    const TUNED = `jig:${document.body.dataset.jig}:@headFaces`;
    const previousTuned = stored("@headFaces");
    const tuned = new Set(Array.isArray(previousTuned) ? previousTuned : []);
    const persistTuned = () => {
      const value = JSON.stringify([...tuned]);
      try { localStorage.setItem(TUNED, value); return; } catch {}
      try {
        const m = location.hash.match(/(?:^#|&)jig=([^&]+)/);
        const memo = m ? JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))))) : {};
        memo[TUNED] = value;
        const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(memo)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const hash = m ? location.hash.replace(/((?:^#|&)jig=)[^&]*/, (_, prefix) => prefix + encoded) : `#jig=${encoded}`;
        history.replaceState(null, "", location.pathname + location.search + hash);
      } catch {}
    };
    const faceChosen = fk => answered("heading") && tuned.has(fk);
    const markHead = e => {
      if (e.detail?.id !== "heading" || !(e.detail.name || e.detail.choice)) return;
      tuned.add(faces().face);
      persistTuned();
    };
    document.addEventListener("jig:value", markHead);
    document.addEventListener("jig:change", markHead);
    // These events follow the shell's fragment write. Re-attach this extra
    // record synchronously so even an immediate reload keeps its ownership.
    for (const event of ["jig:value", "jig:change", "jig:step"]) {
      document.addEventListener(event, persistTuned);
    }

    // ---- fonts: real files only. Each face reports loading, loaded or failed; a slide waits for exactly the faces it uses.
    const status = {};
    const failedLine = id => `${FILES[id].label}: assets/fonts/${FILES[id].file} (${status[id].msg})`;
    const root = document.querySelector(".jig-stepper");
    const alert = el("div", "ts-alert"); alert.setAttribute("role", "alert"); alert.hidden = true;
    root.querySelector("[data-decision]").before(alert);
    const paintAlert = () => {
      const failed = Object.keys(status).filter(id => status[id].state === "failed");
      alert.hidden = !failed.length;
      if (!failed.length) return;
      alert.replaceChildren(
        el("p", "ts-alert-title", "Some fonts did not load, so only slides using them are hidden. The other faces still work."),
        ...failed.map(id => el("p", null, failedLine(id))),
        el("p", null, "Check those files exist in assets/fonts and match SHA256SUMS, then reload."),
      );
      const again = el("button", "jig-btn", "Reload"); again.type = "button"; again.onclick = () => location.reload();
      alert.append(again);
    };
    const settle = (id, state, msg = "") => {
      if (status[id].state !== "loading") return;
      status[id] = { state, msg };
      paintAlert(); update();
    };
    for (const [id, F] of Object.entries(FILES)) {
      status[id] = { state: "loading", msg: "" };
      try {
        const face = new FontFace(F.family, `url("${BASE}${F.file}?v=${V}")`, { style: F.style || "normal", weight: F.weight, ...(F.stretch ? { stretch: F.stretch } : {}), display: "block" });
        document.fonts.add(face);
        face.load().then(() => settle(id, "ok"), err => settle(id, "failed", err?.message || "did not load"));
      } catch (err) { status[id] = { state: "failed", msg: err.message }; }
    }
    const ready = ids => ids.every(id => status[id].state === "ok");
    const names = ids => [...new Set(ids.map(id => FILES[id].label))].join(", ");

    // ---- current faces and values
    const faces = (forceFace) => {
      const face = forceFace || (FACES[key("pair")] ? key("pair") : "allo");
      const sans = SANS.includes(key("sans")) ? key("sans") : "allo";
      const wantBody = key("bodyface") === "serif";
      return { face, sans, bodyInFace: wantBody, body: wantBody ? face : sans }; // every heading face can also set the body
    };
    const headOf = (fk, v) => {
      const F = FACES[fk], weight = clamp(v[F.weightKey], F.wght);
      return { file: F.file, family: FILES[F.file].family, weight, axes: F.axes.map(([tag, n]) => `"${tag}" ${v[n]}`), label: `${F.name} ${weight}` };
    };
    const spec = (forceFace) => {
      const f = faces(forceFace), v = values("heading"), F = FACES[f.face];
      const emWant = key("emphasis") || "roman";
      const emphasis = emWant === "italic" && !F.italic ? "roman" : emWant;
      const B = BODYFAM[f.body];
      return {
        f, v, F, head: headOf(f.face, v),
        title: v["title-size"], size: v["head-size"], leading: v["head-leading"], tracking: v["head-tracking"],
        emWant, emphasis, phrase: clamp(val("emphasis", "phrase-weight"), F.wght),
        lines: key("lines") || "balance", measure: val("lines", "measure"),
        body: { size: val("body", "body-size"), weight: clamp(val("body", "body-weight"), B.wght), leading: val("body", "body-leading"), tracking: val("body", "body-tracking"), opsz: val("body", "body-opsz"), rond: val("body", "body-rond"), wdth: val("body", "body-wdth") },
        label: { size: val("body", "label-size"), weight: val("body", "label-weight") },
      };
    };
    const familyAxes = (k, b, opsz) => {
      const F = BODYFAM[k], a = [];
      if (F.opsz && opsz != null) a.push(`"opsz" ${opsz}`);
      if (F.rond) a.push(`"ROND" ${b.rond}`);
      if (F.wdth) a.push(`"wdth" ${b.wdth}`);
      return a;
    };
    const bodyAxes = s => familyAxes(s.f.body, s.body, s.body.opsz);
    const labelAxes = s => familyAxes(s.f.sans, s.body, null); // labels use automatic optical sizing
    const needs = s => [s.head.file, ...(s.emphasis === "italic" ? [s.F.italic] : []), BODYFAM[s.f.body].file, BODYFAM[s.f.sans].file];

    // ---- controls that depend on the chosen families
    const repaint = r => {
      const row = r.closest(".jig-range"), num = row?.querySelector(".jig-range-number");
      if (num) { num.min = r.min; num.max = r.max; num.value = r.value; }
      row?.style.setProperty("--range-progress", (Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min)) || 0);
    };
    const lineOf = r => r.closest(".jig-prop-line") || r.closest(".jig-range");
    // Hidden controls keep their limits, so a value saved for another family is not clamped away while it is unused.
    const bound = (id, n, lo, hi, show = true) => {
      const r = range(id, n);
      lineOf(r).hidden = !show;
      if (!show) return;
      if (r.min !== String(lo)) r.min = lo;
      if (r.max !== String(hi)) r.max = hi;
      repaint(r);
    };
    const group = (id, name) => [...sec(id).querySelectorAll(".jig-props-group")].find(g => g.querySelector(".jig-prop-head")?.textContent === name);
    let quiet = false;
    const follow = (id, vals) => {
      let changed = false;
      for (const [n, v] of Object.entries(vals)) {
        const r = range(id, n);
        if (r && Number(r.value) !== v) { r.value = String(v); repaint(r); changed = true; }
      }
      return changed;
    };
    const option = (id, k) => [...sec(id).querySelectorAll(".jig-pick input")].find(i => i.value.split(" ")[0] === k);
    const setOff = (id, k, off, why) => {
      const input = option(id, k); if (!input) return;
      input.disabled = off;
      const pick = input.closest(".jig-pick");
      pick.classList.toggle("is-off", off);
      if (off) pick.title = why; else pick.removeAttribute("title");
    };
    const sync = () => {
      const f = faces(), F = FACES[f.face], B = BODYFAM[f.body], L = BODYFAM[f.sans];
      for (const k of FACE_ORDER) { const g = group("heading", FACES[k].group); if (g) g.hidden = k !== f.face; }

      setOff("emphasis", "italic", !F.italic, F.noItalic);
      bound("emphasis", "phrase-weight", ...F.wght);
      range("emphasis", "phrase-weight").closest(".jig-range").hidden = key("emphasis") !== "weight";

      bound("body", "body-weight", ...B.wght);
      bound("body", "body-opsz", ...(B.opsz || [6, 72]), !!B.opsz);
      bound("body", "body-rond", 0, 100, !!B.rond);
      bound("body", "body-wdth", 75, 100, !!B.wdth);
      group("body", "Body axes").hidden = !(B.opsz || B.rond || B.wdth);
      bound("body", "label-weight", ...L.wght);

      // Heading starting points follow the face.
      const presets = PRESETS[f.face];
      sec("heading").querySelectorAll("[data-ts-preset]").forEach((b, i) => {
        b.textContent = presets[i][0];
        b.dataset.preset = Object.entries(presets[i][1]).map(([n, v]) => `${n} ${v}`).join(", ");
      });
      const bodyVals = { ...BODY[f.body], ...LABELS };
      const shown = Object.fromEntries(Object.entries(bodyVals).filter(([n]) => !lineOf(range("body", n)).hidden));
      const set = (name, vals) => { const b = sec("body").querySelector(`[data-ts-preset="${name}"]`); if (b) b.dataset.preset = Object.entries(vals).map(([n, v]) => `${n} ${v}`).join(", "); };
      set("research", shown);
      set("larger", { ...shown, "body-size": shown["body-size"] + 4, "label-size": shown["label-size"] + 2 });

      // Unanswered steps show the research values for the current faces; an edit makes them the reviewer's own.
      if (!answered("heading")) follow("heading", presets[0][1]);
      if (!answered("body")) follow("body", shown);
      quiet = true;
      for (const id of ["heading", "body"]) document.dispatchEvent(new CustomEvent("jig:value", { detail: { id, name: null } }));
      quiet = false;
    };

    // ---- specimen slides
    const compose = (role, s) => {
      const h = HEADS[role];
      const mark = t => {
        if (s.emphasis === "roman" || !t.includes(h.em)) return t;
        return t.replace(h.em, `<em class="ts-em${s.emphasis === "weight" ? " is-weight" : ""}">${h.em}</em>`);
      };
      return s.lines === "authored" ? h.br.split("|").map(mark).join("<br>") : mark(h.text);
    };
    const slideHtml = (role, s) => {
      const H = compose(role, s);
      const meta = (...xs) => `<div class="ts-meta">${xs.map(x => `<span>${x}</span>`).join("")}</div>`;
      if (role === "title") return `${meta("LGTM keynote", "Seattle, 7 December 2026")}<h1 class="ts-title">${H}</h1><p class="ts-byline">Maggie Appleton</p>`;
      if (role === "section") return `${meta("02", "The speculative-designer toolkit")}<h1 class="ts-title">${H}</h1>`;
      if (role === "claim") return `${meta("Bet 1")}<h2 class="ts-head">${H}</h2>`;
      if (role === "long") return `${meta("Section 4")}<h2 class="ts-head">${H}</h2>`;
      if (role === "body") return `<h2 class="ts-head">${H}</h2><div class="ts-body"><p>Signals log · a bet a quarter · an artefact a quarter</p><p>Not everyone needs to become a labs team. Everyone should keep their heads up.</p></div>`;
      const ticks = Array.from({ length: 13 }, () => "<i></i>").join("");
      const marks = cls => [1, 2, 3, 4].map(n => `<span class="ts-dg-cell"><b class="${cls}">${n}</b></span>`).join("");
      return `<h2 class="ts-head">${H}</h2>
        <div class="ts-diagram">
          <span class="ts-dg-q"></span><span class="ts-dg-q">Q1</span><span class="ts-dg-q">Q2</span><span class="ts-dg-q">Q3</span><span class="ts-dg-q">Q4</span><span class="ts-dg-q"></span>
          <span class="ts-dg-label">Signals log</span><span class="ts-dg-track">${ticks}</span><span class="ts-dg-note">Weekly</span>
          <span class="ts-dg-label">A bet</span>${marks("ts-dg-bet")}<span class="ts-dg-note">4 a year</span>
          <span class="ts-dg-label">An artefact</span>${marks("ts-dg-art")}<span class="ts-dg-note">4 a year</span>
        </div>`;
    };
    const vars = s => ({
      "--ts-head-font": `"${s.head.family}"`,
      "--ts-head-weight": s.head.weight,
      "--ts-head-axes": s.head.axes.join(", ") || "normal",
      "--ts-body-font": `"${FILES[BODYFAM[s.f.body].file].family}"`,
      "--ts-sans": `"${FILES[BODYFAM[s.f.sans].file].family}"`,
      "--ts-title-size": `${s.title}px`,
      "--ts-head-size": `${s.size}px`,
      "--ts-head-leading": s.leading,
      "--ts-head-tracking": `${em(s.tracking)}em`,
      "--ts-phrase-weight": s.phrase ?? s.head.weight,
      "--ts-measure": `${s.measure}px`,
      "--ts-wrap": s.lines === "natural" ? "wrap" : s.lines === "authored" ? "nowrap" : "balance",
      "--ts-body-size": `${s.body.size}px`,
      "--ts-body-weight": s.body.weight,
      "--ts-body-leading": s.body.leading,
      "--ts-body-tracking": `${em(s.body.tracking)}em`,
      "--ts-body-axes": bodyAxes(s).join(", ") || "normal",
      "--ts-label-size": `${s.label.size}px`,
      "--ts-label-weight": s.label.weight,
      "--ts-label-axes": labelAxes(s).join(", ") || "normal",
    });

    // View-only preview state: which specimen each step shows, the ground, and one face or all five. Never exported.
    const viewKey = "jig:lgtm-typography-v1:@view";
    let view = { ground: "light", roles: {}, all: false };
    try { view = { ...view, ...JSON.parse(localStorage.getItem(viewKey) || "{}") }; } catch {}
    const saveView = () => { try { localStorage.setItem(viewKey, JSON.stringify(view)); } catch {} };
    const stages = [...document.querySelectorAll(".ts-stage")];
    const roleOf = st => view.roles[st.closest("[data-decision]").dataset.decision] || st.dataset.role;
    const scaleTo = (box, slide) => new ResizeObserver(() => { slide.style.transform = `scale(${box.clientWidth / 1280})`; }).observe(box);
    const newSlide = () => { const s = el("div", "ts-slide"); s.setAttribute("aria-label", "Specimen slide, 1280 by 720"); return s; };

    for (const st of stages) {
      const slide = newSlide(), note = el("div", "ts-stage-note", "Loading fonts");
      st.append(slide, note);
      scaleTo(st, slide);
    }
    // The face step can show all five faces at once: same words, same shared settings, each face's own cut.
    const faceStage = sec("pair").querySelector(".ts-stage");
    const quad = el("div", "ts-quad"); quad.hidden = true;
    const cells = FACE_ORDER.map(fk => {
      const cell = el("figure", "ts-cell"), box = el("div", "ts-cell-box"), slide = newSlide(), note = el("div", "ts-stage-note", "Loading fonts"), cap = el("figcaption", "ts-cell-cap");
      box.append(slide, note); cell.append(box, cap); quad.append(cell);
      scaleTo(box, slide);
      return { fk, slide, note, cap };
    });
    faceStage.append(quad);

    // The preview bar: specimen tabs, status, one or all faces, and ground; moved into whichever step is showing.
    const bar = el("div", "ts-viewbar");
    const seg = (label, items, onPick) => {
      const box = el("div", "ts-seg"); box.setAttribute("role", "group"); box.setAttribute("aria-label", label);
      const btns = items.map(([id, text]) => { const b = el("button", "jig-prop-seg", text); b.type = "button"; b.dataset.v = id; b.onclick = () => onPick(id); box.append(b); return b; });
      return { box, btns };
    };
    const roleSeg = seg("Specimen", ROLES, id => { view.roles[current()] = id; saveView(); update(); });
    const allSeg = seg("Faces shown", [["one", "One"], ["all", "All five"]], id => { view.all = id === "all"; saveView(); update(); });
    const groundSeg = seg("Ground", [["light", "Light"], ["dark", "Dark"]], id => { view.ground = id; saveView(); update(); });
    const statusBox = el("div", "ts-status"); statusBox.setAttribute("aria-live", "polite");
    const fit = el("span", "ts-fit"), loaded = el("span", "ts-loaded"), warn = el("span", "ts-warn");
    statusBox.append(fit, loaded, warn);
    bar.append(roleSeg.box, statusBox, allSeg.box, groundSeg.box);
    const current = () => document.querySelector(".jig-step:not([hidden])")?.dataset.decision || null;
    const placeBar = () => {
      const stage = document.querySelector(".jig-step:not([hidden])")?.querySelector(".ts-stage");
      if (stage && stage.previousElementSibling !== bar) stage.before(bar);
    };

    // Current setting for the step, under its controls. Grey = a preview default, not yet chosen.
    const STEP_ROWS = { pair: ["face"], heading: ["title", "heading"], emphasis: ["treatment"], lines: ["treatment"], sans: ["sans", "labels"], bodyface: ["body"], body: ["body", "labels"] };
    const readouts = [];
    for (const st of stages) {
      const step = st.closest("[data-decision]"), ctl = step.querySelector(".jig-controls");
      if (!ctl) continue;
      const box = el("dl", "ts-spec");
      ctl.append(box); readouts.push({ box, rows: STEP_ROWS[step.dataset.decision] || [] });
    }
    const emText = s => {
      const actual = { roman: "All roman", italic: "Italic phrase", weight: `Lighter phrase, ${s.phrase}` }[s.emphasis];
      return s.emWant !== s.emphasis ? `${actual} (${s.F.noItalic})` : actual;
    };
    const specRows = s => {
      const h = s.head, B = BODYFAM[s.f.body], L = BODYFAM[s.f.sans];
      const ax = a => (a.length ? `, ${a.join(" ").replace(/"/g, "")}` : "");
      const headTxt = size => `${h.label} ${size} px, ${h.weight}, ${fmt(s.leading)}, ${fmt(s.tracking)}%${ax(h.axes)}`;
      const ln = { balance: "Balanced", authored: "Authored breaks", natural: "Natural wrap" }[s.lines];
      return {
        face: ["Face", `${h.label}${ax(h.axes)}, self-hosted, OFL`, answered("pair")],
        title: ["Title", headTxt(s.title), faceChosen(s.f.face)],
        heading: ["Heading", headTxt(s.size), faceChosen(s.f.face)],
        treatment: ["Treatment", `${emText(s)}; ${ln}, ${s.measure} px`, answered("emphasis") && answered("lines")],
        sans: ["Sans", L.name, answered("sans")],
        body: ["Body", `${B.name} ${s.body.size} px, ${s.body.weight}, ${fmt(s.body.leading)}, ${fmt(s.body.tracking)}%${ax(bodyAxes(s))}`, answered("bodyface") && answered("body")],
        labels: ["Labels", `${L.name} ${s.label.size} px, ${s.label.weight}`, answered("body")],
      };
    };

    // Fit: line count of the heading (unscaled offsetHeight, so the preview scale never skews it) and any overflow.
    const measure = slide => {
      const h = slide.querySelector(".ts-title, .ts-head");
      if (!h) return null;
      const lines = Math.max(1, Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight)));
      const bottom = Math.max(...[...slide.children].map(c => c.offsetTop + c.offsetHeight));
      const over = bottom > 720 - 56 + 1 || h.scrollWidth > h.clientWidth + 1;
      return { lines, over, text: `${lines} ${lines === 1 ? "line" : "lines"}${over ? ", overflows the slide" : ""}` };
    };
    const paintSlide = (slide, note, role, s) => {
      const html = slideHtml(role, s);
      if (slide.dataset.html !== html) { slide.innerHTML = html; slide.dataset.html = html; }
      slide.dataset.role = role;
      slide.classList.toggle("is-dark", view.ground === "dark");
      for (const [k, v] of Object.entries(vars(s))) slide.style.setProperty(k, v);
      const need = needs(s), ok = ready(need);
      const failed = need.filter(id => status[id].state === "failed"), waiting = need.filter(id => status[id].state === "loading");
      slide.hidden = !ok; note.hidden = ok;
      note.textContent = failed.length ? `${names(failed)} did not load. No fallback is shown.` : `Loading ${names(waiting)}`;
      note.classList.toggle("is-error", !!failed.length);
      return { ok, need };
    };

    const render = () => {
      placeBar();
      const s = spec(), cur = current();
      faceStage.classList.toggle("is-grid", view.all);
      quad.hidden = !view.all;
      for (const st of stages) {
        const grid = st === faceStage && view.all;
        const slide = st.querySelector(":scope > .ts-slide"), note = st.querySelector(":scope > .ts-stage-note");
        if (grid) { slide.hidden = true; note.hidden = true; continue; }
        paintSlide(slide, note, roleOf(st), s);
      }
      if (view.all) {
        const role = roleOf(faceStage);
        for (const c of cells) {
          const cs = spec(c.fk), { ok } = paintSlide(c.slide, c.note, role, cs);
          const m = ok ? measure(c.slide) : null;
          c.cap.textContent = `${cs.head.label}${cs.head.axes.length ? ` ${cs.head.axes.join(" ").replace(/"/g, "")}` : ""}${m ? `, ${m.text}` : ""}`;
          c.cap.classList.toggle("is-over", !!m?.over);
          c.cap.classList.toggle("is-current", c.fk === s.f.face);
        }
      }
      // Preview bar reflects the current step.
      const step = cur && sec(cur), st = step?.querySelector(".ts-stage");
      const role = st ? roleOf(st) : null, grid = st === faceStage && view.all;
      roleSeg.btns.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === role)));
      groundSeg.btns.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === view.ground)));
      allSeg.box.hidden = cur !== "pair";
      allSeg.btns.forEach(b => b.setAttribute("aria-pressed", String((b.dataset.v === "all") === view.all)));
      fit.textContent = ""; fit.classList.remove("is-over"); loaded.textContent = ""; loaded.classList.remove("is-error");
      if (st && !grid) {
        const need = needs(s), m = ready(need) ? measure(st.querySelector(":scope > .ts-slide")) : null;
        if (m) { fit.textContent = m.text; fit.classList.toggle("is-over", m.over); }
        const failed = need.filter(id => status[id].state === "failed");
        loaded.textContent = failed.length ? `${names(failed)} failed` : ready(need) ? `${names(need)} loaded` : "Loading";
        loaded.classList.toggle("is-error", !!failed.length);
      }
      const notes = [];
      if ((cur === "emphasis" || cur === "heading") && s.emWant !== s.emphasis) notes.push(`${s.F.noItalic}, shown in roman`);
      warn.textContent = notes.join(". ");
      const rows = specRows(s);
      for (const { box, rows: want } of readouts) {
        box.replaceChildren(...want.flatMap(k => {
          const [label, v, chosen] = rows[k];
          return [el("dt", null, label), el("dd", chosen ? "is-chosen" : null, v)];
        }));
      }
    };

    let queued = false;
    const update = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sync(); render(); }); };
    document.addEventListener("jig:change", update);
    document.addEventListener("jig:step", update);
    document.addEventListener("jig:value", () => { if (!quiet) update(); });
    window.addEventListener("resize", update);

    // ---- Compare cards (props.js): one small specimen per value, never a fallback face.
    const cardStyle = (fam, size, weight, leading, tracking, axes) =>
      `font-family:"${fam}";font-size:${size}px;font-weight:${weight};line-height:${leading};letter-spacing:${tracking}em;font-variation-settings:${axes || "normal"}`;
    const notLoaded = ids => `<span class="ts-card is-missing">${names(ids)} not loaded</span>`;
    window.JigProps.compare.heading = v => {
      const s = spec(), h = headOf(s.f.face, v);
      if (!ready([h.file])) return notLoaded([h.file]);
      const st = size => cardStyle(h.family, size, h.weight, v["head-leading"], v["head-tracking"] / 100, h.axes.join(", "));
      return `<span class="ts-card"><span style="${st(v["title-size"] * 0.17)}">Think it through</span><span style="${st(v["head-size"] * 0.17)}">Hard decisions need thicker interfaces</span></span>`;
    };
    window.JigProps.compare.body = v => {
      const s = spec(), B = BODYFAM[s.f.body], L = BODYFAM[s.f.sans];
      if (!ready([B.file, L.file])) return notLoaded([B.file, L.file]);
      const b2 = { ...s.body, opsz: v["body-opsz"], rond: v["body-rond"], wdth: v["body-wdth"] };
      const b = cardStyle(FILES[B.file].family, v["body-size"] * 0.3, clamp(v["body-weight"], B.wght), v["body-leading"], v["body-tracking"] / 100, familyAxes(s.f.body, b2, b2.opsz).join(", "));
      const l = cardStyle(FILES[L.file].family, v["label-size"] * 0.3, v["label-weight"], 1.2, 0, familyAxes(s.f.sans, b2, null).join(", "));
      return `<span class="ts-card"><span style="${b}">Signals log · a bet a quarter · an artefact a quarter</span><span style="${l}">Q1 Signals log 4 a year</span></span>`;
    };

    // ---- export: the settings the chosen faces actually use, with their files and licences.
    document.addEventListener("jig:export", e => {
      const s = spec(), h = s.head, B = BODYFAM[s.f.body], L = BODYFAM[s.f.sans];
      const tag = ok => (ok ? "chosen" : "preview default, not chosen");
      const headTag = () => (faceChosen(s.f.face) ? "chosen" : answered("heading") ? `sizes chosen; ${s.F.name} weight and axes are a preview default, not chosen` : tag(false));
      const src = id => `assets/fonts/${FILES[id].file}`;
      const axesTxt = a => (a.length ? `, axes ${a.join(", ").replace(/"/g, "")}` : "");
      const headLine = size => `${h.label} ${size} px, weight ${h.weight}, line height ${s.leading}, tracking ${em(s.tracking)}em${axesTxt(h.axes)}`;
      const was = stored("pair").retired || null;
      const unused = FACE_ORDER.filter(k => k !== s.f.face).map(k => FACES[k].name).join(", ");
      e.detail.sections.push(
        "", "## Type spec",
        `- Heading face: ${h.label} (CSS family "${h.family}", ${src(h.file)}), OFL-1.1, self-hosted; ${s.F.range} [${tag(answered("pair"))}]`,
        `- Other heading faces compared, not selected: ${unused}`,
        `- Supporting sans: ${L.name} (${src(L.file)}), OFL-1.1 [${tag(answered("sans"))}]`,
        `- Body face: ${s.f.bodyInFace ? `heading face, ${B.name} (${src(B.file)})` : `sans, ${B.name}`} [${tag(answered("bodyface"))}]`,
        `- Title and section: ${headLine(s.title)} [${headTag()}]`,
        `- Heading: ${headLine(s.size)} [${headTag()}]`,
        `- Emphasis: ${{ roman: "all roman", italic: `true italic phrase (${src(s.F.italic || h.file)})`, weight: `lighter roman phrase, weight ${s.phrase}` }[s.emphasis]}${s.emWant !== s.emphasis ? ` (italic was chosen; ${s.F.noItalic}, so it renders roman)` : ""} [${tag(answered("emphasis"))}]`,
        `- Line breaks: ${{ balance: "balanced (text-wrap: balance)", authored: "authored breaks", natural: "natural wrap" }[s.lines]}, measure ${s.measure} px [${tag(answered("lines"))}]`,
        `- Body: ${B.name} ${s.body.size} px, weight ${s.body.weight}, line height ${s.body.leading}, tracking ${em(s.body.tracking)}em${axesTxt(bodyAxes(s))} [${tag(answered("body"))}]`,
        `- Diagram labels: ${L.name} ${s.label.size} px, weight ${s.label.weight}${axesTxt(labelAxes(s))}, automatic optical size [${tag(answered("body"))}]`,
        "- Rendering: font-synthesis: none (no fake bold or italic); no discretionary ligatures; sizes in unscaled 1280 × 720 px; all fonts self-hosted with checksums in assets/fonts/SHA256SUMS",
        ...(was && !answered("pair") ? [`- Earlier round: the saved heading face "${was}" was retired after feedback; the heading face is unanswered until picked again`] : []),
      );
    });

    update();
  };
  if (document.readyState === "complete") init(); else document.addEventListener("DOMContentLoaded", init);
})();
