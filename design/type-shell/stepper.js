// Stepper jig shell: one decision per screen, Back/Next in the flow, an editable summary and Copy choices.
//
// Markup (see design-bench/templates/page.html):
//   <body data-jig="page-id"><main class="jig-stepper">
//     <section data-decision="id" data-question="Which neutral?" [data-default="a Warm"]>
//       <div class="jig-compare">                     side-by-side previews, each with its own pick control
//         <div data-option="a Warm"><div class="jig-label">Warm</div> …live preview… </div>
//       </div>
//       <div class="jig-options">                      or: inline selectors for one full-size stage
//         <span data-option="deal Deal">Deal</span> …
//       </div>
//       <div class="jig-stage">…one full-size preview…</div>
//       <input type="range" name="gap" data-label="Layer gap" data-unit="px" min="0" max="16" step="1" value="7">
//     </section>
//   </main></body>
// - Every [data-option] gets a native radio. Checking it is the choice; nothing is checked until the reviewer does.
//   data-default only says what a preview shows before a choice; it is never exported as approval.
// - A range with a name is wrapped in a labelled row with its value and unit. Its exact value is saved and exported.
//   Editing a range commits its exact value; untouched preview defaults remain unanswered.
// - data-decided (or a manifest `pick` in window.GRAMMAR) settles a question: it is skipped and listed as decided.
// - An outline sidebar lists every question (data-short-label, else data-question), the current one, answered ones
//   and a quiet count of those already decided (linking to the summary), so the reviewer can see what is coming. Opt out with main[data-outline="off"];
//   the overview hub (.review-hub) has its own sidebar and gets none.
// State: { choice, values, ... } in localStorage at jig:<body[data-jig]>:<id>; in the address fragment (#jig=…) when a
// sandboxed viewer blocks storage, so choices survive a reload there; in memory for the hub.
// Fires "jig:change" {id, choice}, "jig:value" {id, name, value} and "jig:step" {index, id}.
// window.Jig: pick(id), value(id, name), counts(), markdown(), go(index).
// Runs at DOMContentLoaded, after deferred page scripts.
(() => {
  const init = () => {
    const root = document.querySelector(".jig-stepper");
    if (!root) return;
    const page = document.body.dataset.jig || location.pathname;
    const key = id => `jig:${page}:${id}`;
    // Storage: localStorage when the page may use it. Sandboxed viewers (T3's file preview, inline renderers) block it,
    // so the state is mirrored into the address fragment (#jig=…), which survives a reload there. The overview hub
    // routes with the fragment, so it keeps blocked state in memory only.
    let canStore = true;
    try { localStorage.setItem("jig:@probe", "1"); localStorage.removeItem("jig:@probe"); } catch { canStore = false; }
    const useHash = !canStore && !root.classList.contains("review-hub");
    const memo = {};
    if (useHash) {
      try {
        const m = location.hash.match(/(?:^#|&)jig=([^&]+)/);
        if (m) Object.assign(memo, JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))))));
      } catch {}
    }
    const writeHash = () => {
      try {
        const enc = btoa(unescape(encodeURIComponent(JSON.stringify(memo)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        history.replaceState(null, "", `${location.pathname}${location.search}#jig=${enc}`);
      } catch {}
    };
    const getItem = k => (canStore ? localStorage.getItem(k) : memo[k] ?? null);
    const setItem = (k, v) => {
      if (canStore) { try { localStorage.setItem(k, v); return; } catch { canStore = false; } }
      memo[k] = v; if (useHash) writeHash();
    };
    let storageOk = canStore || useHash;
    const load = id => {
      try { return JSON.parse(getItem(key(id))) || {}; } catch { return {}; }
    };
    const save = (id, v) => { setItem(key(id), JSON.stringify(v)); };
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const slug = s => String(s).replace(/[^a-z0-9_-]+/gi, "-");

    // Manifest picks settle questions, as page.js does for the bench.
    const manifest = window.GRAMMAR?.pages?.find(p => p.key === page);
    for (const d of manifest?.decisions || []) {
      const g = root.querySelector(`[data-decision="${CSS.escape(d.id)}"]`);
      if (g && d.pick) g.dataset.decided = d.pick;
    }

    const all = [...root.querySelectorAll("[data-decision]")].filter(g => g.parentElement.closest("[data-decision]") === null);
    const steps = all.filter(g => !g.dataset.decided);
    const live = new Map();

    for (const g of all) {
      const id = g.dataset.decision, state = load(id);
      state.values = state.values && typeof state.values === "object" ? state.values : {};
      const info = { g, id, state, options: [], ranges: [] };
      live.set(id, info);
      if (g.dataset.decided) { g.hidden = true; g.inert = true; continue; }
      g.classList.add("jig-step");
      g.hidden = true; g.inert = true;
      g.setAttribute("aria-labelledby", `jq-${slug(id)}`);

      const q = el("h2", "jig-q", g.dataset.question || id);
      q.id = `jq-${slug(id)}`; q.tabIndex = -1;
      g.prepend(q);

      // Options: a radio per option, inside its label or as an inline selector.
      const opts = [...g.querySelectorAll("[data-option]")].filter(o => o.closest("[data-decision]") === g);
      const name = `jig-${slug(id)}`;
      for (const o of opts) {
        const value = o.dataset.option;
        const head = o.querySelector(":scope > .jig-label");
        const text = (head || o).textContent.trim() || value;
        const pick = el("label", "jig-pick");
        const input = el("input"); input.type = "radio"; input.name = name; input.value = value;
        input.checked = state.choice === value;
        pick.append(input, el("span", null, text));
        if (head) { head.replaceChildren(pick); o.classList.add("jig-card"); }
        else { o.replaceChildren(pick); o.classList.add("jig-inline"); }
        input.addEventListener("change", () => choose(info, value));
        info.options.push({ o, input, value, text });
      }

      // Ranges: label, native slider, exact value with unit.
      for (const r of [...g.querySelectorAll('input[type="range"][name]')].filter(r => r.closest("[data-decision]") === g)) {
        const n = r.name, unit = r.dataset.unit || "";
        r.defaultValue = r.value;
        if (Number.isFinite(state.values[n])) r.value = String(state.values[n]);
        const row = el("div", "jig-range");
        const lab = el("span", "jig-range-label", r.dataset.label || n);
        const out = el("label", "jig-range-value");
        const precise = el("input", "jig-range-number"); precise.type = "number";
        precise.min = r.min; precise.max = r.max; precise.step = r.step;
        precise.setAttribute("aria-label", `${r.dataset.label || n} (${unit || "value"})`);
        r.setAttribute("aria-label", r.dataset.label || n);
        out.append(precise, el("span", null, unit));
        const fill = el("span", "jig-range-fill"); fill.setAttribute("aria-hidden", "true");
        r.replaceWith(row);
        row.append(fill, lab, r, out);
        const paint = () => {
          precise.value = r.value;
          row.style.setProperty("--range-progress", (Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min)) || 0);
        };
        paint();
        r.addEventListener("input", () => {
          state.values[n] = Number(r.value); paint(); save(id, state);
          if (!opts.length) choose(info, "set");
          document.dispatchEvent(new CustomEvent("jig:value", { detail: { id, name: n, value: Number(r.value) } }));

          paintSummary();
        });
        precise.addEventListener("change", () => {
          if (precise.value.trim() === "" || !Number.isFinite(precise.valueAsNumber)) { paint(); return; }
          r.value = precise.value;
          r.dispatchEvent(new Event("input", { bubbles: true }));
        });
        r.addEventListener("keydown", e => {
          if (e.shiftKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault(); r.stepUp((["ArrowRight", "ArrowUp"].includes(e.key) ? 1 : -1) * 10);
            r.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
        info.ranges.push({ r, n, unit, out, paint });
      }

      // Saved choices survive edits: an option is matched by its key (first word) when its label has changed since the
      // choice was saved, and the stored value is updated. A removed option leaves the choice unanswered but keeps it
      // in storage, so restoring the option restores the choice.
      const keyOf = v => String(v || "").split(" ")[0];
      if (state.choice && state.choice !== "set" && !info.options.some(o => o.value === state.choice)) {
        const same = info.options.find(o => keyOf(o.value) === keyOf(state.choice));
        if (same) { state.choice = same.value; save(id, state); }
      }

      // Work area: the stage and its controls together. Wide screens put the controls in a column to the right of the
      // stage so the design and its controls are visible at once; narrow screens stack them in their authored order.
      const stage = g.querySelector(":scope > .jig-stage");
      const ctls = [...g.children].filter(c => c.matches(".jig-options, .jig-range, [data-props]"));
      if (stage && ctls.length) {
        const work = el("div", "jig-work"), box = el("div", "jig-controls");
        if (ctls[0].compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING) work.classList.add("controls-first");
        g.insertBefore(work, work.classList.contains("controls-first") ? ctls[0] : stage);
        box.append(...ctls);
        work.append(stage, box);
      }
      paintPicked(info);
    }

    function paintPicked(info) {
      info.g.dataset.choice = info.state.choice || "";
      for (const { o, input, value } of info.options) {
        input.checked = info.state.choice === value;
        o.classList.toggle("is-chosen", input.checked);
      }
    }
    function choose(info, value) {
      info.state.choice = value || null;
      // Exact values are recorded with the choice, even if the slider was never moved.
      for (const { r, n } of info.ranges) info.state.values[n] = Number(r.value);
      save(info.id, info.state); paintPicked(info); paintSummary(); paintOutline();
      document.dispatchEvent(new CustomEvent("jig:change", { detail: { id: info.id, choice: info.state.choice } }));
    }
    function setValue(info, n, v) {
      const rg = info.ranges.find(x => x.n === n); if (!rg) return;
      rg.r.value = String(v); rg.paint();
      info.state.values[n] = Number(rg.r.value); save(info.id, info.state);
      document.dispatchEvent(new CustomEvent("jig:value", { detail: { id: info.id, name: n, value: Number(rg.r.value) } }));
    }

    for (const g of steps) {
      const deps = (g.dataset.dependsOn || "").split(/\s+/).filter(Boolean);
      if (!deps.length) continue;
      const cue = el("p", "jig-dependencies"); cue.append("Linked to ");
      deps.forEach((id, i) => {
        const target = live.get(id); if (!target) return;
        if (i) cue.append(", ");
        if (!steps.includes(target.g)) { cue.append(`${target.g.dataset.shortLabel || id} (${target.g.dataset.decided})`); return; }
        const link = el("button", "jig-dependency", target.g.dataset.shortLabel || target.g.dataset.question || id);
        link.type = "button";
        link.addEventListener("click", () => go(steps.indexOf(target.g)));
        cue.append(link);
      });
      g.querySelector(".jig-q").after(cue);
    }

    // ---- summary ----
    const summary = el("section", "jig-step jig-summary");
    summary.hidden = true; summary.inert = true;
    summary.dataset.jigSummary = "";
    const sq = el("h2", "jig-q", "Your choices"); sq.id = "jq--summary"; sq.tabIndex = -1;
    summary.setAttribute("aria-labelledby", sq.id);
    const rows = el("div", "jig-rows");
    const actions = el("div", "jig-actions");
    const copy = el("button", "jig-btn is-primary", "Copy choices"); copy.type = "button";
    const status = el("p", "jig-status"); status.setAttribute("aria-live", "polite");
    actions.append(copy, status);
    const fallback = el("textarea", "jig-export"); fallback.readOnly = true; fallback.hidden = true;
    fallback.setAttribute("aria-label", "Choices as text");
    fallback.spellcheck = false;
    summary.append(sq, rows, actions, fallback);
    root.append(summary);

    const summaryRows = new Map();
    for (const info of all.map(g => live.get(g.dataset.decision))) {
      const row = el("div", "jig-row");
      const q = el("div", "jig-row-q", info.g.dataset.question || info.id);
      const ctl = el("div", "jig-row-ctl");
      row.append(q, ctl);
      if (info.g.dataset.decided) {
        ctl.append(el("span", "jig-row-decided", `Decided: ${info.g.dataset.decided}`));
      } else {
        let sel = null;
        if (info.options.length) {
          sel = el("select", "jig-select");
          sel.setAttribute("aria-label", info.g.dataset.question || info.id);
          sel.append(new Option("No choice", ""), ...info.options.map(o => new Option(o.text, o.value)));
          sel.addEventListener("change", () => choose(info, sel.value || null));
          ctl.append(sel);
        }
        const nums = info.ranges.map(rg => {
          const wrap = el("label", "jig-num");
          const n = el("input"); n.type = "number"; n.min = rg.r.min; n.max = rg.r.max; n.step = rg.r.step || "any";
          n.setAttribute("aria-label", `${rg.r.dataset.label || rg.n} (${rg.unit || "value"})`);
          n.addEventListener("change", () => {
            const v = Math.min(Number(rg.r.max), Math.max(Number(rg.r.min), Number(n.value)));
            if (!Number.isFinite(v)) return;
            setValue(info, rg.n, v);
            if (info.state.choice || !info.options.length) choose(info, info.state.choice || "set"); else paintSummary();
          });
          wrap.append(n, el("span", null, rg.unit));
          ctl.append(wrap);
          return { rg, n };
        });
        const edit = el("button", "jig-link", "Edit"); edit.type = "button";
        edit.setAttribute("aria-label", `Edit: ${info.g.dataset.question || info.id}`);
        edit.addEventListener("click", () => go(steps.indexOf(info.g)));
        row.append(edit);
        summaryRows.set(info.id, { sel, nums, row });
      }
      rows.append(row);
    }
    function paintSummary() {
      for (const [id, { sel, nums, row }] of summaryRows) {
        const info = live.get(id);
        if (sel) sel.value = info.state.choice || "";
        for (const { rg, n } of nums) if (document.activeElement !== n) n.value = rg.r.value;
        row.classList.toggle("is-open", !info.state.choice);
      }
      if (!fallback.hidden) fallback.value = markdown();
      if (!summary.hidden) prog.textContent = `${counts().total - counts().open} of ${counts().total} chosen`;
    }

    // ---- API ----
    const pick = id => {
      const info = live.get(id); if (!info) return undefined;
      if (info.g.dataset.decided) return info.g.dataset.decided;
      return info.state.choice ?? info.g.dataset.default;
    };
    const value = (id, n) => {
      const rg = live.get(id)?.ranges.find(x => x.n === n);
      return rg ? Number(rg.r.value) : undefined;
    };
    const counts = () => {
      const open = steps.map(g => live.get(g.dataset.decision));
      return { total: open.length, open: open.filter(i => !i.state.choice).length, revised: document.querySelectorAll("[data-revised]").length };
    };
    const markdown = () => {
      const lines = [`# ${document.title}`, "", ...all.map(g => {
      const info = live.get(g.dataset.decision), d = g.dataset.decided, c = info.state.choice;
      const label = info.options.find(o => o.value === c)?.text;
      const vals = info.ranges.map(({ r, n, unit }) => `${n} ${Number(r.value)}${unit ? ` ${unit}` : ""}`).join(", ");
      const answer = d ? `decided, ${d}` : !c ? "(no choice)" : c === "set" ? "set" : `${c}${label && !c.endsWith(label) ? ` (${label})` : ""}`;
      return `- ${info.id} — ${g.dataset.question || info.id}: ${answer}${vals ? `; ${vals}` : ""}${!c && !d && vals ? " (not approved)" : ""}`;
    })];
      const sections = [];
      document.dispatchEvent(new CustomEvent("jig:export", { detail: { sections } }));
      return [...lines, ...sections].join("\n");
    };

    // ---- outline: what is coming, beside the screens ----
    const outline = root.classList.contains("review-hub") || root.dataset.outline === "off" ? null : el("nav", "jig-outline");
    const outlineItems = [];
    if (outline) {
      outline.setAttribute("aria-label", "Questions");
      const list = el("ol", "jig-outline-list");
      const name = g => g.dataset.shortLabel || g.dataset.question || g.dataset.decision;
      steps.forEach((g, i) => {
        const li = el("li");
        const b = el("button", "jig-outline-item"); b.type = "button";
        b.append(el("span", "jig-outline-n", String(i + 1)), el("span", "jig-outline-text", name(g)));
        b.addEventListener("click", () => go(i));
        li.append(b); list.append(li); outlineItems.push({ b, g });
      });
      const rli = el("li");
      const rb = el("button", "jig-outline-item"); rb.type = "button";
      rb.append(el("span", "jig-outline-n", "✓"), el("span", "jig-outline-text", "Review and copy"));
      rb.addEventListener("click", () => go(steps.length));
      rli.append(rb); list.append(rli); outlineItems.push({ b: rb, g: null });
      outline.append(list);
      // Settled questions stay out of the way: one quiet link to the summary, which lists them with their values.
      const settled = all.filter(g => g.dataset.decided).length;
      if (settled) {
        const more = el("button", "jig-outline-more", `${settled} decided`); more.type = "button";
        more.addEventListener("click", () => go(steps.length));
        outline.append(more);
      }
      root.prepend(outline);
      root.classList.add("has-outline");
    }
    function paintOutline() {
      outlineItems.forEach(({ b, g }, k) => {
        const current = k === index;
        if (current) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        b.classList.toggle("is-answered", !!g && !!live.get(g.dataset.decision).state.choice);
      });
    }

    // ---- navigation ----
    const nav = el("nav", "jig-nav"); nav.dataset.jigStepperNav = "";
    nav.setAttribute("aria-label", "Decisions");
    const prog = el("p", "jig-progress"); prog.setAttribute("aria-live", "polite");
    const back = el("button", "jig-btn", "Back"); back.type = "button";
    const next = el("button", "jig-btn is-primary", "Next"); next.type = "button";
    const btns = el("div", "jig-nav-btns"); btns.append(back, next);
    nav.append(prog, btns);
    root.append(nav);
    const store = el("p", "jig-storage");
    store.hidden = true;
    summary.append(store);
    function paintStorage() {
      store.hidden = storageOk;
      store.textContent = "This viewer blocked saving, so choices last until the page closes. Copy them before leaving.";
    }

    const screens = [...steps, summary];
    let index = -1;
    function go(i, focus = true) {
      i = Math.max(0, Math.min(screens.length - 1, i | 0));
      const changed = i !== index;
      index = i;
      screens.forEach((s, k) => { s.hidden = k !== i; s.inert = k !== i; });
      const onSummary = screens[i] === summary;
      prog.textContent = onSummary ? `${counts().total - counts().open} of ${counts().total} chosen` : `${i + 1} / ${steps.length}`;
      back.disabled = i === 0;
      next.hidden = onSummary;
      next.textContent = i === steps.length - 1 ? "Review" : "Next";
      if (onSummary) paintSummary();
      paintOutline();
      setItem(key("@step"), onSummary ? "@summary" : screens[i].dataset.decision);
      paintStorage();
      if (changed) {
        document.dispatchEvent(new CustomEvent("jig:step", { detail: { index: i, id: onSummary ? null : screens[i].dataset.decision } }));
        if (focus) {
          screens[i].querySelector(".jig-q").focus({ preventScroll: true });
          const top = root.getBoundingClientRect().top;
          if (top < 0) root.scrollIntoView({ block: "start" });
        }
      }
    }
    back.addEventListener("click", () => go(index - 1));
    next.addEventListener("click", () => go(index + 1));

    copy.addEventListener("click", async () => {
      const text = markdown();
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {}
      if (ok) {
        fallback.hidden = true;
        status.textContent = "Copied";
      } else {
        fallback.hidden = false; fallback.value = text;
        fallback.rows = Math.min(12, text.split("\n").length + 1);
        status.textContent = "Clipboard blocked. Select the text below and copy it.";
        fallback.focus(); fallback.select();
      }
    });

    window.Jig = { pick, value, counts, markdown, go: i => go(i) };
    let start = 0;
    // The current screen is stored by decision id (older pages stored an index), so adding questions keeps your place.
    const saved = getItem(key("@step"));
    const at = saved === "@summary" ? steps.length : steps.findIndex(g => g.dataset.decision === saved);
    start = at >= 0 ? at : Number(saved) || 0;
    root.classList.add("is-ready");
    go(start, false);
  };
  if (document.readyState === "complete") init(); else document.addEventListener("DOMContentLoaded", init);
})();
