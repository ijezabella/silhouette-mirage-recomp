'use strict';
// Memory-card slots, memory-card folder and BIOS folder, as the game's settings.toml describes them.
const fs = require('fs');
const path = require('path');
const cfg = require('../config-map');
const model = require('./model');
const memcard = require('./memcard');

// Paths in settings.toml are relative to the game folder (e.g. "saves/card1.mcd").
const fromConfigPath = (exe, p) => (path.isAbsolute(p) ? p : path.resolve(path.dirname(exe), p));
function toConfigPath(exe, p) {
  const rel = path.relative(path.dirname(exe), p);
  return (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) ? rel.split(path.sep).join('/') : p;
}

function memRoot(c, exe) {
  const m = cfg.memcard;
  const v = model.effective(c, m.dirSection, m.dirKey).value;
  return fromConfigPath(exe, typeof v === 'string' && v ? v : 'saves');
}

function memcardModel(c, exe) {
  const dir = memRoot(c, exe);
  const files = memcard.listCards(dir, cfg.memcard.extensions);
  const slots = cfg.memcard.slots.map((k, i) => {
    const pv = model.effective(c, k.section, k.pathKey).value;
    const ev = model.effective(c, k.section, k.enableKey).value;
    const assigned = typeof pv === 'string' ? pv : '';
    return { slot: i + 1, keyFound: pv !== undefined, assigned, enabled: ev !== false,
      info: assigned ? memcard.inspectCard(fromConfigPath(exe, assigned)) : null };
  });
  return { dir, files: files.map(f => memcard.inspectCard(f)), slots };
}

function biosFiles(exe) {
  if (!exe) return [];
  const dir = path.join(path.dirname(exe), cfg.bios.folder);
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && cfg.bios.extensions.includes(path.extname(e.name).toLowerCase()))
      .map(e => ({ name: e.name, path: toConfigPath(exe, path.join(dir, e.name)) }));
  } catch { return []; }
}

module.exports = { fromConfigPath, toConfigPath, memRoot, memcardModel, biosFiles };
