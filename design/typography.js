// LGTM typography jig: specimen slides, font loading, family-aware controls and the exported type spec.
// Runs after the shared shell (type-shell/stepper.js, props.js) has built the steps.
(() => {
  const V = "1126b";
  const BASE = "../assets/fonts/";

  // Axes and weights read from each file's fvar table (Allo from its official README); see assets/fonts/manifest.json.
  const FONTS = {
    newsreader: { name: "Newsreader", dir: "newsreader", roman: "Newsreader-VF.ttf", italic: "Newsreader-Italic-VF.ttf", wght: [200, 800], opsz: [6, 72] },
    fraunces: { name: "Fraunces", dir: "fraunces", roman: "Fraunces-VF.ttf", italic: "Fraunces-Italic-VF.ttf", wght: [100, 900], opsz: [9, 144], soft: true },
    sourceserif: { name: "Source Serif 4", dir: "source-serif-4", roman: "SourceSerif4-VF.ttf", italic: "SourceSerif4-Italic-VF.ttf", wght: [200, 900], opsz: [8, 60] },
    literata: { name: "Literata", dir: "literata", roman: "Literata-VF.ttf", italic: "Literata-Italic-VF.ttf", wght: [200, 900], opsz: [7, 72] },
    allo: { name: "Allo", dir: "allo", roman: "AlloVariable.woff2", wght: [100, 900], opsz: [9, 32], rond: [0, 100] },
    manrope: { name: "Manrope", dir: "manrope", roman: "Manrope-VF.ttf", wght: [200, 800] },
    sourcesans: { name: "Source Sans 3", dir: "source-sans-3", roman: "SourceSans3-VF.ttf", wght: [200, 900] },
    instrument: { name: "Instrument Sans", dir: "instrument-sans", roman: "InstrumentSans-VF.ttf", wght: [400, 700], wdth: [75, 100] },
  };
  const SERIFS = ["newsreader", "fraunces", "sourceserif", "literata"];

  // Research starting values (research/type-options.json), in unscaled 1280 × 720 px. Tracking is % of the em.
  const PAIRS = {
    newsreader: { serif: "newsreader", sans: "allo", head: { "title-size": 112, "head-size": 88, "head-weight": 650, "head-leading": 1.04, "head-tracking": -2.5, "head-opsz": 60 } },
    fraunces: { serif: "fraunces", sans: "manrope", head: { "title-size": 112, "head-size": 88, "head-weight": 700, "head-leading": 1.02, "head-tracking": -2.5, "head-opsz": 72, "head-soft": 30, "head-wonk": 0 } },
    source: { serif: "sourceserif", sans: "sourcesans", head: { "title-size": 112, "head-size": 88, "head-weight": 700, "head-leading": 1.04, "head-tracking": -2, "head-opsz": 48 } },
    literata: { serif: "literata", sans: "instrument", head: { "title-size": 108, "head-size": 84, "head-weight": 700, "head-leading": 1.04, "head-tracking": -2.5, "head-opsz": 48 } },
  };
  const BODY = {
    allo: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0, "body-opsz": 24, "body-rond": 30 },
    manrope: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0 },
    sourcesans: { "body-size": 38, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0 },
    instrument: { "body-size": 36, "body-weight": 450, "body-leading": 1.3, "body-tracking": 0, "body-wdth": 100 },
    serif: { "body-size": 36, "body-weight": 400, "body-leading": 1.32, "body-tracking": 0, "body-opsz": 24 },
  };
  const LABELS = { "label-size": 30, "label-weight": 550 };

  // Specimen words. Authored breaks use "|"; em is the short phrase that takes emphasis.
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
    const answered = id => !!sec(id).dataset.choice;
    const key = id => String(Jig.pick(id) || "").split(" ")[0];
    const fmt = n => String(Math.round(n * 1000) / 1000).replace("-", "−");
    const em = pct => Math.round(pct * 10) / 1000; // tracking % of the em, to em
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    // ---- fonts: real files only. Slides stay hidden until every face has loaded; a failure is shown, never a fallback.
    let ready = false;
    const failed = [];
    const loads = [];
    for (const [k, f] of Object.entries(FONTS)) {
      const files = [["normal", f.roman]];
      if (f.italic && SERIFS.includes(k)) files.push(["italic", f.italic]);
      for (const [style, file] of files) {
        const path = `assets/fonts/${f.dir}/${file}`;
        let face;
        try {
          face = new FontFace(f.name, `url("${BASE}${f.dir}/${file}?v=${V}")`, { style, weight: `${f.wght[0]} ${f.wght[1]}`, display: "block" });
          document.fonts.add(face);
        } catch (err) { failed.push({ k, style, path, msg: err.message }); continue; }
        loads.push(face.load().catch(err => failed.push({ k, style, path, msg: err?.message || "did not load" })));
      }
    }
    const root = document.querySelector(".jig-stepper");
    const alert = el("div", "ts-alert"); alert.setAttribute("role", "alert"); alert.hidden = true;
    root.querySelector("[data-decision]").before(alert);
    Promise.all(loads).then(() => document.fonts.ready).then(() => {
      ready = true;
      if (failed.length) {
        alert.hidden = false;
        alert.replaceChildren(
          el("p", "ts-alert-title", `${failed.length === 1 ? "A font" : `${failed.length} fonts`} did not load, so slides using ${failed.length === 1 ? "it" : "them"} are hidden.`),
          ...failed.map(x => el("p", null, `${FONTS[x.k].name} ${x.style === "italic" ? "italic" : "roman"}: ${x.path} (${x.msg})`)),
          el("p", null, "Check those files exist in assets/fonts and match SHA256SUMS, then reload."),
        );
        const again = el("button", "jig-btn", "Reload"); again.type = "button"; again.onclick = () => location.reload();
        alert.append(again);
      }
      update();
    });
    const missing = names => failed.filter(x => names.some(([k, style]) => x.k === k && (!style || x.style === style)));

    // ---- current faces and values
    const faces = () => {
      const pair = PAIRS[key("pair")] || PAIRS.newsreader;
      const sans = FONTS[key("sans")] && !SERIFS.includes(key("sans")) ? key("sans") : pair.sans;
      const bodySerif = key("bodyface") === "serif";
      return { pairKey: PAIRS[key("pair")] ? key("pair") : "newsreader", pair, serif: pair.serif, sans, bodySerif, body: bodySerif ? pair.serif : sans };
    };
    const headDefaults = f => ({ ...{ "head-soft": 30, "head-wonk": 0 }, ...f.pair.head });
    const bodyDefaults = f => ({ ...BODY[f.bodySerif ? "serif" : f.sans], ...LABELS });
    const spec = () => {
      const f = faces();
      return {
        f,
        title: val("heading", "title-size"),
        head: { size: val("heading", "head-size"), weight: val("heading", "head-weight"), leading: val("heading", "head-leading"), tracking: val("heading", "head-tracking"), opsz: val("heading", "head-opsz"), soft: val("heading", "head-soft"), wonk: val("heading", "head-wonk") },
        emphasis: key("emphasis") || "roman", phrase: val("emphasis", "phrase-weight"),
        lines: key("lines") || "balance", measure: val("lines", "measure"),
        body: { size: val("body", "body-size"), weight: val("body", "body-weight"), leading: val("body", "body-leading"), tracking: val("body", "body-tracking"), opsz: val("body", "body-opsz"), rond: val("body", "body-rond"), wdth: val("body", "body-wdth") },
        label: { size: val("body", "label-size"), weight: val("body", "label-weight") },
      };
    };
    const headAxes = s => [`"opsz" ${s.head.opsz}`, ...(s.f.serif === "fraunces" ? [`"SOFT" ${s.head.soft}`, `"WONK" ${s.head.wonk}`] : [])];
    const familyAxes = (k, s, opsz) => {
      const F = FONTS[k], a = [];
      if (F.opsz && opsz != null) a.push(`"opsz" ${opsz}`);
      if (F.rond) a.push(`"ROND" ${s.body.rond}`);
      if (F.wdth) a.push(`"wdth" ${s.body.wdth}`);
      return a;
    };
    const bodyAxes = s => familyAxes(s.f.body, s, s.body.opsz);
    const labelAxes = s => familyAxes(s.f.sans, s, null); // labels use automatic optical sizing
    const family = k => `"${FONTS[k].name}"`;

    // ---- controls that depend on the chosen families
    const repaint = r => {
      const row = r.closest(".jig-range"), num = row?.querySelector(".jig-range-number");
      if (num) { num.min = r.min; num.max = r.max; num.value = r.value; }
      row?.style.setProperty("--range-progress", (Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min)) || 0);
    };
    const bound = (id, n, lo, hi, show = true) => {
      const r = range(id, n);
      if (r.min !== String(lo)) r.min = lo;
      if (r.max !== String(hi)) r.max = hi;
      repaint(r);
      const line = r.closest(".jig-prop-line") || r.closest(".jig-range");
      line.hidden = !show;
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
    const preset = (id, name, vals) => {
      const b = sec(id).querySelector(`[data-ts-preset="${name}"]`);
      if (b) b.dataset.preset = Object.entries(vals).map(([n, v]) => `${n} ${v}`).join(", ");
    };
    const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

    const sync = () => {
      const f = faces(), S = FONTS[f.serif], B = FONTS[f.body], L = FONTS[f.sans];
      sec("sans").dataset.default = `${f.pair.sans} ${FONTS[f.pair.sans].name}`;
      bound("heading", "head-weight", ...S.wght);
      bound("heading", "head-opsz", ...S.opsz);
      group("heading", "Fraunces axes").hidden = f.serif !== "fraunces";
      bound("emphasis", "phrase-weight", ...S.wght);
      range("emphasis", "phrase-weight").closest(".jig-range").hidden = key("emphasis") !== "weight";
      bound("body", "body-weight", ...B.wght);
      bound("body", "body-opsz", ...(B.opsz || [6, 72]), !!B.opsz);
      bound("body", "body-rond", 0, 100, !!B.rond);
      bound("body", "body-wdth", 75, 100, !!B.wdth);
      group("body", "Body axes").hidden = !(B.opsz || B.rond || B.wdth);
      bound("body", "label-weight", ...L.wght);

      const head = headDefaults(f), body = bodyDefaults(f);
      if (f.serif !== "fraunces") { delete head["head-soft"]; delete head["head-wonk"]; }
      preset("heading", "research", head);
      preset("heading", "bolder", { ...head, "head-weight": clamp(head["head-weight"] + 100, S.wght) });
      preset("heading", "lighter", { ...head, "head-weight": clamp(head["head-weight"] - 150, S.wght), "head-tracking": head["head-tracking"] + 0.5 });
      const bodyKeep = Object.fromEntries(Object.entries(body).filter(([n]) => !/rond|wdth|opsz/.test(n) || range("body", n).closest(".jig-prop-line")?.hidden === false));
      preset("body", "research", bodyKeep);
      preset("body", "larger", { ...bodyKeep, "body-size": body["body-size"] + 4, "label-size": body["label-size"] + 2 });

      // Unanswered steps show the research values for the current families; an edit makes them the reviewer's own.
      const moved = [];
      if (!answered("heading") && follow("heading", head)) moved.push("heading");
      if (!answered("body") && follow("body", body)) moved.push("body");
      quiet = true;
      for (const id of ["heading", "body"]) document.dispatchEvent(new CustomEvent("jig:value", { detail: { id, name: null } }));
      quiet = false;
      return moved;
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
      "--ts-serif": family(s.f.serif),
      "--ts-body-font": family(s.f.body),
      "--ts-sans": family(s.f.sans),
      "--ts-title-size": `${s.title}px`,
      "--ts-head-size": `${s.head.size}px`,
      "--ts-head-weight": s.head.weight,
      "--ts-head-leading": s.head.leading,
      "--ts-head-tracking": `${em(s.head.tracking)}em`,
      "--ts-head-axes": headAxes(s).join(", "),
      "--ts-phrase-weight": s.phrase,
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

    // View-only preview state: which specimen each step shows, and the ground. Never part of the choices.
    const viewKey = "jig:lgtm-typography-v1:@view";
    let view = { ground: "light", roles: {} };
    try { view = { ...view, ...JSON.parse(localStorage.getItem(viewKey) || "{}") }; } catch {}
    const saveView = () => { try { localStorage.setItem(viewKey, JSON.stringify(view)); } catch {} };
    const stages = [...document.querySelectorAll(".ts-stage")];
    const roleOf = st => view.roles[st.closest("[data-decision]").dataset.decision] || st.dataset.role;

    for (const st of stages) {
      const slide = el("div", "ts-slide"); slide.setAttribute("aria-label", "Specimen slide, 1280 by 720");
      const note = el("div", "ts-stage-note", "Loading fonts");
      st.append(slide, note);
      new ResizeObserver(() => { slide.style.transform = `scale(${st.clientWidth / 1280})`; }).observe(st);
    }

    // The preview bar: specimen tabs and ground, moved into whichever step is showing.
    const bar = el("div", "ts-viewbar");
    const roleSeg = el("div", "ts-seg"); roleSeg.setAttribute("role", "group"); roleSeg.setAttribute("aria-label", "Specimen");
    const roleBtns = ROLES.map(([id, label]) => {
      const b = el("button", "jig-prop-seg", label); b.type = "button"; b.dataset.role = id;
      b.onclick = () => { view.roles[current()] = id; saveView(); update(); };
      roleSeg.append(b); return b;
    });
    const fit = el("span", "ts-fit"); fit.setAttribute("aria-live", "polite");
    const groundSeg = el("div", "ts-seg"); groundSeg.setAttribute("role", "group"); groundSeg.setAttribute("aria-label", "Ground");
    const groundBtns = [["light", "Light"], ["dark", "Dark"]].map(([id, label]) => {
      const b = el("button", "jig-prop-seg", label); b.type = "button"; b.dataset.ground = id;
      b.onclick = () => { view.ground = id; saveView(); update(); };
      groundSeg.append(b); return b;
    });
    bar.append(roleSeg, fit, groundSeg);
    const current = () => document.querySelector(".jig-step:not([hidden])")?.dataset.decision || null;
    const placeBar = () => {
      const step = document.querySelector(".jig-step:not([hidden])");
      const stage = step?.querySelector(".ts-stage");
      if (stage && stage.previousElementSibling !== bar) stage.before(bar);
    };

    // Current setting, beside the controls of every step. Grey = a preview default, not yet chosen.
    const readouts = [];
    for (const st of stages) {
      const ctl = st.closest("[data-decision]").querySelector(".jig-controls");
      if (!ctl) continue;
      const wrap = el("div", "ts-spec"), box = el("dl");
      wrap.append(el("p", null, "Current setting. Grey values are previews, not choices."), box);
      ctl.append(wrap); readouts.push(box);
    }
    const specRows = s => {
      const S = FONTS[s.f.serif].name, B = FONTS[s.f.body].name, L = FONTS[s.f.sans].name;
      const headTxt = (size) => `${S} ${size} px, ${s.head.weight}, ${fmt(s.head.leading)}, ${fmt(s.head.tracking)}%, ${headAxes(s).join(" ").replace(/"/g, "")}`;
      const emTxt = { roman: "All roman", italic: "Italic phrase", weight: `Lighter phrase, ${s.phrase}` }[s.emphasis];
      const ln = { balance: "Balanced", authored: "Authored breaks", natural: "Natural wrap" }[s.lines];
      return [
        ["Pair", `${S} + ${L}`, answered("pair") && answered("sans")],
        ["Title", headTxt(s.title), answered("heading")],
        ["Heading", headTxt(s.head.size), answered("heading")],
        ["Treatment", `${emTxt}; ${ln}, ${s.measure} px`, answered("emphasis") && answered("lines")],
        ["Body", `${B} ${s.body.size} px, ${s.body.weight}, ${fmt(s.body.leading)}, ${fmt(s.body.tracking)}%${bodyAxes(s).length ? `, ${bodyAxes(s).join(" ").replace(/"/g, "")}` : ""}`, answered("bodyface") && answered("body")],
        ["Labels", `${L} ${s.label.size} px, ${s.label.weight}`, answered("body")],
      ];
    };

    const render = () => {
      placeBar();
      const s = spec(), cssVars = vars(s), cur = current();
      const lost = missing([[s.f.serif, "normal"], [s.f.serif, "italic"], [s.f.body, "normal"], [s.f.sans, "normal"]]);
      for (const st of stages) {
        const slide = st.querySelector(".ts-slide"), note = st.querySelector(".ts-stage-note");
        const role = roleOf(st);
        const html = slideHtml(role, s);
        if (slide.dataset.html !== html) { slide.innerHTML = html; slide.dataset.html = html; }
        slide.dataset.role = role;
        slide.classList.toggle("is-dark", view.ground === "dark");
        for (const [k, v] of Object.entries(cssVars)) slide.style.setProperty(k, v);
        const ok = ready && !lost.length;
        slide.hidden = !ok;
        note.hidden = ok;
        note.textContent = !ready ? "Loading fonts" : `${[...new Set(lost.map(x => FONTS[x.k].name))].join(", ")} did not load. No fallback is shown.`;
        note.classList.toggle("is-error", ready && !!lost.length);
      }
      // Preview bar reflects the current step.
      const step = cur && sec(cur);
      const st = step?.querySelector(".ts-stage");
      const role = st ? roleOf(st) : null;
      roleBtns.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.role === role)));
      groundBtns.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.ground === view.ground)));
      // Fit: line count of the heading and whether anything leaves the slide.
      fit.textContent = ""; fit.classList.remove("is-over");
      if (st && ready && !st.querySelector(".ts-slide").hidden) {
        const slide = st.querySelector(".ts-slide"), h = slide.querySelector(".ts-title, .ts-head");
        if (h) {
          const cs = getComputedStyle(h);
          // Measure in slide coordinates: ResizeObserver applies the preview
          // scale later in the frame, so viewport rectangles can be stale here.
          const lines = Math.max(1, Math.round(h.offsetHeight / parseFloat(cs.lineHeight)));
          const bottom = Math.max(...[...slide.children].map(c => c.offsetTop + c.offsetHeight));
          const over = bottom > 720 - 56 + 1 || h.scrollWidth > h.clientWidth + 1;
          fit.textContent = `${lines} ${lines === 1 ? "line" : "lines"}${over ? ", overflows the slide" : ""}`;
          fit.classList.toggle("is-over", over);
        }
      }
      const rows = specRows(s);
      for (const box of readouts) {
        box.replaceChildren(...rows.flatMap(([k, v, chosen]) => {
          const dt = el("dt", null, k), dd = el("dd", chosen ? "is-chosen" : null, v);
          return [dt, dd];
        }));
      }
    };

    let queued = false;
    const update = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sync(); render(); }); };
    document.addEventListener("jig:change", update);
    document.addEventListener("jig:step", update);
    document.addEventListener("jig:value", () => { if (!quiet) update(); });
    window.addEventListener("resize", update);

    // ---- Compare cards (props.js): one small specimen per value.
    const cardStyle = (fam, size, weight, leading, tracking, axes) =>
      `font-family:${fam};font-size:${size}px;font-weight:${weight};line-height:${leading};letter-spacing:${tracking}em;font-variation-settings:${axes || "normal"}`;
    window.JigProps.compare.heading = v => {
      const s = spec(), axes = [`"opsz" ${v["head-opsz"]}`, ...(s.f.serif === "fraunces" ? [`"SOFT" ${v["head-soft"]}`, `"WONK" ${v["head-wonk"]}`] : [])].join(", ");
      const st = (size) => cardStyle(family(s.f.serif), size, v["head-weight"], v["head-leading"], v["head-tracking"] / 100, axes);
      return `<span class="ts-card"><span style="${st(v["title-size"] * 0.17)}">Think it through</span><span style="${st(v["head-size"] * 0.17)}">Hard decisions need thicker interfaces</span></span>`;
    };
    window.JigProps.compare.body = v => {
      const s = spec();
      const sv = { ...s, body: { ...s.body, opsz: v["body-opsz"], rond: v["body-rond"], wdth: v["body-wdth"] } };
      const b = cardStyle(family(s.f.body), v["body-size"] * 0.3, v["body-weight"], v["body-leading"], v["body-tracking"] / 100, bodyAxes(sv).join(", "));
      const l = cardStyle(family(s.f.sans), v["label-size"] * 0.3, v["label-weight"], 1.2, 0, labelAxes(sv).join(", "));
      return `<span class="ts-card"><span style="${b}">Signals log · a bet a quarter · an artefact a quarter</span><span style="${l}">Q1 Signals log 4 a year</span></span>`;
    };

    // ---- export: the whole type spec, with files, and which parts were actually chosen.
    document.addEventListener("jig:export", e => {
      const s = spec(), F = k => FONTS[k];
      const file = (k, style = "roman") => `assets/fonts/${F(k).dir}/${F(k)[style]}`;
      const tag = ok => (ok ? "chosen" : "preview default, not chosen");
      const axesTxt = a => (a.length ? `, axes ${a.join(", ").replace(/"/g, "")}` : "");
      const head = size => `${F(s.f.serif).name} ${size} px, weight ${s.head.weight}, line height ${s.head.leading}, tracking ${em(s.head.tracking)}em${axesTxt(headAxes(s))}`;
      e.detail.sections.push(
        "", "## Type spec",
        `- Serif: ${F(s.f.serif).name} (${file(s.f.serif)}; italic ${file(s.f.serif, "italic")}), OFL-1.1 [${tag(answered("pair"))}]`,
        `- Sans: ${F(s.f.sans).name} (${file(s.f.sans)}), OFL-1.1 [${tag(answered("sans"))}]`,
        `- Body face: ${s.f.bodySerif ? "serif" : "sans"}, ${F(s.f.body).name} [${tag(answered("bodyface"))}]`,
        `- Title and section: ${head(s.title)} [${tag(answered("heading"))}]`,
        `- Heading: ${head(s.head.size)} [${tag(answered("heading"))}]`,
        `- Emphasis: ${{ roman: "all roman", italic: `true italic phrase (${file(s.f.serif, "italic")})`, weight: `lighter roman phrase, weight ${s.phrase}` }[s.emphasis]} [${tag(answered("emphasis"))}]`,
        `- Line breaks: ${{ balance: "balanced (text-wrap: balance)", authored: "authored breaks", natural: "natural wrap" }[s.lines]}, measure ${s.measure} px [${tag(answered("lines"))}]`,
        `- Body: ${F(s.f.body).name} ${s.body.size} px, weight ${s.body.weight}, line height ${s.body.leading}, tracking ${em(s.body.tracking)}em${axesTxt(bodyAxes(s))} [${tag(answered("body"))}]`,
        `- Diagram labels: ${F(s.f.sans).name} ${s.label.size} px, weight ${s.label.weight}${axesTxt(labelAxes(s))}, automatic optical size [${tag(answered("body"))}]`,
        "- Rendering: font-synthesis: none; sizes in unscaled 1280 × 720 px; fonts self-hosted, checksums in assets/fonts/SHA256SUMS",
      );
    });

    update();
  };
  if (document.readyState === "complete") init(); else document.addEventListener("DOMContentLoaded", init);
})();
