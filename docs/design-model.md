# Design Model: LGTM slide editor

## 0. Brief

One designer (fluent, daily, expert) shaping a 44-slide Reveal keynote. Sovereign posture on a laptop, for hours at a time; presented from the same machine. Local trusted server.

Purposes:
1. See the whole talk's sequence at once and change its order.
2. Shape one slide's words, visuals and notes, and see the result as the audience will.
3. Present the saved deck, with notes.
4. Never lose an edit.

## 1. Concepts

| Concept | Purpose | State | Actions | Operational principle | Lifetime |
|---|---|---|---|---|---|
| **Deck** | Hold the talk's slides in order | title, slides[], revision | rename; system: save, conflict | Edit anything and saving starts within a second | permanent |
| **Slide** | Carry one idea to the audience | id, layout (kind), title, subtitle, body, notes, placeholder, media, custom HTML, background | select, open up close, move, add, duplicate, delete, edit fields, drop media | Select a slide and every field is in the inspector; open it and type on the slide itself | permanent |
| **Layout** | Decide how a slide's parts are arranged | title · divider · text · visual · demo | choose | Pick Visual and media fills the space under the title | with slide |
| **Placeholder** | Mark a hole where a visual will go | description | describe, replace with media | Dashed frame says "not yet made"; dropping an image fills it | until media arrives |
| **Media** | Show a real image or video | src, type | upload, drop, paste, link, remove | Drop a file on a slide and it appears in place | with slide |
| **Notes** | Tell the speaker what to say | text | edit; shown in speaker view (S) or the notes panel | Write notes beside the slide; press S while presenting | with slide |
| **Presentation** | Show the saved deck full screen | current slide | present from here, next/previous, notes, back to editor | Press P and the selected slide is on screen with everything saved | session |

Divider numbers: a divider's subtitle is its kicker. Migrated dividers store their section number there; with no subtitle the divider shows its position among dividers.

## 2. Object–action matrix

| Object \ Action | Select | Open up close | Move | Add | Duplicate | Delete | Edit | Undo |
|---|---|---|---|---|---|---|---|---|
| Slide | click, arrows | double-click, Enter | drag, ⌥+arrows | N, New slide | ⌘D | ⌫ | inspector, inline | ⌘Z |
| Field | — | — | — | inspector | — | clear the field | inspector, inline | ⌘Z / native in text |
| Media | — | — | — | upload, drop, paste, URL | — | Remove | Replace | ⌘Z |
| Deck | — | — | — | — | — | — | title (nothing selected) | ⌘Z |

Intentional gaps: no multi-select (one-slide edits and reorders are the common case); no slide-level copy/paste between decks.

Attribute ranking (slide): glanceable = rendered slide, position, title label; on-demand = all fields in the inspector; rare = custom HTML (collapsed disclosure).

Populations: slides now 44, year 1 ≤ 80, all visible at once; one deck.

## 3. Spatial model

| Surface | Tier | Attachment | Origin | Persistence | Narrow screen |
|---|---|---|---|---|---|
| Canvas plane | 0 | the world | — | permanent | same |
| Slide cards | 2 | rest on plane, lift when dragged | in place | permanent | same |
| Top bar | 1 docked | peer, pushes | top edge | session | same, status remains visible |
| Inspector | 1 docked | peer, pushes canvas | right edge | session | sheet from bottom edge, only with a selection |
| Zoom cluster | 1 floating | over canvas corner | bottom-left | session | same |
| Recovery banner | 6 | over canvas | top edge | until answered | same |
| Toast (undo) | 6 | over canvas | bottom edge | seconds | same |
| Tooltips | 7 | tethered | trigger | hover/focus | none (touch) |
| Presentation | separate window | — | Present button | task | Reveal handles it |

```
  tooltip          ▔▔                         (7)
  toast/banner        ▔▔▔▔▔                   (6)
  dragged slide     ▔▔▔▔▔                     (2, lifted, bigger shadow)
  slides        ▔▔▔ ▔▔▔ ▔▔▔ ▔▔▔               (2, at rest, hairline + faint shadow)
  bar / inspector ▕▔▔▔▔▏        ▕▔▔▔▔▏         (1, docked)
  canvas      ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁   (0, warm neutral)
```

"Up close" is not a new surface: the camera flies to the slide (expand in place) and its neighbours recede to 30%.

## 4. Behaviour

| Element | Rest | Hover/focus | Press | Drag | Expanded | Exit |
|---|---|---|---|---|---|---|
| Slide card | hairline, faint shadow, label above | darker hairline, label ink | selects (blue ring) | lifts 3.5%, tilts, follows pointer 1:1; others glide aside; a blue slot shows the landing spot; edges auto-pan; Esc cancels | camera flies to it; text editable | glides into its slot |
| Inline field (up close) | as rendered | faint blue ring | caret | — | blue ring while typing | Enter/Esc commits |
| Canvas | warm plane | space → grab cursor | drag pans | — | — | — |
| Wheel | — | — | — | pans; ⌘/Ctrl or pinch zooms at the pointer | — | — |
| Buttons | quiet | fill | scale .97 | — | — | — |

Motion: entrances and layout use `cubic-bezier(.16,1,.3,1)` (≈420 ms reflow, 280–520 ms camera, distance-scaled); exits use ease-in. Wheel, pan and drag are immediate. Reduced motion: camera jumps, no lift or tilt; fades only.

Keyboard: arrows select (left/right move between slides up close); ⌥+arrows move a slide (up/down by a row); Enter opens up close, then edits; Esc steps back; N new; ⌘D duplicate; ⌫ delete (Undo in toast); ⌘Z / ⇧⌘Z; ⇧1 fit, ⇧2 zoom to selection; +/− zoom; ⌘0 100%; P or ⌘Enter present; ⌘S save now.

## 5. Surface

Primary action: **Present** (teal), top right. Slide colours follow the palette roles in `docs/palette.md`; editor chrome keeps its own.

Encoding map:

| Variable | Meaning |
|---|---|
| Blue accent | selection, keyboard focus, drop target |
| Teal | the one primary action |
| Dashed frame (inside slides) | placeholder, not yet made |
| Shadow | above the plane; bigger = lifted |
| Red text | not saved / conflict |
| Weight 600 | the thing you're on (deck name, slide position) |

Chrome type is Inter 13px only; weight and colour distinguish. Slide type is untouched (`talk.css`).

Justification ledger (abridged): slide label = readable identity when slides are too small to read; save status = trust that nothing is lost; zoom cluster = return path after zooming and per-row control; drop slot = where a dragged slide will land; toast = the only undo affordance for a destructive key.

## 6. Save model

Every change: undo snapshot (typing in one field coalesces for 1.2 s) → tab-owned localStorage copy → debounced PUT (700 ms). One PUT at a time; edits made during a save trigger another. Network errors retry with backoff; 409 shows *Keep mine* / *Load disk version* / *Export*. Presenting flushes all saves first. On load, an unsaved local copy that differs from disk offers *Restore* / *Export* / *Discard*.

## 7. Files

`js/slides.js` shared renderer + sandboxed custom visuals · `css/slides.css` shared slide additions (body, media, custom HTML, background contrast) · `js/store.js` state/history/saving · `js/canvas.js` plane, camera, drag, up close · `js/inspector.js` · `js/editor.js` shell, shortcuts · `js/present.js` + `present.html` · `css/editor.css`.

## 8. Open questions

- Should divider numbers always be computed (drop the stored kicker)?
The generated `index.html` uses matching static markup and `css/slides.css`; custom HTML in every view uses an isolated sandboxed frame. Scripts cannot execute inside it. HTML takes precedence over the media slot.
