'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const cfg = require('../config-map');
const { parseToml } = require('./toml');

const isFile = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return !!p && fs.statSync(p).isDirectory(); } catch { return false; } };
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

function isLauncherFile(name) { return /launcher/i.test(name); }

function resolveBundle(p) {
  // macOS .app -> inner executable
  if (process.platform === 'darwin' && /\.app$/i.test(p) && isDir(p)) {
    const macos = path.join(p, 'Contents', 'MacOS');
    try {
      const first = fs.readdirSync(macos).find(n => isFile(path.join(macos, n)));
      if (first) return path.join(macos, first);
    } catch { /* ignore */ }
  }
  return p;
}

function candidateFolders(base) {
  const home = os.homedir();
  const out = [base, path.dirname(base), process.cwd()];
  for (const sub of ['game', 'Game', 'Silhouette Mirage', 'Silhouette_Mirage', 'SilhouetteMirage', 'bin']) {
    out.push(path.join(base, sub), path.join(path.dirname(base), sub));
  }
  if (process.platform === 'win32') {
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]) {
      if (root) out.push(path.join(root, 'Silhouette Mirage'), path.join(root, 'SilhouetteMirage'));
    }
  } else if (process.platform === 'darwin') {
    out.push('/Applications', path.join(home, 'Applications'), path.join(home, 'Games'));
  } else {
    out.push(path.join(home, 'Games'), path.join(home, '.local', 'share', 'silhouette-mirage'), '/opt/silhouette-mirage', '/usr/local/games');
  }
  out.push(path.join(home, 'Games', 'Silhouette Mirage'), path.join(home, 'Downloads'));
  return [...new Set(out.filter(isDir))];
}

function looksLikeGameExe(file) {
  const name = path.basename(file);
  if (isLauncherFile(name)) return false;
  if (file === process.execPath) return false;
  if (process.platform === 'win32' && !/\.exe$/i.test(name)) return false;
  return cfg.game.namePatterns.some(r => r.test(name)) || name.toLowerCase() === 'psx-runtime' || name.toLowerCase() === 'psx-runtime.exe';
}

// A folder "is a game folder" when the recompiler's own files are there, whatever the exe is called.
function exeByMarkers(dir) {
  if (!isFile(path.join(dir, 'game.toml')) && !isFile(path.join(dir, 'settings.toml'))) return '';
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return ''; }
  const exes = entries.filter(e => e.isFile() && !isLauncherFile(e.name) && (process.platform === 'win32' ? /\.exe$/i.test(e.name) : !path.extname(e.name)));
  // <name>.execution.json sits beside the real game exe
  const withJson = exes.find(e => isFile(path.join(dir, e.name.replace(/\.exe$/i, '') + '.execution.json')));
  if (withJson) return path.join(dir, withJson.name);
  const named = exes.find(e => cfg.game.namePatterns.some(r => r.test(e.name)) || /^psx-runtime/i.test(e.name));
  return named ? path.join(dir, named.name) : '';
}

function exactNameIn(dir) {
  const names = cfg.game.exeNames[process.platform] || cfg.game.exeNames.linux;
  for (const n of names) {
    const full = path.join(dir, n);
    if ((isFile(full) || (/\.app$/i.test(n) && isDir(full))) && !isLauncherFile(n) && full !== process.execPath) return resolveBundle(full);
  }
  return '';
}

// Order: 1) the exe you picked by hand, while it still exists (if you move the game it simply stops matching)
//        2) the launcher's own folder, then up to 5 parent folders (dist/win-unpacked, launcher/ subfolders)
//        3) common install locations.
function findGameExe(base, preferred) {
  if (preferred && isFile(resolveBundle(preferred))) return { exe: resolveBundle(preferred), how: 'saved' };
  const ancestors = [];
  for (let d = base, i = 0; d && i < 6; i++) { ancestors.push(d); const up = path.dirname(d); if (up === d) break; d = up; }
  for (const dir of ancestors.filter(isDir)) {
    const hit = exactNameIn(dir) || exeByMarkers(dir);
    if (hit) return { exe: hit, how: 'same-folder' };
  }
  const folders = candidateFolders(base);
  for (const dir of folders) {
    const hit = exactNameIn(dir) || exeByMarkers(dir);
    if (hit) return { exe: hit, how: 'detected' };
  }
  for (const dir of folders) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isFile() && looksLikeGameExe(full)) return { exe: full, how: 'detected' };
      if (e.isDirectory() && cfg.game.namePatterns.some(r => r.test(e.name))) {
        const hit = exactNameIn(full) || exeByMarkers(full);
        if (hit) return { exe: hit, how: 'detected' };
      }
    }
  }
  return { exe: '', how: 'none' };
}

function magicKind(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(4);
    fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd);
    if (b[0] === 0x4d && b[1] === 0x5a) return 'pe';
    if (b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46) return 'elf';
    const be = b.readUInt32BE(0), le = b.readUInt32LE(0);
    if ([0xfeedface, 0xfeedfacf, 0xcafebabe].includes(be) || [0xfeedface, 0xfeedfacf].includes(le)) return 'macho';
  } catch { /* ignore */ }
  return 'unknown';
}

// Returns { level: 'ok'|'warn'|'error', messages: [...], info: {...} }
function checkCompatibility(exe) {
  const messages = [];
  const info = {};
  if (!exe) return { level: 'error', messages: ['No game executable selected.'], info };
  if (!isFile(exe)) return { level: 'error', messages: ['The selected file no longer exists.'], info };
  let level = 'ok';
  const bump = (l) => { const order = { ok: 0, warn: 1, error: 2 }; if (order[l] > order[level]) level = l; };

  const kind = magicKind(exe);
  const expected = { win32: 'pe', linux: 'elf', darwin: 'macho' }[process.platform];
  info.binaryKind = kind;
  if (expected && kind !== expected && kind !== 'unknown') {
    messages.push(`This file is a ${kind.toUpperCase()} binary, but this system runs ${expected.toUpperCase()} programs. It cannot be launched here.`);
    bump('error');
  } else if (kind === 'unknown') {
    messages.push('This does not look like a program file for this system.'); bump('warn');
  }

  const dir = path.dirname(exe);
  const game = parseToml(readText(path.join(dir, 'game.toml')));
  const settingsExists = isFile(path.join(dir, 'settings.toml'));
  const gameTomlExists = isFile(path.join(dir, 'game.toml'));
  info.hasGameToml = gameTomlExists; info.hasSettingsToml = settingsExists;
  info.hasMods = isDir(path.join(dir, 'mods'));

  const idText = [path.basename(exe)];
  for (const sec of Object.values(game)) for (const k of ['name', 'game_name', 'title', 'id', 'game_id', 'serial']) if (sec && sec[k]) idText.push(String(sec[k]));
  const nameOk = idText.some(t => cfg.game.namePatterns.some(r => r.test(t)));
  if (!nameOk) {
    messages.push(`This does not look like ${cfg.game.displayName}. It may be a different game or an unsupported build.`); bump('warn');
  }
  const serial = idText.map(t => (/\b([A-Z]{4})[-_ ]?(\d{3})\.?(\d{2})\b/.exec(t) || [])[0]).find(Boolean);
  info.serial = serial || '';
  if (cfg.game.supportedSerials.length) {
    const norm = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (serial && !cfg.game.supportedSerials.map(norm).includes(norm(serial))) {
      messages.push(`Disc ID ${serial} is not on the supported list (${cfg.game.supportedSerials.join(', ')}).`); bump('warn');
    }
  }
  if (!gameTomlExists) { messages.push('game.toml was not found beside the executable, so the build version cannot be checked.'); bump('warn'); }
  if (!info.hasMods) { messages.push('No mods folder was found beside the executable, so mods and cheats will be unavailable.'); bump('warn'); }
  const ver = readText(path.join(dir, cfg.game.versionFile)).trim().split(/\r?\n/)[0];
  info.buildVersion = ver || '';
  if (!messages.length) {
    const bits = [cfg.game.displayName];
    if (serial) bits.push(serial);
    messages.push(`${bits.join(' ')}${ver ? `, build ${ver}` : ''}: compatible.`);
  }
  return { level, messages, info };
}

module.exports = { findGameExe, checkCompatibility, resolveBundle, looksLikeGameExe, magicKind };
