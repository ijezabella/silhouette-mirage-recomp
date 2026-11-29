'use strict';
// Runs renderer/app.js against a tiny fake DOM + fake launcher API to catch runtime errors.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class Node_ {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.style = {}; this._text = ''; this.hidden = false; this.isConnected = true; this.options = []; this.value = ''; this.scrollTop = 0; this.open = false; this.disabled = false; this.checked = false;
    const self = this; this.classList = { toggle(c, on) { self.cls = self.cls || new Set(); on ? self.cls.add(c) : self.cls.delete(c); }, add(c) { (self.cls = self.cls || new Set()).add(c); } }; }
  set textContent(v) { this._text = String(v); this.children = []; } get textContent() { return this._text + this.children.map(c => c.textContent || '').join(''); }
  set className(v) { this._cls = v; } get className() { return this._cls || ''; }
  append(...k) { for (const x of k) this.children.push(typeof x === 'string' ? { textContent: x, nodeType: 3 } : x); }
  setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  add(opt) { this.options.push(opt); if (!this.value) this.value = opt.value; }
  get nodeType() { return 1; }
}
const byId = {};
const doc = {
  getElementById: (id) => byId[id] || (byId[id] = new Node_('div')),
  createElement: (t) => new Node_(t), createTextNode: (t) => ({ textContent: String(t), nodeType: 3 }),
  addEventListener() {}, body: new Node_('body')
};
global.Option = function (label, value) { return { label, value, text: label }; };
Object.defineProperty(Node_.prototype, 'select', { value: undefined });

const config = {
  platform: 'linux', hasExe: true, detected: 'same-folder', compat: { level: 'ok', messages: ['Silhouette Mirage SLUS-00728, build 0.1.0: compatible.'], info: {} },
  controls: [
    { id: 'video.renderer', group: 'display', label: 'Renderer', section: 'video', key: 'renderer', type: 'select', value: 'opengl', choices: [{ value: 'opengl', label: 'OpenGL' }], source: 'settings' },
    { id: 'video.fullscreen', group: 'display', label: 'Fullscreen', section: 'video', key: 'fullscreen', type: 'bool', value: false },
    { id: 'video.crt', group: 'effects', label: 'Crt', section: 'video', key: 'crt', type: 'bool', value: true, source: 'game' },
    { id: 'video.x', group: 'presentation', label: 'X', section: 'video', key: 'x', type: 'text', value: '', disabled: true, note: 'nope' }
  ],
  hotkeys: {
    keyboard: [
      { key: 'Turbo', label: 'Fast-forward (hold)', default: 'Tab', value: null }, { key: 'TurboToggle', label: 'Fast-forward (toggle)', default: 'F9', value: null },
      { key: 'SaveStateMenu', label: 'Save-state menu', default: 'F7', value: 'F5' }, { key: 'Rewind', label: 'Rewind', default: 'F8', value: 'None' },
      { key: 'VolumeUp', label: 'Volume Up', default: '', value: 'Keypad +' }],
    pad: [{ key: 'fast_forward_pad', label: 'Fast-forward (hold)', state: 'custom' }, { key: 'fast_forward_toggle_pad', label: 'Fast-forward (toggle)', state: 'off' },
      { key: 'rewind_pad', label: 'Rewind', state: 'default' }, { key: 'save_state_menu_pad', label: 'Save-state menu', state: 'custom' }],
    options: { speed: { key: 'fast_forward_speed', value: 4 }, mode: { key: 'fast_forward_mode', value: 'hold' } }, speedRange: [2, 16], modes: ['hold', 'toggle'] },
  controller: { inputExists: true, keybindsExists: true, enabled: true, device: '0300fa67373500004010000000017801', mode: 'analog', modes: ['analog', 'digital'],
    pads: [{ guid: '0300fa67373500004010000000017801', name: 'XInput Controller #1' }], deviceSection: 'mapping.0300fa67373500004010000000017801',
    mapping: [{ key: 'up', value: 'dpup' }, { key: 'cross', value: 'a' }, { key: 'ls_up', value: 'lefty-' }],
    keyboard: [{ key: 'up', value: 'Up' }, { key: 'cross', value: 'X' }, { key: 'rs_up', value: 'None' }] },
  report: { rows: [{ label: 'Renderer', where: '[video] renderer', found: true }], files: { 'settings.toml': true, 'game.toml': false } },
  biosName: 'SCPH1001.BIN', biosFiles: [{ name: 'SCPH1001.BIN' }], mods: [
    { packageId: 'psx.enhancement.internal-resolution', id: 'ir', name: 'Internal Resolution', description: '', defaultEnabled: false, options: [{ id: 'resolution', label: 'Resolution', type: 'choice', defaultValue: '4x', choices: [] }] },
    { packageId: 'psx.enhancement.pgxp', id: 'p', name: 'PGXP Precision', description: 'd', defaultEnabled: false, options: [{ id: 'm', label: 'Mode', type: 'choice', defaultValue: 'a', choices: [{ value: 'a', label: 'A' }] }] },
    { packageId: 'psx.enhancement.post-processing', id: 'pp', name: 'Post Processing', description: '', defaultEnabled: true, options: [{ id: 'aa', label: 'Anti-aliasing', type: 'choice', defaultValue: 'off', choices: [{ value: 'off', label: 'Off' }] }] },
    { packageId: 'game.cheats', id: 'c', name: 'Infinite HP', description: 'cheat', defaultEnabled: false, options: [] },
    { packageId: 'game.frame-interpolation', id: 'fi', name: 'Frame Interpolation', description: '', defaultEnabled: false, options: [{ id: 'fps', label: 'FPS', type: 'integer', defaultValue: '60', choices: [] }] }
  ], modsError: '', modState: { __packages: {} }, saves: [{ id: 'abc123def456', name: 'state_1.pst', modified: Date.now(), size: 4e6 }],
  memcard: { files: [{ name: 'a.mcd' }], slots: [
    { slot: 1, keyFound: true, enabled: true, hasCard: true, info: { exists: true, name: 'card1.mcd', size: 131072, modified: Date.now(), format: 'Raw 128 KB card', blocksUsed: 3, blocksTotal: 15 } },
    { slot: 2, keyFound: true, enabled: false, hasCard: true, info: { exists: false, name: 'card2.mcd' } }] },
  music: { loop: false, tracks: [{ name: 'a.mp3', url: 'file:///g/music/a.mp3' }, { name: 'b.ogg', url: 'file:///g/music/b.ogg' }] }, appearance: { background: 'file:///bg.png', logo: 'file:///l.png', opacity: 40 }, fullscreen: false
};
const calls = [];
const api = new Proxy({}, { get: (_, name) => {
  if (name === 'getConfig') return async () => config;
  if (['onMusicStop', 'onFullscreen'].includes(name)) return () => {};
  if (['memcard', 'appearance'].includes(name)) return new Proxy({}, { get: (_, n) => async (...a) => { calls.push(`${name}.${n}`); return { ok: true }; } });
  return async (...a) => { calls.push(String(name)); return { ok: true }; };
} });
const win = { launcher: api, confirm: () => true, addEventListener() {} };
const ctx = vm.createContext({ window: win, document: doc, navigator: { getGamepads: () => [{ index: 0, id: 'Pad', buttons: [{ pressed: true }, { pressed: false }], axes: [0, 0], mapping: 'standard' }] }, setInterval: () => 0, clearInterval() {}, setTimeout, clearTimeout, Audio: function () { this.pause = () => {}; this.play = () => Promise.resolve(); this.removeAttribute = () => {}; }, console, Option: global.Option });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8'), ctx);
setTimeout(() => {
  const groups = byId.groups;
  const fail = (m) => { console.error(m); process.exit(1); };
  const titles = groups.children.map(d => d.children[0].children[0].textContent);
  console.log('groups rendered:', titles.join(' | '));
  if (titles.length !== 14) fail('expected 14 groups, got ' + titles.length);
  for (const gone of ['Image Filtering', 'Effects']) if (titles.includes(gone)) fail('removed section still shown: ' + gone);
  if (!titles.includes('Post Processing')) fail('Post Processing section missing');
  const text = groups.textContent;
  for (const needle of ['Memory Card 1', 'Memory Card 2', 'Internal resolution', 'Infinite HP', 'Frame Interpolation', 'PGXP Precision', 'Configuration check', 'Background opacity', '2 tracks found',
    'Anti-aliasing', 'Player 1 controller', 'Use a controller', 'Controller button mapping', 'Keyboard bindings', 'Memory Card 2 · removed', 'Browse for BIOS', 'SCPH1001.BIN', 'Find game…']) {
    if (!text.includes(needle)) fail('missing in UI: ' + needle);
  }
  if (text.toLowerCase().includes('supersampl')) fail('supersample text still present');
  if (byId.railMark.children.length !== 1) fail('logo img not applied');

  const nodes = [];
  (function walk(n) { nodes.push(n); (n.children || []).forEach(walk); })(groups);
  const buttons = nodes.filter(n => n.tag === 'button').map(n => n.textContent);

  // ---- Hotkeys: press-a-key, no numbers ----
  for (const needle of ['Fast-forward (hold)', 'Fast-forward (toggle)', 'Save-state menu', 'Rewind', 'Volume Up', 'Tab (default)', 'F9 (default)', 'F5', 'Unbound', 'Default combo', 'Custom combo', 'Set controller shortcuts…', 'Fast-forward speed']) {
    if (!text.includes(needle) && !buttons.includes(needle)) fail('hotkeys: missing ' + needle);
  }
  if (buttons.filter(b => b === 'Listen').length < 5) fail('every keyboard shortcut needs a Listen button (got ' + buttons.filter(b => b === 'Listen').length + ' total)');
  const hk = groups.children.find(d => d.children[0].children[0].textContent === 'Hotkeys');
  const hkText = hk.textContent;
  if (/\b\d{3,}\b/.test(hkText)) fail('a button-combo number reached the Hotkeys screen: ' + hkText.match(/\b\d{3,}\b/));
  const hkInputs = []; (function walk(n) { if (n.tag === 'input' && n.attrs.type !== 'checkbox') hkInputs.push(n); (n.children || []).forEach(walk); })(hk);
  if (hkInputs.length) fail('Hotkeys must not have type-in boxes');
  const speed = []; (function walk(n) { if (n.tag === 'select' && n.attrs.id === 'ffspeed') speed.push(n); (n.children || []).forEach(walk); })(hk);
  if (!speed.length || speed[0].options.map(o => o.value).join() !== '2,3,4,5,6,7,8,9,10,11,12,13,14,15,16') fail('fast-forward speed must be a 2-16 drop-down');

  // ---- privacy: nothing path-like, no folder-revealing buttons ----
  if (/[A-Za-z]:[\\/]/.test(text.replace(/4:3/g, '')) || /\/Users\/|\/home\//.test(text) || /Launcher data|Memory-card folder|Run from/.test(text)) fail('path-like text on screen: ' + text.slice(0, 300));
  for (const b of buttons) if (/^(Show|Open music folder|Show last run log)$/.test(b)) fail('a folder-revealing button is still shown: ' + b);
  if (text.includes('state_1.pst') === false) fail('save state name should be listed');
  if (/saves\//.test(text)) fail('a save folder name is shown');
  console.log('UI smoke test passed');
}, 100);
