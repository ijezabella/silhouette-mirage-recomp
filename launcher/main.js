'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const os = require('os');
const { makeScrubber } = require('./lib/privacy');
const view = require('./lib/view');

const cfg = require('./config-map');
const { parseToml } = require('./lib/toml');
const mods = require('./lib/mods');
const model = require('./lib/model');
const detect = require('./lib/detect');
const memcard = require('./lib/memcard');
const { pickTracks } = require('./lib/music');

// Allow the menu music to start without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR || '';
// The folder the user actually sees the launcher in (not a temp/mount path inside the bundle).
function launcherDir() {
  if (!app.isPackaged) return __dirname;
  if (PORTABLE_DIR) return PORTABLE_DIR;                              // Windows portable .exe
  if (process.env.APPIMAGE) return path.dirname(process.env.APPIMAGE); // Linux AppImage
  if (process.platform === 'darwin') {                                 // macOS .app -> folder holding the .app
    const m = /^(.*?\.app)(\/|$)/.exec(process.execPath);
    if (m) return path.dirname(m[1]);
  }
  return path.dirname(process.execPath);
}
const BASE = launcherDir();
const AUDIO_EXT = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm)$/i;
const IMAGE_FILTER = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] }];

let win = null;
const exists = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return !!p && fs.statSync(p).isDirectory(); } catch { return false; } };
const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
const readJson = (p, fb = {}) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };
const writeJson = (p, d) => { ensureDir(path.dirname(p)); fs.writeFileSync(p, JSON.stringify(d, null, 2), 'utf8'); };
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

// ---- Launcher preferences live in the OS user-data folder, not beside the game ----
let PREFS = '';
function initPaths() {
  PREFS = path.join(app.getPath('userData'), 'launcher-prefs.json');
  if (!exists(PREFS)) { // migrate the old portable "datas" file once
    const old = path.join(BASE, 'datas', 'silhouette-mirage-launcher.json');
    if (exists(old)) { try { writeJson(PREFS, readJson(old, {})); } catch { /* ignore */ } }
  }
}
const prefs = () => readJson(PREFS, {});
const savePrefs = (patch) => { const p = Object.assign(prefs(), patch); writeJson(PREFS, p); return p; };
const appearanceDir = () => path.join(app.getPath('userData'), 'appearance');
// Music lives in <folder the launcher is in>/music. If the game was found somewhere else, its own music folder is checked too.
function musicDirs() {
  const dirs = [path.join(BASE, cfg.music.folder)];
  const exe = prefs().gameExe && exists(prefs().gameExe) ? prefs().gameExe : detect.findGameExe(BASE, '').exe;
  if (exe) { const g = path.join(path.dirname(exe), cfg.music.folder); if (!dirs.includes(g)) dirs.push(g); }
  return dirs;
}

// ---- Game executable ----
function resolveGame() { return detect.findGameExe(BASE, prefs().gameExe); }
const gameExe = () => resolveGame().exe;
const settingsPath = (exe = gameExe()) => (exe ? path.join(path.dirname(exe), 'settings.toml') : '');

// Anything shown to the user passes through this, so no folder or user name ever appears on screen.
function scrub(text) {
  const exe = gameExe();
  let home = ''; try { home = os.homedir(); } catch { /* ignore */ }
  return makeScrubber([exe, exe && path.dirname(exe), BASE, process.cwd(), home, os.tmpdir(), app.getPath('userData')])(text);
}

function saveStates(exe) {
  if (!exists(exe)) return [];
  const c = model.load(exe);
  const root = memRoot(c, exe);
  const found = [];
  const walk = (dir) => {
    if (!isDir(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.pst$/i.test(entry.name) && /^state_/i.test(entry.name)) {
        const st = fs.statSync(full);
        found.push({ path: full, name: entry.name, folder: path.relative(root, dir) || '.', modified: st.mtimeMs, size: st.size });
      }
    }
  };
  walk(root);
  return found.sort((a, b) => b.modified - a.modified);
}

const { fromConfigPath, toConfigPath, memRoot, memcardModel, biosFiles } = require('./lib/slots');

function appearanceModel() {
  const p = prefs();
  const url = (name) => {
    if (!name) return '';
    const f = path.join(appearanceDir(), name);
    if (!exists(f)) return '';
    return pathToFileURL(f).href + '?t=' + Math.floor(fs.statSync(f).mtimeMs);
  };
  return { background: url(p.background), logo: url(p.logo), opacity: Number.isFinite(p.backgroundOpacity) ? p.backgroundOpacity : 60 };
}

function musicModel() {
  const dirs = musicDirs();
  const all = [];
  for (const d of dirs) {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) if (e.isFile() && AUDIO_EXT.test(e.name)) all.push({ name: e.name, url: pathToFileURL(path.join(d, e.name)).href, dir: d });
  }
  const pick = pickTracks(all);
  return { dir: dirs[0], tracks: pick.tracks, loop: pick.loop };
}

// What the interface receives. It is built by lib/view.js, which removes every folder name.
function buildConfig() {
  const found = resolveGame();
  const exe = found.exe;
  const c = model.load(exe);
  const catalog = mods.scanModCatalog(exe && exists(exe) ? exe : '');
  if (catalog.features) catalog.features = catalog.features.filter(f => !cfg.hiddenModPatterns.some(re => re.test(`${f.packageId} ${f.id} ${f.name}`)));
  const m = musicModel();
  return view.publicConfig({
    platform: process.platform, exe, detected: found.how, compat: detect.checkCompatibility(exe),
    controls: exe ? model.buildControls(c) : [],
    hotkeys: exe ? model.buildHotkeys(c) : { keyboard: [], pad: [], options: {}, speedRange: cfg.hotkeys.speedRange, modes: cfg.hotkeys.modes },
    controller: exe ? model.buildController(c) : { inputExists: false, keybindsExists: false, pads: [], mapping: [], keyboard: [], modes: [], device: '', mode: '' },
    report: exe ? model.configReport(c) : { rows: [], files: {} },
    biosPath: exe ? model.readBios(c) : '', biosFiles: biosFiles(exe),
    mods: catalog.features, modsError: catalog.error || '', modState: exe && exists(exe) ? mods.readModState(exe) : { __packages: {} },
    saves: saveStates(exe),
    memcard: exe ? memcardModel(c, exe) : { files: [], slots: [] },
    music: m, appearance: appearanceModel(), fullscreen: !!(win && win.isFullScreen())
  }, scrub);
}

function guardWrite(file, section, key) {
  const exe = gameExe();
  if (!exists(exe)) throw new Error('Choose the Silhouette Mirage executable first.');
  const c = model.load(exe);
  const ok = model.allowedWrites(c, model.buildControls(c), model.buildHotkeys(c), model.buildController(c));
  if (!ok.has(`${file}:${section}.${key}`)) throw new Error(`"${section}.${key}" is not a setting this game exposes.`);
  return c;
}
function writeSetting(file, section, key, value, raw) {
  const c = guardWrite(file, section, key);
  return { ok: true, file: model.writeKey(c, file, section, key, value, raw) };
}

// ---- Window ----
function createWindow() {
  Menu.setApplicationMenu(null);
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 960, minHeight: 620,
    frame: false, show: false, backgroundColor: '#07080b',
    title: 'Silhouette Mirage Launcher',
    icon: exists(iconPath) ? iconPath : undefined,
    fullscreen: !!prefs().launcherFullscreen,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required', devTools: !app.isPackaged }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('enter-full-screen', () => win.webContents.send('fullscreen:changed', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen:changed', false));
}
app.whenReady().then(() => { initPaths(); createWindow(); });
app.on('window-all-closed', () => { app.quit(); });

// ---- IPC ----
const h = (name, fn) => ipcMain.handle(name, async (_e, ...a) => { try { return await fn(...a); } catch (e) { return { ok: false, error: scrub(e.message) }; } });

ipcMain.handle('config:get', () => buildConfig());

h('game:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose the Silhouette Mirage game executable', defaultPath: BASE, properties: ['openFile'],
    filters: process.platform === 'win32' ? [{ name: 'Windows executable', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }] : [{ name: 'All files', extensions: ['*'] }]
  });
  if (r.canceled) return null;
  const exe = detect.resolveBundle(r.filePaths[0]);
  savePrefs({ gameExe: exe });
  return { ok: true, path: exe, compat: detect.checkCompatibility(exe) };
});
h('game:forget', () => { const p = prefs(); delete p.gameExe; writeJson(PREFS, p); return { ok: true }; });
h('game:launch', async () => {
  const found = resolveGame();
  if (!exists(found.exe)) return { ok: false, error: 'Game not found. Put this launcher in the game folder, or use Game Executable → Find game.' };
  const compat = detect.checkCompatibility(found.exe);
  if (compat.level === 'error') return { ok: false, error: compat.messages.join(' ') };
  try { // this launcher replaces the game's built-in one, so make the game start straight away
    const c = model.load(found.exe);
    if (model.effective(c, 'launcher', 'skip_launcher').value !== true) model.writeKey(c, 'settings', 'launcher', 'skip_launcher', true, false);
  } catch { /* not fatal: the game will just show its own launcher */ }
  if (win) win.webContents.send('music:stop');
  return new Promise((resolve) => {
    try {
      const child = spawn(found.exe, [], { cwd: path.dirname(found.exe), detached: true, stdio: 'ignore' });
      child.once('error', (err) => resolve({ ok: false, error: scrub(err.message) }));
      child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
    } catch (e) { resolve({ ok: false, error: scrub(e.message) }); }
  });
});

h('settings:remove', (file, section, key) => {
  const c = guardWrite(file || 'settings', section, key);   // same whitelist as writing
  return { ok: true, removed: model.removeKey(c, file || 'settings', section, key) };
});

// Controller button combos are stored in an encoding only the game understands, so they are recorded in the game's own
// shortcut editor. --launcher shows the game's launcher once even though skip_launcher is on.
let ownLauncher = null;
h('game:openOwnLauncher', async () => {
  const exe = gameExe();
  if (!exists(exe)) return { ok: false, error: 'Game not found.' };
  if (ownLauncher) return { ok: false, error: 'The game window is already open.' };
  if (win) win.webContents.send('music:stop');
  return new Promise((resolve) => {
    let done = false;
    try {
      ownLauncher = spawn(exe, [cfg.hotkeys.ownLauncherArg], { cwd: path.dirname(exe), stdio: 'ignore' });
    } catch (e) { return resolve({ ok: false, error: scrub(e.message) }); }
    ownLauncher.once('error', (err) => { ownLauncher = null; if (!done) { done = true; resolve({ ok: false, error: scrub(err.message) }); } });
    ownLauncher.once('spawn', () => { if (!done) { done = true; resolve({ ok: true }); } });
    ownLauncher.once('exit', () => { ownLauncher = null; if (win) win.webContents.send('game:closed'); });
  });
});

h('settings:set', (file, section, key, value, raw) => writeSetting(file || 'settings', section, key, value, !!raw));

function setBios(value) {
  const exe = gameExe();
  if (!exists(exe)) return { ok: false, error: 'Choose the game executable first.' };
  model.writeBios(model.load(exe), value ? toConfigPath(exe, value) : '');
  return { ok: true };
}
h('bios:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Select a compatible PlayStation BIOS dump', defaultPath: path.join(path.dirname(gameExe() || BASE), cfg.bios.folder), properties: ['openFile'], filters: [{ name: 'BIOS image', extensions: cfg.bios.extensions.map(e => e.slice(1)) }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return null;
  return setBios(r.filePaths[0]);
});
h('bios:use', (name) => {
  const exe = gameExe();
  const hit = biosFiles(exe).find(b => b.name === name);
  if (!hit) return { ok: false, error: 'That BIOS is not in the bios folder.' };
  return setBios(fromConfigPath(exe, hit.path));
});
h('bios:clear', () => setBios(''));

// -- Memory cards: settings.toml [memcard] card1/card2 (path) and enable1/enable2 --
const slotDef = (slot) => cfg.memcard.slots[slot - 1];
function assignCard(slot, file) {
  const k = slotDef(slot); const exe = gameExe();
  const a = writeSetting('settings', k.section, k.pathKey, toConfigPath(exe, file));
  const b = writeSetting('settings', k.section, k.enableKey, true);
  return { ok: a.ok && b.ok };
}
h('memcard:pickDir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose memory-card folder', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  return writeSetting('settings', cfg.memcard.dirSection, cfg.memcard.dirKey, toConfigPath(gameExe(), r.filePaths[0]));
});
h('memcard:browse', async (slot) => {
  if (!slotDef(slot)) return { ok: false, error: 'Unknown slot.' };
  const exe = gameExe(); const c = model.load(exe);
  const r = await dialog.showOpenDialog(win, { title: `Choose a card for Memory Card ${slot}`, defaultPath: memRoot(c, exe), properties: ['openFile'], filters: [{ name: 'Memory cards', extensions: cfg.memcard.extensions.map(e => e.slice(1)) }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return null;
  return assignCard(slot, r.filePaths[0]);
});
h('memcard:assign', (slot, name) => {
  if (!slotDef(slot)) return { ok: false, error: 'Unknown slot.' };
  const exe = gameExe(); const c = model.load(exe);
  if (!name || path.basename(String(name)) !== String(name)) return { ok: false, error: 'That is not a card file name.' };
  const file = path.join(memRoot(c, exe), name);
  if (!exists(file)) return { ok: false, error: 'That card is not in the memory-card folder.' };
  return assignCard(slot, file);
});
h('memcard:import', async (slot) => {
  if (!slotDef(slot)) return { ok: false, error: 'Unknown slot.' };
  const exe = gameExe(); const c = model.load(exe);
  const cur = memcardModel(c, exe).slots[slot - 1];
  if (cur && cur.info && cur.info.exists && cur.enabled) {
    const ask = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancel', 'Replace card'], defaultId: 0, cancelId: 0, title: 'Replace memory card',
      message: `Memory Card ${slot} already has "${cur.info.name}" inserted.`, detail: 'The current card file is not deleted, but the slot will use the new card. A backup copy is kept if a file with the same name already exists.' });
    if (ask.response !== 1) return null;
  }
  const r = await dialog.showOpenDialog(win, { title: `Import a card into Memory Card ${slot}`, properties: ['openFile'], filters: [{ name: 'Memory cards', extensions: cfg.memcard.extensions.map(e => e.slice(1)) }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return null;
  const { dest, backup } = memcard.importCard(r.filePaths[0], memRoot(c, exe));
  return Object.assign(assignCard(slot, dest), { dest, backup });
});
h('memcard:eject', async (slot) => {
  const k = slotDef(slot); if (!k) return { ok: false, error: 'Unknown slot.' };
  const ask = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancel', 'Remove card'], defaultId: 0, cancelId: 0, title: 'Remove memory card',
    message: `Remove the card from Memory Card ${slot}?`, detail: 'Your save file is NOT deleted. The slot is simply switched off until you insert a card again. Games cannot save to an empty slot.' });
  if (ask.response !== 1) return null;
  return writeSetting('settings', k.section, k.enableKey, false);
});

// -- Controller / keyboard bindings (input.ini, keybinds.ini) --
h('input:setMapping', (key, value) => {
  const exe = gameExe(); if (!exists(exe)) return { ok: false, error: 'Choose the game executable first.' };
  const c = model.load(exe); const pad = model.buildController(c);
  if (!pad.mapping.some(r => r.key === key)) return { ok: false, error: `"${key}" is not a mappable input.` };
  if (!/^[A-Za-z0-9_+-]{1,32}$/.test(String(value))) return { ok: false, error: 'That is not a valid controller button name.' };
  model.writeKey(c, 'input', 'mapping', key, value);
  if (pad.deviceSection) model.writeKey(c, 'input', pad.deviceSection, key, value); // keep the active pad's own mapping in step
  return { ok: true };
});
h('input:setKey', (key, value) => {
  const exe = gameExe(); if (!exists(exe)) return { ok: false, error: 'Choose the game executable first.' };
  const c = model.load(exe); const pad = model.buildController(c);
  if (!pad.keyboard.some(r => r.key === key)) return { ok: false, error: `"${key}" is not a bindable input.` };
  if (!String(value).trim() || /[\r\n]/.test(String(value)) || String(value).length > 40) return { ok: false, error: 'That is not a valid key name.' };
  model.writeKey(c, 'keybinds', 'player1', key, String(value).trim());
  return { ok: true };
});

// -- Mods (unchanged behaviour) --
h('mods:save', (updates) => {
  const exe = gameExe();
  if (!exists(exe)) return { ok: false, error: 'Choose the game executable first.' };
  const catalog = mods.scanModCatalog(exe);
  if (catalog.error) return { ok: false, error: catalog.error };
  const state = mods.readModState(exe);
  for (const update of updates || []) {
    const key = `${update.packageId}::${update.id}`;
    const feature = catalog.features.find(f => f.packageId === update.packageId && f.id === update.id);
    const current = state[key] || { enabled: !!(feature && feature.defaultEnabled), values: {} };
    if (update.enabled !== undefined) current.enabled = !!update.enabled;
    if (update.option) current.values[update.option] = String(update.value);
    state[key] = current;
  }
  mods.writeModState(exe, catalog, state);
  return { ok: true };
});

// -- Save states (unchanged behaviour) --
h('states:delete', (id) => {
  const hit = saveStates(gameExe()).find(s => view.idOf(s.path) === id);
  if (!hit) return { ok: false, error: 'That save state no longer exists.' };
  fs.unlinkSync(hit.path); return { ok: true };
});

// -- Appearance --
async function pickImage(kind, title) {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: IMAGE_FILTER });
  if (r.canceled) return null;
  const ext = path.extname(r.filePaths[0]).toLowerCase();
  ensureDir(appearanceDir());
  for (const f of fs.readdirSync(appearanceDir())) if (f.startsWith(kind + '.')) fs.unlinkSync(path.join(appearanceDir(), f));
  const name = `${kind}${ext}`;
  fs.copyFileSync(r.filePaths[0], path.join(appearanceDir(), name));
  savePrefs({ [kind]: name });
  return { ok: true };
}
function clearImage(kind) {
  try { for (const f of fs.readdirSync(appearanceDir())) if (f.startsWith(kind + '.')) fs.unlinkSync(path.join(appearanceDir(), f)); } catch { /* none */ }
  const p = prefs(); delete p[kind]; writeJson(PREFS, p); return { ok: true };
}
h('appearance:pickBackground', () => pickImage('background', 'Choose a launcher background'));
h('appearance:pickLogo', () => pickImage('logo', 'Choose a logo to replace the SM mark'));
h('appearance:clearBackground', () => clearImage('background'));
h('appearance:setOpacity', (value) => {
  const v = Math.max(0, Math.min(100, Math.round(Number(value))));
  if (Number.isNaN(v)) return { ok: false, error: 'Opacity must be a number from 0 to 100.' };
  savePrefs({ backgroundOpacity: v }); return { ok: true, value: v };
});
h('appearance:clearLogo', () => clearImage('logo'));

// -- Window --
ipcMain.handle('window:minimize', () => win && win.minimize());
ipcMain.handle('window:maximize', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.handle('window:close', () => win && win.close());
ipcMain.handle('window:fullscreen', (_e, on) => {
  if (!win) return false;
  const next = on === undefined ? !win.isFullScreen() : !!on;
  win.setFullScreen(next); // true fullscreen: covers the taskbar / dock
  savePrefs({ launcherFullscreen: next });
  return next;
});
