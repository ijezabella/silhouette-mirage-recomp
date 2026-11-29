'use strict';
const fs = require('fs');
const path = require('path');

const CARD_SIZE = 131072; // 128 KiB raw PS1 card

// Directory frames 1..15 live at 0x80 + 0x80*n; state byte 0x51 = first block of a save.
function inspectCard(file) {
  let st;
  try { st = fs.statSync(file); } catch { return { exists: false, file, name: path.basename(file || '') }; }
  const info = { exists: true, file, name: path.basename(file), size: st.size, modified: st.mtimeMs, format: 'unknown', blocksUsed: null, blocksTotal: 15 };
  if (st.size < 4) return info;
  try {
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(Math.min(st.size, CARD_SIZE));
    fs.readSync(fd, head, 0, head.length, 0); fs.closeSync(fd);
    const raw = head[0] === 0x4d && head[1] === 0x43; // "MC"
    if (st.size === CARD_SIZE && raw) {
      info.format = 'Raw 128 KB card';
      let used = 0;
      for (let n = 1; n <= 15; n++) {
        const state = head[n * 0x80];
        if (state === 0x51 || state === 0x52 || state === 0x53) used++;
      }
      info.blocksUsed = used;
    } else if (st.size === CARD_SIZE) info.format = '128 KB (unformatted or unrecognised header)';
    else if (st.size === CARD_SIZE + 0x40 || st.size === CARD_SIZE + 0x80) info.format = 'Card with emulator header';
    else info.format = `Unrecognised (${st.size} bytes)`;
  } catch { /* leave defaults */ }
  return info;
}

function listCards(dir, exts) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && exts.includes(path.extname(e.name).toLowerCase()))
      .map(e => path.join(dir, e.name)).sort();
  } catch { return []; }
}

// Copy a card into dir without ever overwriting: an existing file of the same name is backed up first.
function importCard(src, dir, targetName) {
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, targetName || path.basename(src));
  let backup = '';
  if (fs.existsSync(dest) && path.resolve(dest) !== path.resolve(src)) {
    backup = `${dest}.bak-${Date.now()}`;
    fs.copyFileSync(dest, backup);
  }
  if (path.resolve(dest) !== path.resolve(src)) fs.copyFileSync(src, dest);
  return { dest, backup };
}

module.exports = { inspectCard, listCards, importCard, CARD_SIZE };
