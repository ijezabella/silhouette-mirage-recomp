'use strict';
// Builds what the interface is allowed to see. It must contain NO folder, drive or user names:
// anything that needs a file is identified by an opaque id or a bare file name instead.
const path = require('path');
const crypto = require('crypto');

const idOf = (p) => crypto.createHash('sha1').update(String(p)).digest('hex').slice(0, 12);

const publicSaves = (list) => (list || []).map(s => ({ id: idOf(s.path), name: s.name, modified: s.modified, size: s.size }));

function publicMemcard(m) {
  const card = (i) => (i ? { exists: i.exists, name: i.name, size: i.size, modified: i.modified, format: i.format, blocksUsed: i.blocksUsed, blocksTotal: i.blocksTotal } : null);
  return {
    files: (m.files || []).map(f => ({ name: f.name })),
    slots: (m.slots || []).map(s => ({ slot: s.slot, keyFound: s.keyFound, enabled: s.enabled, hasCard: !!s.assigned, info: card(s.info) }))
  };
}

function publicConfig(p, scrub) {
  const compat = p.compat || { level: 'error', messages: [] };
  return {
    platform: p.platform, hasExe: !!p.exe, detected: p.detected,
    compat: { level: compat.level, messages: compat.messages.map(scrub), info: { serial: (compat.info || {}).serial || '', buildVersion: (compat.info || {}).buildVersion || '' } },
    controls: p.controls, hotkeys: p.hotkeys, controller: p.controller, report: p.report,
    biosName: p.biosPath ? path.basename(String(p.biosPath).replace(/\\/g, '/')) : '',
    biosFiles: (p.biosFiles || []).map(b => ({ name: b.name })),
    mods: p.mods, modsError: scrub(p.modsError || ''), modState: p.modState,
    saves: publicSaves(p.saves),
    memcard: publicMemcard(p.memcard || { files: [], slots: [] }),
    music: { tracks: p.music.tracks, loop: p.music.loop },
    appearance: p.appearance, fullscreen: !!p.fullscreen
  };
}

module.exports = { publicConfig, publicSaves, publicMemcard, idOf };
