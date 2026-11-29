'use strict';
// Nothing the launcher shows may reveal where things are on the user's disk (streamers, screenshots, bug reports).
const path = require('path');

// Replace any known folder, then anything that still looks like an absolute path.
function makeScrubber(knownPaths) {
  const norm = (p) => String(p || '').replace(/[\\/]+$/, '');
  const list = [...new Set((knownPaths || []).map(norm).filter(p => p.length > 3))].sort((a, b) => b.length - a.length);
  return function scrub(text) {
    let out = String(text == null ? '' : text);
    for (const p of list) {
      for (const variant of new Set([p, p.replace(/\\/g, '/'), p.replace(/\//g, '\\')])) {
        out = out.split(variant).join('<folder>');
        out = out.split(variant.toLowerCase()).join('<folder>');
      }
    }
    return out
      .replace(/[A-Za-z]:[\\/][^\s"'<>|]*/g, '<path>')
      .replace(/\\\\[^\s"'<>|]+/g, '<path>')
      .replace(/\/(?:Users|home|Volumes|mnt|media|opt|var|tmp)\/[^\s"'<>|]*/g, '<path>');
  };
}
module.exports = { makeScrubber };
