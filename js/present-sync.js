// Keeps the audience window and the speaker view on the same slide and fragment.
// Every window that can be driven (the audience deck, the speaker's current preview) holds a link on one
// BroadcastChannel. A window posts its position when it moves; the others apply it. A newcomer says hello and
// adopts the position of whoever answers, so opening a second window never pulls the first one back.

export const CHANNEL = 'lgtm-present';

/** The part of Reveal's state that says where we are. */
export function positionOf(state) {
  return { h: state?.indexh ?? 0, v: state?.indexv ?? 0, f: Number.isFinite(state?.indexf) ? state.indexf : -1 };
}

export function samePosition(a, b) {
  return !!a && !!b && a.h === b.h && a.v === b.v && a.f === b.f;
}

/**
 * Back to the shape Reveal.setState() takes. indexf is always a number (-1 = no fragment shown): Reveal only resets
 * fragments when indexf is defined, so leaving it out keeps whatever a slide showed on an earlier visit and the
 * window lands a step or more away from the one it copies.
 */
export function stateOf(pos) {
  return { indexh: pos.h, indexv: pos.v, indexf: pos.f };
}

/** Put a preview deck one press ahead of pos (next fragment, else next slide). Returns where it landed. */
export function stepAhead(reveal, pos) {
  reveal.setState(stateOf(pos));
  reveal.next();
  return positionOf(reveal.getState());
}

/**
 * A sync link, independent of Reveal and of the transport so it can be tested.
 * post(message) sends to the other windows; read() gives this window's position; apply(position) moves it.
 * Call moved() whenever the deck reports a slide or fragment change, and receive(message) for each message.
 */
export function createLink({ post, read, apply, ended }) {
  // The last position this link sent or applied. A change event that only reports it is an echo of a remote
  // move and is not sent again; without this two quick key presses could bounce the other window back.
  let known = null;
  return {
    hello() { post({ type: 'hello' }); },
    /** The presenter left (Escape): every other window leaves too. */
    end() { post({ type: 'end' }); },
    moved() {
      const pos = read();
      if (samePosition(pos, known)) return false;
      known = pos;
      post({ type: 'position', position: pos });
      return true;
    },
    receive(msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'end') {
        ended?.();
      } else if (msg.type === 'hello') {
        known = read();
        post({ type: 'position', position: known });
      } else if (msg.type === 'position' && msg.position) {
        const pos = positionOf(stateOf(msg.position));
        known = pos;
        if (!samePosition(pos, read())) apply(pos);
      }
    },
  };
}

/** Wire a Reveal instance to the channel. Returns the link (or null where BroadcastChannel is missing). */
export function linkReveal(reveal, { channel = CHANNEL, onApply, onEnd } = {}) {
  if (typeof BroadcastChannel === 'undefined') return null;
  const bc = new BroadcastChannel(channel);
  const link = createLink({
    post: (m) => bc.postMessage(m),
    read: () => positionOf(reveal.getState()),
    apply: (pos) => { reveal.setState(stateOf(pos)); onApply?.(pos); },
    ended: () => onEnd?.(),
  });
  bc.onmessage = (e) => link.receive(e.data);
  for (const ev of ['slidechanged', 'fragmentshown', 'fragmenthidden']) reveal.on(ev, () => link.moved());
  link.hello();
  link.close = () => bc.close();
  return link;
}

/**
 * What Escape should do, one layer at a time: leave fullscreen, then close whatever Reveal has over the slide
 * (an overlay, the overview on O, the black pause screen on B, V or .), and only then leave the presentation.
 * Reveal's own Escape toggles the overview, which on the audience's black page reads as a blank screen.
 */
export function escapeStep(reveal, doc) {
  if (doc?.fullscreenElement) return 'fullscreen';
  if (reveal?.isOverlayOpen?.()) return 'overlay';
  if (reveal?.isOverview?.()) return 'overview';
  if (reveal?.isPaused?.()) return 'paused';
  return 'exit';
}

/** Carry out escapeStep(). exit() runs only when nothing else was open. Returns the step taken. */
export function handleEscape(reveal, doc, exit) {
  const step = escapeStep(reveal, doc);
  if (step === 'fullscreen') doc.exitFullscreen?.();
  else if (step === 'overlay') reveal.closeOverlay();
  else if (step === 'overview') reveal.toggleOverview(false);
  else if (step === 'paused') reveal.togglePause(false);
  else exit();
  return step;
}

/** Fragment steps on a slide: how many there are and which one is showing (0 = none yet). */
export function stepsOf(slide) {
  if (!slide) return { count: 0, at: 0 };
  const indices = new Set();
  let shown = -1;
  for (const el of slide.querySelectorAll('.fragment')) {
    const i = Number(el.getAttribute('data-fragment-index'));
    if (!Number.isFinite(i)) continue;
    indices.add(i);
    if (el.classList.contains('visible')) shown = Math.max(shown, i);
  }
  const sorted = [...indices].sort((a, b) => a - b);
  return { count: sorted.length, at: shown < 0 ? 0 : sorted.indexOf(shown) + 1 };
}

/** Elapsed time as m:ss, or h:mm:ss past an hour. */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
