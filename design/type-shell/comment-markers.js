// Saved comment markers track actual target bounds without changing the target's markup.
window.JigCommentMarkers = (root, { open, icon }) => {
  const items = new Map(),
    pins = new Map();
  const layer = document.createElement("div");
  layer.className = "jig-comment-pins";
  document.body.append(layer);
  const peek = document.createElement("div");
  peek.className = "jig-comment-peek";
  peek.id = "jig-comment-peek";
  peek.popover = "manual";
  peek.setAttribute("role", "tooltip");
  document.body.append(peek);
  let hoverId = null,
    timer,
    frame,
    paused = false;
  const target = (c) => {
    try {
      return root.querySelector(c.elementPath.replace(/^\.jig-stepper\s*/, ""));
    } catch {
      return null;
    }
  };
  function hidePeek() {
    clearTimeout(timer);
    hoverId = null;
    if (peek.matches(":popover-open")) peek.hidePopover();
    for (const p of pins.values()) p.removeAttribute("aria-describedby");
  }
  function placePeek(button) {
    const b = button.getBoundingClientRect(),
      p = peek.getBoundingClientRect();
    peek.style.left = `${Math.max(12, Math.min(b.right - p.width, innerWidth - p.width - 12))}px`;
    peek.style.top = `${b.bottom + 8 + p.height <= innerHeight - 12 ? b.bottom + 8 : Math.max(12, b.top - p.height - 8)}px`;
  }
  function showPeek(id) {
    clearTimeout(timer);
    if (paused || !items.has(id) || pins.get(id)?.hidden) return;
    hoverId = id;
    peek.textContent = items.get(id).comment;
    peek.showPopover();
    const p = pins.get(id);
    p.setAttribute("aria-describedby", peek.id);
    placePeek(p);
  }
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(hidePeek, 120);
  };
  peek.addEventListener("pointerenter", () => clearTimeout(timer));
  peek.addEventListener("pointerleave", later);
  function position() {
    frame = null;
    const offsets = new Map();
    for (const [id, c] of items) {
      const pin = pins.get(id),
        e = target(c),
        b = e?.getBoundingClientRect();
      pin.hidden =
        !b ||
        !b.width ||
        !b.height ||
        !!e.closest("[hidden],[inert]") ||
        getComputedStyle(e).visibility === "hidden" ||
        b.bottom < 0 ||
        b.top > innerHeight;
      if (pin.hidden) {
        if (hoverId === id) hidePeek();
        continue;
      }
      const offset = offsets.get(c.elementPath) || 0;
      offsets.set(c.elementPath, offset + 26);
      let left = Math.max(4, Math.min(innerWidth - 28, b.right - 12 - offset)),
        top = Math.max(4, b.top - 12);
      const tool = root.querySelector(".jig-comment-toggle")?.getBoundingClientRect();
      if (tool && left < tool.right && left + 24 > tool.left && top < tool.bottom && top + 24 > tool.top)
        left = tool.left - 30 - offset;
      pin.style.left = `${left}px`;
      pin.style.top = `${top}px`;
    }
    if (hoverId && pins.get(hoverId) && !pins.get(hoverId).hidden) placePeek(pins.get(hoverId));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(position);
  }
  function upsert(c) {
    if (!c.id || !c.elementPath || !c.comment || c.status === "dismissed") return;
    items.set(c.id, c);
    let pin = pins.get(c.id);
    if (!pin) {
      pin = document.createElement("button");
      pin.type = "button";
      pin.hidden = true;
      pin.className = "jig-comment-pin";
      pin.dataset.commentId = c.id;
      pin.innerHTML = icon;
      pin.addEventListener("pointerenter", () => showPeek(c.id));
      pin.addEventListener("pointerleave", later);
      pin.addEventListener("focus", () => {
        if (pin.matches(":focus-visible")) showPeek(c.id);
      });
      pin.addEventListener("blur", hidePeek);
      pin.addEventListener("click", () => {
        hidePeek();
        const value = items.get(c.id),
          e = target(value);
        if (e) open(value, e);
      });
      pins.set(c.id, pin);
      layer.append(pin);
    }
    pin.setAttribute("aria-label", `Comment: ${c.comment.slice(0, 100)}`);
    schedule();
  }
  function remove(id) {
    items.delete(id);
    pins.get(id)?.remove();
    pins.delete(id);
    if (hoverId === id) hidePeek();
    schedule();
  }
  function set(values) {
    for (const id of [...items.keys()]) remove(id);
    for (const c of values) upsert(c);
  }
  for (const event of ["jig:step", "jig:view"]) document.addEventListener(event, () => {
    hidePeek();
    position();
  });
  addEventListener("resize", schedule);
  addEventListener("scroll", schedule, true);
  new MutationObserver(schedule).observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style", "hidden", "inert", "class"],
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hidePeek();
  });
  return {
    set,
    upsert,
    remove,
    entries: () => [...items.values()],
    pause: (value) => {
      paused = value;
      if (value) hidePeek();
    },
    focus: (id) => requestAnimationFrame(() => pins.get(id)?.focus({ preventScroll: true })),
  };
};
