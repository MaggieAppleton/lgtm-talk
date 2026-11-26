// LGTM palette jig: small control kit for the custom variables. It reuses the shell's own classes (jig-range
// scrubbers, jig-prop rows, segmented buttons and swatches) so these controls match the shell's exactly.
// Every control is { el, sync }: panels are built once per structure and synced in place, so a drag is never
// interrupted by a re-render.
(() => {
  const Pal = (window.Pal = window.Pal || {});
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text) => { const b = h("button", cls, text); b.type = "button"; return b; };

  // Scrubber with label and editable exact value, as the shell draws a named range.
  const range = ({ label, unit = "", min, max, step = 1, get, set }) => {
    const row = h("div", "jig-range pal-range"), fill = h("span", "jig-range-fill"), lab = h("span", "jig-range-label", label);
    const r = h("input"); r.type = "range"; r.min = min; r.max = max; r.step = step; r.setAttribute("aria-label", label);
    const out = h("label", "jig-range-value"), num = h("input", "jig-range-number");
    num.type = "number"; num.min = min; num.max = max; num.step = step; num.setAttribute("aria-label", `${label} (${unit || "value"})`);
    out.append(num, h("span", null, unit));
    fill.setAttribute("aria-hidden", "true");
    row.append(fill, lab, r, out);
    const paint = (v) => { r.value = String(v); if (document.activeElement !== num) num.value = String(Number(r.value)); row.style.setProperty("--range-progress", (Number(r.value) - min) / (max - min) || 0); };
    r.addEventListener("input", () => { paint(r.value); set(Number(r.value)); });
    r.addEventListener("keydown", (e) => {
      if (!e.shiftKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault(); r.stepUp((["ArrowRight", "ArrowUp"].includes(e.key) ? 1 : -1) * 10); paint(r.value); set(Number(r.value));
    });
    num.addEventListener("change", () => {
      if (num.value.trim() === "" || !Number.isFinite(num.valueAsNumber)) return paint(get());
      const v = Math.min(max, Math.max(min, num.valueAsNumber)); paint(v); set(Number(r.value)); num.value = r.value;
    });
    return { el: row, sync: () => paint(get()) };
  };

  // Labelled row of segmented buttons (text) or swatches (colour chips, with the name in the label).
  const choice = ({ label, options, get, set, swatch = false }) => {
    const row = h("div", "jig-prop-row"), lab = h("span", "jig-prop-label", label), opts = h("div", "jig-prop-opts");
    row.setAttribute("role", "group"); row.setAttribute("aria-label", label);
    row.append(lab, opts);
    const bs = options.map((o) => {
      const b = btn(swatch ? "jig-prop-swatch" : "jig-prop-seg", swatch ? null : o.label);
      if (swatch) { b.title = o.label; b.setAttribute("aria-label", o.label); const c = h("span", "jig-prop-chip pal-chip"); c.style.background = o.css; if (o.auto) c.classList.add("is-auto"); b.append(c); }
      b.addEventListener("click", () => set(o.value));
      opts.append(b);
      return b;
    });
    return {
      el: row,
      sync: () => {
        const v = get();
        bs.forEach((b, i) => b.setAttribute("aria-pressed", String(options[i].value === v)));
        if (swatch) lab.textContent = `${label}: ${options.find((o) => o.value === v)?.label || ""}`;
      },
    };
  };

  // One palette colour: native picker, role and name, exact hex field, optional remove.
  const colour = ({ label, get, name, set, remove }) => {
    const row = h("div", "jig-prop-row pal-colour-row");
    const pick = h("input", "pal-colour-input"); pick.type = "color"; pick.setAttribute("aria-label", `${label} colour`);
    const lab = h("span", "jig-prop-label"), role = h("span", null, label), nm = h("span", "pal-colour-name");
    lab.append(role, " ", nm);
    const hex = h("input", "pal-hex-input"); hex.type = "text"; hex.spellcheck = false; hex.maxLength = 7; hex.setAttribute("aria-label", `${label} hex`);
    row.append(pick, lab, hex);
    pick.addEventListener("input", () => set(pick.value.toUpperCase()));
    const commit = () => {
      const v = Pal.colour.normHex(hex.value);
      hex.toggleAttribute("aria-invalid", !v);
      if (v) set(v); else hex.value = get();
    };
    hex.addEventListener("change", commit);
    hex.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } });
    if (remove) { const x = btn("jig-prop-ghost pal-remove", "Remove"); x.setAttribute("aria-label", `Remove ${label}`); x.addEventListener("click", remove); row.append(x); }
    return {
      el: row,
      sync: () => {
        const v = get();
        if (document.activeElement !== pick) pick.value = v.toLowerCase();
        if (document.activeElement !== hex) { hex.value = v; hex.removeAttribute("aria-invalid"); }
        nm.textContent = name();
      },
    };
  };

  const group = (title, kids, cls = "") => {
    const g = h("div", `jig-props-group ${cls}`.trim());
    if (title) g.append(h("p", "jig-prop-head", title));
    g.append(...kids.map((k) => k.el || k));
    return g;
  };
  const action = (text, onClick, { pressed, disabled } = {}) => {
    const b = btn("jig-prop-ghost pal-action", text);
    b.addEventListener("click", onClick);
    return { el: b, sync: () => { if (disabled) b.disabled = disabled(); if (pressed) b.setAttribute("aria-pressed", String(pressed())); } };
  };

  Pal.ui = { h, btn, range, choice, colour, group, action };
})();
