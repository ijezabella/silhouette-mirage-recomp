'use strict';
// Minimal, format-preserving TOML/INI helpers for the PSXRecomp config files.
// Only the line that changes is touched; comments and unrelated keys survive.

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function fmtValue(value, raw) {
  if (raw) return String(value);
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  return JSON.stringify(String(value));
}

function parseScalar(v) {
  v = String(v).trim();
  try { return JSON.parse(v); } catch { /* fall through */ }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v.replace(/^['"]|['"]$/g, '');
}

// Strip a trailing "# comment" that is not inside quotes.
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && s[i - 1] !== '\\') q = null; }
    else if (c === '"' || c === "'") q = c;
    else if (c === '#') return s.slice(0, i).trim();
  }
  return s.trim();
}

function parseToml(text, opts = {}) {
  const out = {};
  let section = '';
  for (const line of String(text || '').split(/\r*\n/).map(l => l.replace(/\r+$/, ''))) {
    const h = /^\s*\[([^\[\]]+)\]\s*$/.exec(line);
    if (h) { section = h[1].trim(); out[section] ||= {}; continue; }
    if (/^\s*\[\[/.test(line)) { section = '\u0000array'; continue; }
    if (section === '\u0000array') continue;
    const m = /^\s*([A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    (out[section] ||= {})[m[1]] = parseScalar(opts.ini ? m[2].trim() : stripComment(m[2]));
  }
  return out;
}

function setTomlValue(text, section, key, value, opts = {}) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  // Some writers leave runs of \r\r\r at line ends (seen in a real input.ini); drop them and keep one consistent line ending.
  const lines = text ? String(text).split(/\r*\n/).map(l => l.replace(/\r+$/, '')) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const rendered = `${key} = ${fmtValue(value, opts.raw)}`;
  let start = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*\[([^\[\]]+)\]\s*$/.exec(lines[i]);
    if (m && m[1].trim() === section) { start = i; end = lines.length; }
    else if (m && start >= 0) { end = i; break; }
    else if (/^\s*\[\[/.test(lines[i]) && start >= 0) { end = i; break; }
  }
  if (start < 0) {
    if (lines.length && lines[lines.length - 1].trim()) lines.push('');
    lines.push(`[${section}]`, rendered);
  } else {
    const re = new RegExp(`^(\\s*)${escRe(key)}(\\s*=\\s*)`);
    let found = false;
    for (let i = start + 1; i < end; i++) {
      const m = re.exec(lines[i]);
      if (m) {
        // keep the original "key   = " spacing and any trailing comment
        const rest = lines[i].slice(m[0].length);
        const body = opts.ini ? rest.trim() : stripComment(rest);
        const tail = rest.slice(rest.indexOf(body) + body.length);
        lines[i] = `${m[1]}${key}${m[2]}${fmtValue(value, opts.raw)}${tail}`;
        found = true; break;
      }
    }
    if (!found) {
      let at = end;
      while (at > start + 1 && !lines[at - 1].trim()) at--; // keep spacing before next section
      lines.splice(at, 0, rendered);
    }
  }
  return lines.join(eol) + eol;
}

// Delete one key's line (used for "reset to default": a missing line keeps the game's built-in default).
function removeTomlKey(text, section, key) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = String(text || '').split(/\r*\n/).map(l => l.replace(/\r+$/, ''));
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const re = new RegExp(`^\\s*${escRe(key)}\\s*=`);
  let inSection = false, hit = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*\[([^\[\]]+)\]\s*$/.exec(lines[i]);
    if (m) { inSection = m[1].trim() === section; continue; }
    if (inSection && re.test(lines[i])) { hit = i; break; }
  }
  if (hit < 0) return text;
  lines.splice(hit, 1);
  return lines.join(eol) + eol;
}

function hasKey(text, section, key) {
  const t = parseToml(text);
  return !!(t[section] && Object.prototype.hasOwnProperty.call(t[section], key));
}

module.exports = { parseToml, setTomlValue, removeTomlKey, hasKey, parseScalar, stripComment, fmtValue };
