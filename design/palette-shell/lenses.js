// Lenses: overlays on the active stage that show how a design is built. Toggled from the top-right of the jig.
//   Spacing  padding of boxed elements and gaps between neighbouring elements, in px
//   Type     face, size/line height and weight of each run of text (only where it differs from its parent)
//   Colour   fill, outline, text and icon colours as swatches with hex values
// Load after stepper.js (and comments.js if present). Overlays are pointer-transparent and redraw when the stage
// changes, the step changes or the window resizes. The chosen lenses are remembered per jig where storage allows.
(() => {
  const LENSES = [
    { id: "spacing", label: "Spacing lens", icon: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5"/></svg>' },
    { id: "type", label: "Type lens", icon: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 13 5.5 3 9 13M3.3 9.5h4.4M11 8.5c.4-.6 1-.9 1.7-.9 1 0 1.8.7 1.8 1.7V13M14.5 10.6c-2.2 0-3.4.5-3.4 1.4 0 .6.5 1.1 1.3 1.1 1.2 0 2.1-.9 2.1-2.1"/></svg>' },
    { id: "colour", label: "Colour lens", icon: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 2a6 6 0 0 0 0 12Z" fill="currentColor" stroke="none"/></svg>' },
  ];
  const MAX = 400; // elements inspected per stage
  const px = (v) => Math.round(parseFloat(v) || 0);

  // Colour to hex through a canvas, so oklch(), color-mix() and named colours all resolve.
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const hex = (c) => {
    if (!ctx) return c;
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "#000"; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const h = "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
    return a < 255 ? `${h} ${Math.round((a / 255) * 100)}%` : h;
  };
  const clear = (c) => !c || c === "transparent" || /rgba?\([^)]*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);
  const family = (f) => f.split(",")[0].replace(/["']/g, "").trim().split(/\s+/).slice(0, 2).join(" ");
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  const init = () => {
    const root = document.querySelector(".jig-stepper");
    if (!root) return;
    const key = `jig:lenses:${document.body.dataset.jig || document.title}`;
    let on = new Set();
    try { on = new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch {}

    // Toolbar: beside the comment button when it exists, otherwise on its own in the same corner.
    const tools = document.createElement("div");
    tools.className = "jig-lens-tools";
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", "Lenses");
    const buttons = LENSES.map((l) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "jig-lens-toggle"; b.innerHTML = l.icon; b.title = l.label;
      b.setAttribute("aria-label", l.label);
      b.addEventListener("click", () => {
        on.has(l.id) ? on.delete(l.id) : on.add(l.id);
        try { localStorage.setItem(key, JSON.stringify([...on])); } catch {}
        paint();
      });
      tools.append(b);
      return [l.id, b];
    });
    root.prepend(tools);

    let layer = null, stage = null;
    // x is the left edge, or the right edge when end is set. swatch adds a colour chip. Placed before collision checks.
    const label = (text, x, y, kind, placed, { dir = "right", end = false, swatch = null, min = 2 } = {}) => {
      const t = document.createElement("span");
      t.className = `jig-lens-label is-${kind}`;
      t.textContent = text;
      if (swatch) { const sw = document.createElement("i"); sw.style.background = swatch; t.prepend(sw); }
      t.style.top = `${Math.round(y)}px`;
      layer.append(t);
      t.style.left = `${Math.round(end ? Math.max(min, x - t.offsetWidth) : x)}px`;
      // Slide past labels already placed (right, or down for corner stacks); drop it if it still collides.
      let r = t.getBoundingClientRect();
      for (let i = 0; i < 4; i++) {
        const hit = placed.find((p) => r.left < p.right && p.left < r.right && r.top < p.bottom && p.top < r.bottom);
        if (!hit) break;
        if (dir === "down") t.style.top = `${parseFloat(t.style.top) + (hit.bottom - r.top) + 2}px`;
        else t.style.left = `${parseFloat(t.style.left) + (hit.right - r.left) + 4}px`;
        r = t.getBoundingClientRect();
      }
      if (placed.some((p) => r.left < p.right && p.left < r.right && r.top < p.bottom && p.top < r.bottom)) { t.remove(); return; }
      placed.push(r);
      return t;
    };
    const band = (x, y, w, h, kind) => {
      if (w < 1 || h < 1) return;
      const b = document.createElement("span");
      b.className = `jig-lens-band is-${kind}`;
      Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      layer.append(b);
    };

    const paint = () => {
      buttons.forEach(([id, b]) => b.setAttribute("aria-pressed", String(on.has(id))));
      layer?.remove(); layer = null;
      stage = document.querySelector(".jig-step:not([hidden]) .jig-stage");
      if (!stage || !on.size) return;
      layer = document.createElement("div");
      layer.className = "jig-lens-layer";
      layer.setAttribute("aria-hidden", "true");
      stage.append(layer);
      const s = stage.getBoundingClientRect();
      const rel = (r) => ({ x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height, r: r.right - s.left, b: r.bottom - s.top });
      // Only what the reviewer can see: not transparent, and on top at its centre (cards stacked underneath are skipped).
      const seen = (e) => {
        for (let a = e; a && a !== stage; a = a.parentElement) if (parseFloat(getComputedStyle(a).opacity) < 0.05) return false;
        const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true; // off screen: cannot hit-test, keep it
        // Walk down the stack at that point: transparent overlays (stretched links) don't hide it; an opaque box does.
        for (const h of document.elementsFromPoint(x, y)) {
          if (h === e || e.contains(h)) return true;
          if (h.contains(e) || layer.contains(h)) continue;
          if (!clear(getComputedStyle(h).backgroundColor)) return false;
        }
        return true;
      };
      const els = [...stage.querySelectorAll("*")].filter((e) => !layer.contains(e) && e !== layer && !e.closest("svg > *")).slice(0, MAX).filter(seen);
      const placed = [];

      if (on.has("spacing")) {
        for (const e of els) {
          const cs = getComputedStyle(e);
          if (cs.display === "inline" || cs.display === "none" || cs.visibility === "hidden") continue;
          const r = rel(e.getBoundingClientRect());
          if (r.w < 4 || r.h < 4) continue;
          const boxed = !clear(cs.backgroundColor) || ["Top", "Right", "Bottom", "Left"].some((k) => px(cs[`border${k}Width`]) > 0);
          if (boxed) {
            const bt = px(cs.borderTopWidth), bl = px(cs.borderLeftWidth), br = px(cs.borderRightWidth), bb = px(cs.borderBottomWidth);
            const [pt, pr, pb, pl] = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px);
            band(r.x + bl, r.y + bt, r.w - bl - br, pt, "pad");
            band(r.x + bl, r.b - bb - pb, r.w - bl - br, pb, "pad");
            band(r.x + bl, r.y + bt + pt, pl, r.h - bt - bb - pt - pb, "pad");
            band(r.r - br - pr, r.y + bt + pt, pr, r.h - bt - bb - pt - pb, "pad");
            if (pt >= 8) label(String(pt), r.x + r.w / 2 - 8, r.y + bt + pt / 2 - 8, "pad", placed);
            if (pl >= 8) label(String(pl), r.x + bl + pl / 2 - 8, r.y + r.h / 2 - 8, "pad", placed);
          }
          // Gaps between neighbouring children laid out in flow.
          const kids = [...e.children].filter((k) => { const c = getComputedStyle(k); return c.display !== "none" && c.position !== "absolute" && c.position !== "fixed" && k.getBoundingClientRect().width > 0; });
          for (let i = 1; i < kids.length; i++) {
            const a = rel(kids[i - 1].getBoundingClientRect()), b = rel(kids[i].getBoundingClientRect());
            const vy = b.y - a.b, hx = b.x - a.r;
            if (vy >= 2 && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 0) {
              const x = Math.max(a.x, b.x), w = Math.min(a.r, b.r) - x;
              band(x, a.b, w, vy, "gap"); label(String(Math.round(vy)), x + w / 2 - 8, a.b + vy / 2 - 8, "gap", placed);
            } else if (hx >= 2 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 0) {
              const y = Math.max(a.y, b.y), h = Math.min(a.b, b.b) - y;
              band(a.r, y, hx, h, "gap"); if (hx >= 6) label(String(Math.round(hx)), a.r + hx / 2 - 8, y + h / 2 - 8, "gap", placed);
            }
          }
        }
      }

      if (on.has("type")) {
        for (const e of els) {
          if (!ownText(e) || e.closest("svg")) continue;
          const cs = getComputedStyle(e), ps = e.parentElement && getComputedStyle(e.parentElement);
          const sig = (c) => `${family(c.fontFamily)} ${px(c.fontSize)}/${px(c.lineHeight) || "normal"} ${c.fontWeight}${c.fontStyle === "italic" ? " italic" : ""}`;
          if (ps && cs.display === "inline" && ownText(e.parentElement) && sig(cs) === sig(ps)) continue;
          const r = rel(e.getClientRects()[0] || e.getBoundingClientRect());
          if (r.w < 2) continue;
          // Above the text when there is room; otherwise at the right end of its first line, so it never covers the line above.
          const prev = e.previousElementSibling?.getBoundingClientRect();
          const room = prev ? r.y - rel(prev).b : r.y - rel(e.parentElement.getBoundingClientRect()).y;
          const t = room >= 18 ? label(sig(cs), r.x, r.y - 18, "type", placed) : label(sig(cs), r.r, r.y + 2, "type", placed, { end: true, min: r.x });
          if (t) { const o = document.createElement("span"); o.className = "jig-lens-outline"; Object.assign(o.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); layer.prepend(o); }
        }
      }

      if (on.has("colour")) {
        // Each colour shows once per box (nearest ancestor with a fill or outline), not on every paragraph.
        const seen = new Set();
        const boxOf = (e) => { for (let a = e.parentElement; a && a !== stage; a = a.parentElement) { const c = getComputedStyle(a); if (!clear(c.backgroundColor) || px(c.borderTopWidth) > 0) return a; } return stage; };
        const ids = new Map(); const idOf = (el) => { if (!ids.has(el)) ids.set(el, ids.size); return ids.get(el); };
        for (const e of els) {
          const cs = getComputedStyle(e);
          if (cs.display === "none") continue;
          const r = rel(e.getBoundingClientRect());
          if (r.w < 4 || r.h < 4) continue;
          const parts = [];
          if (!clear(cs.backgroundColor)) parts.push(["fill", cs.backgroundColor]);
          if (px(cs.borderTopWidth) > 0 && !clear(cs.borderTopColor) && cs.borderTopStyle !== "none") parts.push(["line", cs.borderTopColor]);
          if (e instanceof SVGElement && e.tagName.toLowerCase() === "svg") {
            const shape = e.querySelector("path, circle, rect");
            const sc = shape && getComputedStyle(shape);
            if (sc && !clear(sc.fill) && sc.fill !== "none") parts.push(["icon", sc.fill.startsWith("url") ? cs.color : sc.fill]);
            else if (sc && !clear(sc.stroke) && sc.stroke !== "none") parts.push(["icon", sc.stroke]);
          }
          if (ownText(e) && !e.closest("svg")) {
            const ps = e.parentElement && getComputedStyle(e.parentElement);
            if (!ps || ps.color !== cs.color || !ownText(e.parentElement)) parts.push(["text", cs.color]);
          }
          let y = r.y + 2;
          for (const [k, c] of parts) {
            const id = `${k === "fill" || k === "line" ? idOf(e) : idOf(boxOf(e))} ${k} ${hex(c)}`;
            if (seen.has(id)) continue;
            seen.add(id);
            const t = label(`${k} ${hex(c)}`, r.r - 2, y, "colour", placed, { dir: "down", end: true, swatch: c });
            if (t) y = parseFloat(t.style.top) + t.offsetHeight + 2;
          }
        }
      }
    };

    // Redraw on anything that changes the stage.
    let queued = false;
    const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; paint(); }); };
    ["jig:change", "jig:value", "jig:step"].forEach((ev) => document.addEventListener(ev, later));
    window.addEventListener("resize", later);
    // Ignore the overlay's own changes (adding or filling the layer), or redrawing would trigger itself forever.
    const own = (m) => m.target.closest?.(".jig-lens-layer") || (m.type === "childList" && [...m.addedNodes, ...m.removedNodes].every((n) => n.classList?.contains("jig-lens-layer")));
    const watch = new MutationObserver((list) => { if (on.size && list.some((m) => !own(m))) later(); });
    document.querySelectorAll(".jig-stage").forEach((st) => watch.observe(st, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] }));
    document.fonts?.ready.then(later);
    paint();
  };
  // After stepper.js and comments.js have built the page.
  const start = () => requestAnimationFrame(init);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
