// Contextual comments persist through the existing local Agentation service.
(() => {
  function init() {
    const root = document.querySelector(".jig-stepper");
    if (!root) return;
    const endpoint = document.body.dataset.agentationEndpoint || "http://127.0.0.1:4747";
    const sessionKey = `jig:comments:${document.body.dataset.jig || document.title}`;
    const make = (tag, cls, text) => {
      const e = document.createElement(tag);
      e.className = cls || "";
      if (text) e.textContent = text;
      return e;
    };
    const icon =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-3 3V11.5A7.5 7.5 0 0 1 9.5 4h3a7.5 7.5 0 0 1 7.5 7.5Z"/></svg>';
    const tools = make("div", "jig-comment-tools"),
      toggle = make("button", "jig-comment-toggle");
    toggle.type = "button";
    toggle.innerHTML = icon;
    toggle.setAttribute("aria-label", "Comment on an element");
    toggle.setAttribute("aria-pressed", "false");
    toggle.title = "Comment on an element";
    const feedback = make("p", "jig-comment-feedback");
    feedback.setAttribute("role", "status");
    tools.append(toggle);
    root.prepend(tools);
    root.append(feedback);
    const reviewUrl = document.body.dataset.jigReviewUrl;
    if (globalThis.origin === "null" && reviewUrl) {
      const url = new URL(reviewUrl);
      if (["http:", "https:"].includes(url.protocol)) {
        toggle.setAttribute("aria-label", "Open live jig to comment");
        toggle.title = "Open live jig to comment";
        toggle.onclick = () => {
          const target = new URL(url.href);
          if (location.hash) target.hash = location.hash;
          window.open(target.href, "_blank", "noopener");
        };
        return;
      }
    }
    const outline = make("div", "jig-comment-outline");
    outline.hidden = true;
    document.body.append(outline);
    const dialog = make("div", "jig-comment-dialog");
    dialog.popover = "manual";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "false");
    dialog.setAttribute("aria-labelledby", "jig-comment-title");
    const title = make("h2", "", "Comment");
    title.id = "jig-comment-title";
    const targetLabel = make("p", "jig-comment-target"),
      form = make("form"),
      input = make("textarea");
    input.required = true;
    input.rows = 3;
    input.setAttribute("aria-label", "Comment");
    input.placeholder = "Your comment";
    const status = make("p", "jig-comment-status");
    status.setAttribute("role", "status");
    const actions = make("div", "jig-comment-actions"),
      del = make("button", "jig-btn jig-comment-delete", "Delete"),
      cancel = make("button", "jig-btn", "Cancel"),
      send = make("button", "jig-btn is-primary", "Send");
    del.type = cancel.type = "button";
    send.type = "submit";
    del.hidden = true;
    actions.append(del, cancel, send);
    form.append(input, status, actions);
    dialog.append(title, targetLabel, form);
    document.body.append(dialog);
    let selecting = false,
      target = null,
      payload = null,
      sessionId = null,
      pending = false,
      editingId = null,
      draftKey = null;
    const drafts = new Map();
    try {
      sessionId = localStorage.getItem(sessionKey);
    } catch {}
    const markers = window.JigCommentMarkers(root, { open: edit, icon });
    function mode(on) {
      selecting = on;
      toggle.setAttribute("aria-pressed", String(on));
      root.classList.toggle("is-commenting", on);
      outline.hidden = true;
      feedback.textContent = on ? "Select an element. Esc to cancel." : "";
    }
    toggle.onclick = () => {
      refresh().catch(() => {});
      mode(!selecting);
    };
    function selectorFor(e) {
      const parts = [];
      for (let n = e; n && n !== root; n = n.parentElement) {
        if (n.id) {
          parts.unshift(`#${CSS.escape(n.id)}`);
          break;
        }
        if (n.dataset.decision) {
          parts.unshift(`[data-decision="${CSS.escape(n.dataset.decision)}"]`);
          break;
        }
        const peers = [...(n.parentElement?.children || [])].filter((p) => p.tagName === n.tagName);
        parts.unshift(`${n.localName}:nth-of-type(${peers.indexOf(n) + 1})`);
      }
      return `.jig-stepper ${parts.join(" > ")}`;
    }
    function describe(e) {
      const b = e.getBoundingClientRect();
      return {
        element:
          e.getAttribute("aria-label") ||
          e.textContent.trim().replace(/\s+/g, " ").slice(0, 80) ||
          e.localName,
        elementPath: selectorFor(e),
        timestamp: Date.now(),
        x: ((b.left + b.width / 2) / innerWidth) * 100,
        y: b.top + scrollY,
        boundingBox: { x: b.left, y: b.top + scrollY, width: b.width, height: b.height },
        nearbyText: e.closest("[data-decision]")?.dataset.question || document.title,
        computedStyles: ["font-size", "color", "background-color", "padding", "gap"]
          .map((k) => `${k}: ${getComputedStyle(e).getPropertyValue(k)}`)
          .join("; "),
        url: location.href,
        intent: "change",
        severity: "suggestion",
      };
    }
    function show(e, c, keyboard = false) {
      target = e;
      payload = c ? { ...c } : describe(e);
      editingId = c?.id || null;
      draftKey = c?.id || payload.elementPath;
      const draft = drafts.get(draftKey);
      input.value = draft?.text ?? c?.comment ?? "";
      editingId = draft?.id || editingId;
      targetLabel.textContent = payload.element;
      title.textContent = editingId ? "Edit comment" : "Comment";
      send.textContent = editingId ? "Save" : "Send";
      del.hidden = !editingId;
      status.textContent = "";
      mode(false);
      markers.pause(true);
      dialog.dataset.keyboard = String(keyboard);
      dialog.showPopover();
      position();
      input.focus({ preventScroll: true });
    }
    function edit(c, e) {
      if (!pending) show(e, c);
    }
    root.addEventListener("pointermove", (e) => {
      if (!selecting || e.target.closest(".jig-comment-tools")) return;
      const b = e.target.getBoundingClientRect();
      Object.assign(outline.style, {
        left: `${b.left}px`,
        top: `${b.top}px`,
        width: `${b.width}px`,
        height: `${b.height}px`,
      });
      outline.hidden = false;
    });
    root.addEventListener("pointerleave", () => (outline.hidden = true));
    root.addEventListener(
      "click",
      (e) => {
        if (!selecting || e.target.closest(".jig-comment-tools")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        show(e.target.closest("svg")?.closest('button,a,[role="button"]') || e.target, null, e.detail === 0);
      },
      true,
    );
    function position() {
      if (!dialog.matches(":popover-open") || !target) return;
      const b = target.getBoundingClientRect(),
        box = dialog.getBoundingClientRect(),
        gap = 10,
        edge = 12;
      let left, top;
      if (b.right + gap + box.width <= innerWidth - edge) {
        left = b.right + gap;
        top = b.top;
      } else if (b.left - gap - box.width >= edge) {
        left = b.left - gap - box.width;
        top = b.top;
      } else {
        left = b.left;
        top = b.bottom + gap + box.height <= innerHeight - edge ? b.bottom + gap : b.top - gap - box.height;
      }
      dialog.style.left = `${Math.max(edge, Math.min(left, innerWidth - box.width - edge))}px`;
      dialog.style.top = `${Math.max(edge, Math.min(top, innerHeight - box.height - edge))}px`;
    }
    function close(returnFocus = true) {
      if (!dialog.matches(":popover-open")) return;
      drafts.set(draftKey, { text: input.value, id: editingId });
      dialog.hidePopover();
      markers.pause(false);
      if (returnFocus) {
        if (editingId) markers.focus(editingId);
        else toggle.focus({ preventScroll: true });
      }
    }
    cancel.onclick = () => close();
    dialog.addEventListener("pointerdown", () => (dialog.dataset.keyboard = "false"));
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "Tab") dialog.dataset.keyboard = "true";
    });
    document.addEventListener("pointerdown", (e) => {
      if (dialog.matches(":popover-open") && !dialog.contains(e.target)) close(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (dialog.matches(":popover-open")) {
        e.preventDefault();
        close();
      }
      if (selecting) {
        mode(false);
        toggle.focus();
      }
    });
    for (const event of ["jig:step", "jig:view"]) document.addEventListener(event, () => {
      mode(false);
      close(false);
    });
    addEventListener("resize", position);
    addEventListener("scroll", position, true);
    new ResizeObserver(position).observe(dialog);
    async function request(method, path, body) {
      const response = await fetch(`${endpoint}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        const error = new Error(`Annotation service returned ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return response.status === 204 ? null : response.json();
    }
    function busy(on) {
      pending = on;
      toggle.disabled = send.disabled = cancel.disabled = del.disabled = on;
    }
    async function ensureSession() {
      const session = await request("POST", "/sessions", {
        url: location.href,
        projectId: document.body.dataset.jig || document.title,
      });
      sessionId = session.id;
      try {
        localStorage.setItem(sessionKey, sessionId);
      } catch {}
    }
    async function refresh() {
      if (!sessionId || pending) return;
      try {
        const session = await request("GET", `/sessions/${encodeURIComponent(sessionId)}`);
        markers.set(session.annotations || []);
      } catch (e) {
        if (e.status === 404) {
          sessionId = null;
          try {
            localStorage.removeItem(sessionKey);
          } catch {}
        } else {
          toggle.title = "Saved comments could not be loaded. Click to retry.";
          throw e;
        }
      }
    }
    window.JigComments = {
      refresh,
      list: () => markers.entries(),
      get sessionId() {
        return sessionId;
      },
    };
    // Copy choices includes comments, so pasted feedback remains self-contained.
    document.addEventListener("jig:export", (e) => {
      const comments = markers.entries();
      if (comments.length)
        e.detail.sections.push(
          "",
          "## Comments",
          ...comments.map(
            (c) => `- ${c.element}: ${c.comment.replace(/\n/g, "\n  ")}\n  Target: ${c.elementPath}`,
          ),
        );
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (pending || !input.value.trim()) return;
      busy(true);
      status.textContent = "Sending…";
      try {
        if (!sessionId) await ensureSession();
        const body = { ...payload, comment: input.value.trim(), selectedText: window.Jig?.markdown?.() };
        let saved;
        if (editingId)
          saved = await request("PATCH", `/annotations/${encodeURIComponent(editingId)}`, {
            comment: body.comment,
            selectedText: body.selectedText,
            status: "pending",
          });
        else {
          try {
            saved = await request("POST", `/sessions/${encodeURIComponent(sessionId)}/annotations`, body);
          } catch (err) {
            if (err.status !== 404) throw err;
            await ensureSession();
            saved = await request("POST", `/sessions/${encodeURIComponent(sessionId)}/annotations`, body);
          }
        }
        editingId = saved.id;
        markers.upsert({ ...body, ...saved });
        send.textContent = "Save";
        del.hidden = false;
        await request("POST", `/sessions/${encodeURIComponent(sessionId)}/action`, {
          output: `${document.title}\n${payload.elementPath}\n${input.value.trim()}\n\n${window.Jig?.markdown?.() || ""}`,
        });
        drafts.delete(draftKey);
        dialog.hidePopover();
        markers.pause(false);
        feedback.textContent = "";
        markers.focus(editingId);
        document.dispatchEvent(
          new CustomEvent("jig:comment", { detail: { sessionId, annotationId: editingId } }),
        );
      } catch {
        status.textContent = editingId
          ? "Comment saved. Agent notification failed — retry Save."
          : "Couldn’t reach the annotation connection. Your comment is kept here; retry Send.";
      } finally {
        busy(false);
      }
    });
    del.addEventListener("click", async () => {
      if (pending || !editingId) return;
      busy(true);
      status.textContent = "Deleting…";
      try {
        await request("DELETE", `/annotations/${encodeURIComponent(editingId)}`);
        markers.remove(editingId);
        drafts.delete(draftKey);
        dialog.hidePopover();
        markers.pause(false);
        toggle.focus();
      } catch {
        status.textContent = "Couldn’t delete the comment. Please retry.";
      } finally {
        busy(false);
      }
    });
    refresh().catch(() => {});
    addEventListener("focus", () => refresh().catch(() => {}));
  }
  if (document.readyState === "complete") init();
  else document.addEventListener("DOMContentLoaded", init);
})();
