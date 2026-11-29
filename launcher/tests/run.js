'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const toml = require('../lib/toml');
const toml_ = toml;
const detect = require('../lib/detect');
const memcard = require('../lib/memcard');
const model = require('../lib/model');
const slots = require('../lib/slots');
const view = require('../lib/view');
const { makeScrubber } = require('../lib/privacy');
const mods = require('../lib/mods');
const { pickTracks } = require('../lib/music');
const cfgMap = require('../config-map');

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n      ' + e.message); process.exitCode = 1; } };

// A fake game folder built from a real Silhouette Mirage configuration (tests/fixtures).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'smtest-'));
const game = path.join(tmp, 'Silhouette Mirage');
for (const d of ['mods/bundled/pgxp', 'saves', 'bios', 'music']) fs.mkdirSync(path.join(game, d), { recursive: true });
const exeName = process.platform === 'win32' ? 'Silhouette_Mirage.exe' : 'Silhouette_Mirage';
const exe = path.join(game, exeName);
const magic = process.platform === 'win32' ? [0x4d, 0x5a, 0, 0] : process.platform === 'darwin' ? [0xcf, 0xfa, 0xed, 0xfe] : [0x7f, 0x45, 0x4c, 0x46];
fs.writeFileSync(exe, Buffer.from([...magic, 0, 0, 0, 0]));
fs.writeFileSync(path.join(game, 'Silhouette_Mirage.execution.json'), '{}');
for (const f of fs.readdirSync(path.join(__dirname, 'fixtures'))) fs.copyFileSync(path.join(__dirname, 'fixtures', f), path.join(game, f));
const read = (f) => fs.readFileSync(path.join(game, f), 'utf8').replace(/\r+\n/g, '\n');

console.log('toml');
const sample = '# player file\n[video]\nrenderer          = "software"  # keep me\nfullscreen        = 2\n\n[hotkeys]\nfast_forward_pad = 0\n';
test('edit keeps column alignment and trailing comments', () => {
  const out = toml.setTomlValue(sample, 'video', 'renderer', 'opengl');
  assert(out.includes('renderer          = "opengl"  # keep me'), out);
  assert(out.includes('# player file') && out.includes('fullscreen        = 2'));
});
test('adds a missing key inside its section / a missing section at the end', () => {
  assert(/\[video\]\na = 1\nc = true\n\n\[x\]/.test(toml.setTomlValue('[video]\na = 1\n\n[x]\nb = 2\n', 'video', 'c', true)));
  assert(toml.setTomlValue('[video]\na = 1\n', 'memcard', 'card1', 'saves/c.mcd').endsWith('[memcard]\ncard1 = "saves/c.mcd"\n'));
});
test('raw writes (INI values, bare None) are not quoted', () => assert(toml.setTomlValue('[KeyMap]\nA=1\n', 'KeyMap', 'A', 'None', { raw: true }).includes('A=None')));
test('CRLF files stay CRLF', () => assert(toml.setTomlValue('[a]\r\nb = 1\r\n', 'a', 'b', 2).includes('b = 2\r\n')));
test('runs of \\r at line ends (as in the real input.ini) are tolerated and cleaned on write', () => {
  const dirty = '[controller]\r\r\r\nenabled = true\r\r\r\ndevice = 0\r\r\r\n';
  assert.deepStrictEqual(toml.parseToml(dirty, { ini: true }).controller, { enabled: true, device: 0 });
  const out = toml.setTomlValue(dirty, 'controller', 'enabled', false, { raw: true, ini: true });
  assert.strictEqual(out, '[controller]\r\nenabled = false\r\ndevice = 0\r\n');
});
test('INI mode keeps "#" inside values (gamepad names)', () => {
  assert.strictEqual(toml.parseToml('[gamepads]\nabc = XInput Controller #1\n', { ini: true }).gamepads.abc, 'XInput Controller #1');
  assert.strictEqual(toml.parseToml('[gamepads]\nabc = XInput Controller #1\n').gamepads.abc, 'XInput Controller');
});

console.log('detect');
test('finds the real exe name beside the launcher, ignoring launcher files', () => {
  fs.writeFileSync(path.join(game, process.platform === 'win32' ? 'Silhouette Mirage Launcher.exe' : 'Silhouette-Mirage-Launcher'), Buffer.from([...magic, 0, 0, 0, 0]));
  assert.strictEqual(detect.findGameExe(game, '').exe, exe);
});
test('finds the game from a nested launcher folder (dist/win-unpacked inside the game folder)', () => {
  const nested = path.join(game, 'launcher', 'dist', 'win-unpacked'); fs.mkdirSync(nested, { recursive: true });
  const r = detect.findGameExe(nested, ''); assert.strictEqual(r.exe, exe); assert.strictEqual(r.how, 'same-folder');
});
test('recognises the game by its own files even if the exe is renamed', () => {
  const g2 = path.join(tmp, 'renamed'); fs.mkdirSync(g2, { recursive: true });
  const e2 = path.join(g2, process.platform === 'win32' ? 'whatever.exe' : 'whatever');
  fs.writeFileSync(e2, Buffer.from([...magic, 0, 0, 0, 0])); fs.writeFileSync(path.join(g2, 'game.toml'), '[game]\n'); fs.writeFileSync(path.join(g2, 'whatever.execution.json'), '{}');
  assert.strictEqual(detect.findGameExe(g2, '').exe, e2);
});
test('a manual pick wins while it exists; a stale one falls back to auto-detect', () => {
  assert.strictEqual(detect.findGameExe('/nowhere', exe).how, 'saved');
  assert.strictEqual(detect.findGameExe(game, path.join(tmp, 'old-place', 'x')).exe, exe);
});
test('compatibility: real game.toml passes, shows disc ID and build version', () => {
  const c = detect.checkCompatibility(exe);
  assert.strictEqual(c.info.serial, 'SLUS-00728'); assert.strictEqual(c.info.buildVersion, '0.1.0');
  assert(c.messages.some(m => /SLUS-00728, build 0\.1\.0: compatible/.test(m)), JSON.stringify(c));
  assert.strictEqual(c.level, 'ok');
});
test('compatibility: a different disc ID warns', () => {
  const g = path.join(tmp, 'other-disc'); fs.mkdirSync(path.join(g, 'mods'), { recursive: true });
  const e = path.join(g, exeName); fs.writeFileSync(e, Buffer.from([...magic, 0, 0, 0, 0]));
  fs.writeFileSync(path.join(g, 'game.toml'), '[game]\nname = "Silhouette Mirage"\nid = "SLES-99999"\n');
  const c = detect.checkCompatibility(e);
  assert.strictEqual(c.level, 'warn'); assert(c.messages.some(m => /not on the supported list/.test(m)));
});
test('compatibility: wrong binary type is an error; other game warns', () => {
  const bad = path.join(game, 'wrong.bin');
  fs.writeFileSync(bad, Buffer.from((process.platform === 'win32' ? [0x7f, 0x45, 0x4c, 0x46] : [0x4d, 0x5a, 0, 0]).concat([0, 0, 0, 0])));
  assert.strictEqual(detect.checkCompatibility(bad).level, 'error');
});

console.log('music');
test('every audio file plays (none is special-cased); a lone file loops', () => {
  const many = pickTracks([{ name: 'b.mp3' }, { name: 'a.mp3' }, { name: 'c.mp3' }]);
  assert.strictEqual(many.tracks.length, 3); assert(!many.loop);
  const one = pickTracks([{ name: 'whatever.ogg' }]); assert(one.loop && one.tracks.length === 1);
  assert.strictEqual(pickTracks([]).tracks.length, 0);
});
test('no track name is configured, so nothing in the music folder is required or favoured', () => {
  assert.strictEqual(cfgMap.music.trackName, undefined);
});
console.log('memory cards');
test('inspects a formatted card and counts used blocks', () => {
  const buf = Buffer.alloc(memcard.CARD_SIZE); buf[0] = 0x4d; buf[1] = 0x43; buf[0x80] = 0x51; buf[0x100] = 0x52; buf[0x180] = 0x53; buf[0x200] = 0xa0;
  fs.writeFileSync(path.join(game, 'saves', 'card1.mcd'), buf);
  const i = memcard.inspectCard(path.join(game, 'saves', 'card1.mcd'));
  assert.strictEqual(i.blocksUsed, 3); assert(/Raw 128 KB/.test(i.format));
});
test('import backs up a same-named file and never deletes', () => {
  const src = path.join(tmp, 'incoming'); fs.mkdirSync(src, { recursive: true });
  const s = path.join(src, 'card1.mcd'); fs.writeFileSync(s, Buffer.alloc(memcard.CARD_SIZE, 1));
  const r = memcard.importCard(s, path.join(game, 'saves'));
  assert(r.backup && fs.existsSync(r.backup) && fs.existsSync(s)); assert.strictEqual(fs.readFileSync(r.dest)[5], 1);
});
test('slots follow settings.toml card1/card2/enable1/enable2 (paths relative to the game folder)', () => {
  const c = model.load(exe); const m = slots.memcardModel(c, exe);
  assert.strictEqual(m.dir, path.join(game, 'saves'));
  assert.strictEqual(m.slots.length, 2);
  assert.strictEqual(m.slots[0].assigned, 'saves/card1.mcd'); assert(m.slots[0].enabled); assert(m.slots[0].info.exists);
  assert.strictEqual(m.slots[1].assigned, 'saves/card2.mcd'); assert.strictEqual(m.slots[1].info.exists, false);
});
test('removing a card switches the slot off and keeps the path and file', () => {
  const c = model.load(exe);
  model.writeKey(c, 'settings', 'memcard', 'enable1', false);
  const m = slots.memcardModel(model.load(exe), exe);
  assert.strictEqual(m.slots[0].enabled, false); assert.strictEqual(m.slots[0].assigned, 'saves/card1.mcd');
  assert(fs.existsSync(path.join(game, 'saves', 'card1.mcd')));
  assert(/enable1 = false/.test(read('settings.toml')));
  model.writeKey(model.load(exe), 'settings', 'memcard', 'enable1', true);
});
test('config paths: inside the game folder become relative, outside stay absolute', () => {
  assert.strictEqual(slots.toConfigPath(exe, path.join(game, 'saves', 'x.mcd')), 'saves/x.mcd');
  assert.strictEqual(slots.toConfigPath(exe, path.join(tmp, 'elsewhere', 'x.mcd')), path.join(tmp, 'elsewhere', 'x.mcd'));
});

console.log('settings model (real config)');
const c0 = model.load(exe);
const controls = model.buildControls(c0);
const by = Object.fromEntries(controls.map(x => [x.id, x]));
test('every [video] key in the real settings.toml is shown (except hidden ones)', () => {
  for (const k of ['renderer', 'fullscreen', 'vsync', 'aspect_ratio', 'frame_interpolation', 'frame_interpolation_fps', 'frame_generation', 'render_thread', 'present_thread',
    'perspective_texturing', 'pgxp_preserve_projection', 'pgxp_depth_buffer', 'pgxp_color_correction', 'pgxp_seam']) assert(by[`video.${k}`], k);
});
test('fullscreen, V-Sync and PGXP are left as plain generic settings (untouched by the launcher)', () => {
  const f = by['video.fullscreen'], v = by['video.vsync'];
  assert(f.discovered && f.type === 'int' && f.value === 2 && !f.choices && f.group === 'display');
  assert(v.discovered && v.type === 'text' && v.value === 'on' && v.group === 'display');
  for (const k of ['pgxp_preserve_projection', 'pgxp_depth_buffer', 'pgxp_color_correction']) assert(by[`video.${k}`].discovered && by[`video.${k}`].type === 'bool' && by[`video.${k}`].group === 'pgxp', k);
  assert(by['video.pgxp_seam'].discovered && by['video.pgxp_seam'].value === 'fine' && by['video.pgxp_seam'].group === 'pgxp');
});
test('rendering and presentation values and groups', () => {
  for (const k of ['window_width', 'window_height', 'window_scale']) assert(!by[`video.${k}`], k + ' should be hidden');
  assert.strictEqual(by['video.frame_interpolation'].group, 'rendering'); assert.strictEqual(by['video.render_thread'].group, 'rendering');
  assert.strictEqual(by['video.aspect_ratio'].group, 'presentation'); assert.strictEqual(by['video.renderer'].value, 'opengl');
});
test('hidden: supersampling, geometry_correction, bezel, anti-aliasing, texture filtering, effects/filtering groups', () => {
  for (const id of ['video.supersampling', 'video.geometry_correction', 'video.bezel', 'video.antialiasing', 'video.texture_filtering']) assert(!by[id], id);
  assert(controls.every(x => !['filtering', 'effects'].includes(x.group)));
  const g = model.load(exe); g.settings.video.bezel = true; g.settings.video.anti_aliasing = true; g.settings.video.crt = true;
  const ids = model.buildControls(g).map(x => x.id);
  assert(!ids.includes('video.bezel') && !ids.includes('video.anti_aliasing') && ids.includes('video.crt'));
});
test('a missing documented key still shows its default (fresh install, no settings.toml yet)', () => {
  const fresh = { settings: {}, game: { video: { renderer: 'opengl' } }, ini: {}, input: {}, keybinds: {}, files: {}, text: {} };
  const f = Object.fromEntries(model.buildControls(fresh).map(x => [x.id, x]));
  assert.strictEqual(f['video.renderer'].source, 'game'); assert.strictEqual(f['video.aspect_ratio'].value, '4:3'); assert(!f['video.fullscreen']);
});
test('keyboard shortcuts: the four documented ones always appear (with their defaults), plus any others in config.ini', () => {
  const k = model.buildHotkeys(c0).keyboard; const by_ = Object.fromEntries(k.map(x => [x.key, x]));
  assert.deepStrictEqual(k.slice(0, 4).map(x => x.key), ['Turbo', 'TurboToggle', 'SaveStateMenu', 'Rewind']);
  assert.strictEqual(by_.Turbo.value, null); assert.strictEqual(by_.Turbo.default, 'Tab');      // not in the file: the game's default applies
  assert.strictEqual(by_.SaveStateMenu.default, 'F7'); assert.strictEqual(by_.Rewind.default, 'F8'); assert.strictEqual(by_.TurboToggle.default, 'F9');
  assert.strictEqual(by_.VolumeUp.value, 'Keypad +'); assert.strictEqual(by_.VolumeUp.label, 'Volume Up');   // present in the real config.ini
});
test('controller shortcuts are described, never shown as numbers: default / custom / unbound', () => {
  const p = Object.fromEntries(model.buildHotkeys(c0).pad.map(x => [x.key, x]));
  assert.strictEqual(p.fast_forward_pad.state, 'custom'); assert.strictEqual(p.rewind_pad.state, 'custom'); assert.strictEqual(p.save_state_menu_pad.state, 'custom');
  assert.strictEqual(p.fast_forward_toggle_pad.state, 'off');            // = 0 in the real settings.toml
  assert(model.buildHotkeys({ settings: {}, game: {}, ini: {}, input: {}, keybinds: {}, files: {}, text: {} }).pad.every(x => x.state === 'default'));
  assert(!JSON.stringify(model.buildHotkeys(c0).pad).match(/\d{3,}/), 'no combo numbers may reach the screen');
});
test('fast-forward options come from the real file', () => {
  const o = model.buildHotkeys(c0).options; assert.strictEqual(o.speed.value, 4); assert.strictEqual(o.mode.value, 'hold');
});
test('binding a keyboard shortcut writes [KeyMap]; reset deletes the line so the default returns', () => {
  const c = model.load(exe);
  model.writeKey(c, 'ini', 'KeyMap', 'Turbo', 'F5');
  assert(/\[KeyMap\][\s\S]*Turbo = F5/.test(read('config.ini'))); assert(/VolumeUp = /.test(read('config.ini')));
  assert.strictEqual(model.buildHotkeys(model.load(exe)).keyboard[0].value, 'F5');
  assert.strictEqual(model.removeKey(model.load(exe), 'ini', 'KeyMap', 'Turbo'), true);
  assert.strictEqual(model.buildHotkeys(model.load(exe)).keyboard[0].value, null);
  assert(!/Turbo/.test(read('config.ini')) && /VolumeUp/.test(read('config.ini')), 'only that line is removed');
  assert.strictEqual(model.removeKey(model.load(exe), 'ini', 'KeyMap', 'Turbo'), false, 'removing a missing key is a no-op');
});
test('unbinding: None for a keyboard shortcut, 0 for a controller one; reset removes the combo', () => {
  const c = model.load(exe);
  model.writeKey(c, 'ini', 'KeyMap', 'Rewind', 'None'); assert(/Rewind = None/.test(read('config.ini')));
  model.writeKey(c, 'settings', 'hotkeys', 'rewind_pad', 0, false);
  assert.strictEqual(model.buildHotkeys(model.load(exe)).pad.find(x => x.key === 'rewind_pad').state, 'off');
  model.removeKey(model.load(exe), 'settings', 'hotkeys', 'rewind_pad');
  assert.strictEqual(model.buildHotkeys(model.load(exe)).pad.find(x => x.key === 'rewind_pad').state, 'default');
  assert(/fast_forward_pad\s*=\s*1528/.test(read('settings.toml')), 'other combos untouched');
});
test('a missing config.ini is created when a keyboard shortcut is set (a missing line just means defaults)', () => {
  const g = path.join(tmp, 'noini2'); fs.mkdirSync(g, { recursive: true });
  const e = path.join(g, 'x'); fs.writeFileSync(e, 'x');
  const c = model.load(e); model.writeKey(c, 'ini', 'KeyMap', 'Turbo', 'Tab');
  assert.strictEqual(fs.readFileSync(path.join(g, 'config.ini'), 'utf8').replace(/\r/g, ''), '[KeyMap]\nTurbo = Tab\n');
});
test('controller: pads (with "#1" intact), device, mode, mappings, keyboard', () => {
  const p = model.buildController(c0);
  assert.strictEqual(p.enabled, true); assert.strictEqual(p.mode, 'analog');
  assert.strictEqual(p.device, '0300fa67373500004010000000017801');
  assert.deepStrictEqual(p.pads, [{ guid: '0300fa67373500004010000000017801', name: 'XInput Controller #1' }]);
  assert.strictEqual(p.deviceSection, 'mapping.0300fa67373500004010000000017801');
  assert.strictEqual(p.mapping.length, 24); assert.strictEqual(p.mapping.find(r => r.key === 'cross').value, 'a');
  assert.strictEqual(p.keyboard.length, 24); assert.strictEqual(p.keyboard.find(r => r.key === 'start').value, 'Return'); assert.strictEqual(p.keyboard.find(r => r.key === 'rs_up').value, 'None');
});
test('BIOS: empty bios.cfg = OpenBIOS; choosing and clearing round-trips', () => {
  const c = model.load(exe); assert.strictEqual(model.readBios(c), '');
  model.writeBios(c, 'bios/SCPH1001.BIN'); assert.strictEqual(model.readBios(model.load(exe)), 'bios/SCPH1001.BIN');
  model.writeBios(model.load(exe), ''); assert.strictEqual(model.readBios(model.load(exe)), '');
});
test('bios folder listing', () => {
  fs.writeFileSync(path.join(game, 'bios', 'SCPH1001.BIN'), 'x'); fs.writeFileSync(path.join(game, 'bios', 'notes.txt'), 'x');
  assert.deepStrictEqual(slots.biosFiles(exe).map(b => b.path), ['bios/SCPH1001.BIN']);
});
test('writes: settings keep alignment; INI files are written raw with spacing kept', () => {
  const c = model.load(exe);
  model.writeKey(c, 'settings', 'video', 'fullscreen', 0, false);
  assert(/fullscreen        = 0\n/.test(read('settings.toml')), read('settings.toml').slice(0, 300));
  model.writeKey(c, 'keybinds', 'player1', 'cross', 'Space');
  assert(/\[player1\][\s\S]*?cross     = Space\n/.test(read('keybinds.ini')));
  assert(/\[player2\][\s\S]*?cross     = X\n/.test(read('keybinds.ini')), 'player2 must be untouched');
  model.writeKey(c, 'input', 'controller', 'enabled', false);
  assert(/\[controller\]\nenabled = false\n/.test(read('input.ini')));
  model.writeKey(c, 'ini', 'KeyMap', 'VolumeUp', 'None');
  assert(/VolumeUp = None/.test(read('config.ini')));
  assert(model.load(exe).keybinds.player1.cross === 'Space');
});
test('gamepad mapping edit hits only the section asked for', () => {
  const c = model.load(exe); const dev = model.buildController(c).deviceSection;
  model.writeKey(c, 'input', 'mapping', 'cross', 'b'); model.writeKey(c, 'input', dev, 'cross', 'b');
  const t = model.load(exe).input;
  assert.strictEqual(t.mapping.cross, 'b'); assert.strictEqual(t[dev].cross, 'b'); assert.strictEqual(t[dev].circle, 'b');
  assert(read('input.ini').includes('[gamepads]\n0300fa67373500004010000000017801 = XInput Controller #1'));
});
test('write whitelist covers the real keys and nothing else', () => {
  const c = model.load(exe);
  const ok = model.allowedWrites(c, model.buildControls(c), model.buildHotkeys(c), model.buildController(c));
  for (const k of ['settings:video.fullscreen', 'settings:controller.p1_device', 'settings:controller.p1_mode', 'input:controller.enabled', 'keybinds:player1.cross', 'input:mapping.cross', 'settings:memcard.enable2', 'settings:memcard.card1', 'ini:KeyMap.VolumeUp', 'ini:KeyMap.Turbo', 'ini:KeyMap.SaveStateMenu', 'settings:hotkeys.rewind_pad', 'settings:hotkeys.fast_forward_speed', 'settings:hotkeys.fast_forward_mode']) assert(ok.has(k), k);
  for (const k of ['settings:video.geometry_correction', 'settings:video.supersampling', 'settings:runtime.evil', 'keybinds:player9.cross', 'settings:launcher.skip_launcher']) assert(!ok.has(k), k);
});
test('writing to a missing INI file is refused with a clear message', () => {
  const g = path.join(tmp, 'noini'); fs.mkdirSync(g, { recursive: true });
  const e = path.join(g, 'x'); fs.writeFileSync(e, 'x');
  assert.throws(() => model.writeKey(model.load(e), 'input', 'controller', 'enabled', true), /does not exist yet/);
});
test('config report reflects the real files', () => {
  const rep = model.configReport(model.load(exe));
  assert(rep.rows.filter(r => !r.found).length === 0, JSON.stringify(rep.rows.filter(r => !r.found)));
  assert(rep.files['input.ini'] && rep.files['keybinds.ini']);
});

console.log('toml: removing a key');
test('removeTomlKey deletes one line, in the right section only, and keeps the rest', () => {
  const src = '[a]\nx = 1\ny = 2\n\n[b]\nx = 3\n';
  const out = toml_.removeTomlKey(src, 'b', 'x');
  assert.strictEqual(out, '[a]\nx = 1\ny = 2\n\n[b]\n');
  assert.strictEqual(toml_.removeTomlKey(src, 'a', 'zzz'), src);
  assert.strictEqual(toml_.removeTomlKey('[a]\r\r\nx = 1\r\r\ny = 2\r\r\n', 'a', 'x'), '[a]\r\ny = 2\r\n');
});

console.log('privacy: nothing shown may reveal a folder');
const dirty = () => {
  const c = model.load(exe);
  fs.writeFileSync(path.join(game, 'saves', 'state_1.pst'), 'x'); fs.mkdirSync(path.join(game, 'saves', 'sub'), { recursive: true }); fs.writeFileSync(path.join(game, 'saves', 'sub', 'state_2.pst'), 'x');
  model.writeBios(c, path.join(tmp, 'outside', 'SCPH1001.BIN'));             // an absolute BIOS path outside the game folder
  const cc = model.load(exe);
  return {
    platform: process.platform, exe, detected: 'same-folder', compat: detect.checkCompatibility(exe),
    controls: model.buildControls(cc), hotkeys: model.buildHotkeys(cc), controller: model.buildController(cc), report: model.configReport(cc),
    biosPath: model.readBios(cc), biosFiles: slots.biosFiles(exe),
    mods: [], modsError: `could not read ${path.join(game, 'mods')} for ${os.homedir()}`, modState: { __packages: {} },
    saves: [{ path: path.join(game, 'saves', 'state_1.pst'), name: 'state_1.pst', folder: '.', modified: 1, size: 1 }, { path: path.join(game, 'saves', 'sub', 'state_2.pst'), name: 'state_2.pst', folder: 'sub', modified: 2, size: 1 }],
    memcard: slots.memcardModel(cc, exe),
    music: { dir: path.join(game, 'music'), tracks: [], loop: false },
    appearance: { background: '', logo: '', opacity: 60 }, fullscreen: false
  };
};
test('the public config contains no folder, drive or user name anywhere', () => {
  const scrub = makeScrubber([game, path.dirname(exe), os.homedir(), tmp]);
  const json = JSON.stringify(view.publicConfig(dirty(), scrub));
  for (const bad of [tmp, game, os.homedir(), os.tmpdir(), 'outside', 'smtest-']) assert(!json.includes(bad), `leaked: ${bad}`);
  const v = JSON.parse(json); assert(v.compat.messages.every(m => !/[\\/]/.test(m)), 'a message contains a path separator: ' + v.compat.messages);
  assert(!/[A-Za-z]:[\\/]/.test(json.replace(/\\\\/g, '\\')), 'a drive path leaked');
  assert(!/"(path|file|dir|folder|exe|settingsFile|userData)"/.test(json), 'a path-like field name is still present: ' + json.match(/"(path|file|dir|folder|exe|settingsFile|userData)"/));
});
test('BIOS shows only the file name, even when the saved path is absolute and elsewhere', () => {
  const v = view.publicConfig(dirty(), (x) => x); assert.strictEqual(v.biosName, 'SCPH1001.BIN');
});
test('save states and memory cards are identified by id / name, never by path', () => {
  const v = view.publicConfig(dirty(), (x) => x);
  assert(v.saves.every(s => /^[0-9a-f]{12}$/.test(s.id) && !('path' in s) && !('folder' in s)));
  assert.strictEqual(new Set(v.saves.map(s => s.id)).size, v.saves.length);
  assert.strictEqual(view.idOf('a'), view.idOf('a')); assert.notStrictEqual(view.idOf('a'), view.idOf('b'));
  assert(v.memcard.files.every(f => Object.keys(f).join() === 'name'));
  assert(v.memcard.slots.every(s => !s.info || !('file' in s.info)) && v.memcard.slots.every(s => typeof s.hasCard === 'boolean'));
});
test('error text from the platform is scrubbed (known folders, drives, UNC, home folders)', () => {
  const scrub = makeScrubber([game, os.homedir()]);
  const out = scrub(`spawn ${exe} ENOENT in ${game}; D:\\Games\\x.dll; \\\\srv\\share\\a; /Users/bob/x`);
  for (const bad of [tmp, game, 'D:\\', 'srv', 'bob']) assert(!out.includes(bad), out);
});

console.log('mods (carried-over logic)');
fs.writeFileSync(path.join(game, 'mods', 'bundled', 'pgxp', 'manifest.toml'), `id = "psx.enhancement.pgxp"\nversion = "1.0.0"\n\n[[feature]]\nid = "precision"\nname = "PGXP Precision"\ndescription = "d"\ndefault_enabled = false\n\n[[option]]\nfeature = "precision"\nid = "mode"\ntype = "choice"\ndefault = "a"\n\n[[option.choice]]\nvalue = "a"\nlabel = "A"\n\n[[option.choice]]\nvalue = "b"\nlabel = "B"\n`);
test('scan, save, and re-read mod state', () => {
  const cat = mods.scanModCatalog(exe);
  assert.strictEqual(cat.features.length, 1); assert.strictEqual(cat.features[0].options[0].choices.length, 2);
  const st = mods.readModState(exe); st['psx.enhancement.pgxp::precision'] = { enabled: true, values: { mode: 'b' } };
  mods.writeModState(exe, cat, st);
  const again = mods.readModState(exe);
  assert.strictEqual(again['psx.enhancement.pgxp::precision'].enabled, true); assert.strictEqual(again['psx.enhancement.pgxp::precision'].values.mode, 'b');
});

console.log(`\n${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
fs.rmSync(tmp, { recursive: true, force: true });
