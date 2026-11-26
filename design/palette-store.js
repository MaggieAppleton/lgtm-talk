// LGTM palette jig: the variables behind each starting point (custom colours, grounds, grain, motif set, shape
// looks, placement, mark use), kept per starting-point key so switching presets never loses edits.
// localStorage when allowed; otherwise in the address fragment beside the shell's own #jig= state (re-appended
// after the shell rewrites the fragment), so edits survive a reload in sandboxed viewers too.
(() => {
  const Pal = (window.Pal = window.Pal || {});
  const KEY = "jig:lgtm-palettes-v1:@pal";
  let canStore = true;
  try { localStorage.setItem("jig:@pal-probe", "1"); localStorage.removeItem("jig:@pal-probe"); } catch { canStore = false; }
  const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))));

  // Read before the shell initialises: it rewrites the fragment on start.
  let st = {};
  try {
    if (canStore) st = JSON.parse(localStorage.getItem(KEY)) || {};
    else { const m = location.hash.match(/[#&]pal=([^&]+)/); if (m) st = dec(m[1]); }
  } catch { st = {}; }
  if (!st || typeof st !== "object") st = {};
  for (const k of ["colours", "grounds", "grain", "sets", "look", "place", "uses", "ui"]) if (!st[k] || typeof st[k] !== "object" || Array.isArray(st[k])) st[k] = {};
  // First round kept the previewed role under its own key.
  if (!st.ui.role) { try { st.ui.role = localStorage.getItem("lgtm-palettes-v1:role") || undefined; } catch {} }

  const writeHash = () => {
    try {
      const h = location.hash.replace(/&?pal=[^&]*/, "").replace(/^#$/, "");
      history.replaceState(null, "", `${location.pathname}${location.search}${h || "#"}&pal=${enc(st)}`);
    } catch {}
  };
  const save = () => {
    if (canStore) { try { localStorage.setItem(KEY, JSON.stringify(st)); return; } catch { canStore = false; } }
    writeHash();
  };
  if (!canStore) {
    const again = () => setTimeout(writeHash, 0);
    for (const ev of ["click", "input", "change", "keydown"]) document.addEventListener(ev, again, true);
    for (const ev of ["jig:change", "jig:value", "jig:step"]) document.addEventListener(ev, again);
  }

  const get = (path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), st);
  const set = (path, value) => {
    const ks = path.split("."), last = ks.pop();
    let o = st;
    for (const k of ks) o = o[k] && typeof o[k] === "object" ? o[k] : (o[k] = {});
    if (value === undefined) delete o[last]; else o[last] = value;
    save();
    document.dispatchEvent(new CustomEvent("pal:change", { detail: { path } }));
  };
  const edited = (path) => { const v = get(path); return v != null && (typeof v !== "object" || Array.isArray(v) || Object.keys(v).length > 0); };
  Pal.store = { get, set, clear: (path) => set(path, undefined), edited, flush: save, mode: () => (canStore ? "local" : "fragment") };
})();
