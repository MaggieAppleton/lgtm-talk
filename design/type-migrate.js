// Saved-state migrations for lgtm-typography-v1. Runs before the shell reads saved state, in order, once each.
// Round 2 (26 Nov 2026): Newsreader, Source Serif 4 and Literata were rejected. The whole round-one state is copied once
//   to jig:lgtm-typography-v1:@round1, and a saved "pair" with one of those keys becomes unanswered (kept as pair.retired).
// Round 3 (26 Nov 2026): Coconat, Melodrama and Bricolage were rejected as too decorative. The whole round-two state is
//   copied once to @round2, and a saved "pair" with one of those keys becomes unanswered, so the Allo default is only a
//   preview, never approval. Fraunces keeps its key and meaning. Sizes, leading, tracking, treatment, sans and body
//   values are untouched; obsolete face controls stay in saved values but nothing reads them.
(() => {
  const P = "jig:lgtm-typography-v1:";
  const ROUNDS = [
    { to: "2", archive: "@round1", retire: ["newsreader", "source", "literata"] },
    { to: "3", archive: "@round2", retire: ["coconat", "melodrama", "bricolage"] },
  ];
  const migrate = (get, set, keys) => {
    const start = Number(get(`${P}@round`) || "1");
    for (const r of ROUNDS) {
      if (start >= Number(r.to)) continue;
      const own = keys().filter(k => k.startsWith(P) && !k.startsWith(`${P}@`));
      // Archive only the state that round actually produced; a round-one visitor already has @round1.
      if (own.length && start === Number(r.to) - 1 && get(`${P}${r.archive}`) == null) {
        set(`${P}${r.archive}`, JSON.stringify({ copiedAt: new Date().toISOString(), state: Object.fromEntries(own.map(k => [k.slice(P.length), get(k)])) }));
      }
      let pair = null;
      try { pair = JSON.parse(get(`${P}pair`)); } catch {}
      const was = String(pair?.choice || "").split(" ")[0];
      if (pair && r.retire.includes(was)) set(`${P}pair`, JSON.stringify({ ...pair, choice: null, retired: pair.choice }));
      set(`${P}@round`, r.to);
    }
  };

  let stored = true;
  try {
    localStorage.setItem("jig:@probe", "1"); localStorage.removeItem("jig:@probe");
    migrate(k => localStorage.getItem(k), (k, v) => localStorage.setItem(k, v), () => Object.keys(localStorage));
  } catch { stored = false; }
  if (stored) return;

  // Storage blocked: the shell keeps state in the address fragment (#jig=…), base64url JSON of the same keys.
  try {
    const m = location.hash.match(/(?:^#|&)jig=([^&]+)/);
    if (!m) return;
    const memo = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
    migrate(k => memo[k] ?? null, (k, v) => { memo[k] = v; }, () => Object.keys(memo));
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(memo)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    history.replaceState(null, "", `${location.pathname}${location.search}#jig=${enc}`);
  } catch {}
})();
