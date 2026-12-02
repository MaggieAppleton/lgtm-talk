// A small, lossless HTML tokenizer and tree for authored slide scenes. serializeHtml(parseHtml(s)) === s for any
// string: every token keeps its raw text, stray closing tags stay as text and unclosed elements close with ''.
// It is not a browser parser (no implied end tags); tree.js only uses it on scenes that pass isInlineScene().
// Mirrored exactly by tree.py (parse_html, serialize_html, parse_attrs, decode_entities); tests compare them.

export const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

const COMMENT = /<!--[\s\S]*?-->/y;
const CLOSE = /<\/([A-Za-z][A-Za-z0-9-]*)\s*>/y;
const OPEN = /<([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/y;
const ATTR = /\s+([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function matchAt(re, s, i) {
  re.lastIndex = i;
  return re.exec(s);
}

/** Tokens in order: { t: 'text' | 'comment' | 'open' | 'close', raw, name?, attrs?, self? }. */
export function tokenize(html) {
  const s = String(html);
  const out = [];
  let i = 0;
  let text = '';
  const flush = () => { if (text) { out.push({ t: 'text', raw: text }); text = ''; } };
  while (i < s.length) {
    if (s[i] === '<') {
      let m = matchAt(COMMENT, s, i);
      if (m) { flush(); out.push({ t: 'comment', raw: m[0] }); i += m[0].length; continue; }
      m = matchAt(CLOSE, s, i);
      if (m) { flush(); out.push({ t: 'close', raw: m[0], name: m[1].toLowerCase() }); i += m[0].length; continue; }
      m = matchAt(OPEN, s, i);
      if (m) {
        flush();
        out.push({ t: 'open', raw: m[0], name: m[1].toLowerCase(), attrs: m[2] || '', self: m[3] === '/' });
        i += m[0].length;
        continue;
      }
    }
    const next = s.indexOf('<', i + 1);
    const end = next < 0 ? s.length : next;
    text += s.slice(i, end);
    i = end;
  }
  flush();
  return out;
}

/**
 * A tree of { text } | { comment } | { name, open, attrs, close, children } nodes. A closing tag closes the nearest
 * open element of the same name (any between close with ''); one with no open match stays as text.
 */
export function parseHtml(html) {
  const root = { name: '#root', open: '', attrs: '', close: '', children: [] };
  const stack = [root];
  for (const tok of tokenize(html)) {
    const top = stack[stack.length - 1];
    if (tok.t === 'text') top.children.push({ text: tok.raw });
    else if (tok.t === 'comment') top.children.push({ comment: tok.raw });
    else if (tok.t === 'open') {
      const el = { name: tok.name, open: tok.raw, attrs: tok.attrs, close: '', children: [] };
      top.children.push(el);
      if (!tok.self && !VOID_TAGS.has(tok.name)) stack.push(el);
    } else {
      let k = stack.length - 1;
      while (k > 0 && stack[k].name !== tok.name) k--;
      if (k > 0) {
        stack[k].close = tok.raw;
        stack.length = k;
      } else top.children.push({ text: tok.raw });
    }
  }
  return root;
}

export function serializeHtml(node) {
  if (Array.isArray(node)) return node.map(serializeHtml).join('');
  if (node.text !== undefined) return node.text;
  if (node.comment !== undefined) return node.comment;
  return node.open + node.children.map(serializeHtml).join('') + node.close;
}

/** The attributes of an opening tag, in order: [[lowercased name, raw value or null]]. */
export function parseAttrs(raw) {
  const out = [];
  for (const m of String(raw || '').matchAll(ATTR)) out.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? null]);
  return out;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// Only the entities authored scenes use; anything else stays as written, in both languages.
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/g, (m, ref) => {
    if (ref[0] !== '#') return NAMED[ref];
    const code = ref[1] === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : m;
  });
}

export function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

export const isWhitespace = (s) => /^[ \t\n\r\f]*$/.test(s);
