'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('../config-map');
const { parseToml, setTomlValue, removeTomlKey } = require('./toml');

const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const lc = (s) => String(s).toLowerCase();
const hidden = new Set(cfg.hiddenKeys.map(lc));
const isHiddenName = (name) => cfg.hiddenControlPatterns.some(re => re.test(name));
const INI_FILES = new Set(['ini', 'input', 'keybinds']); // plain INI: no quoting, no inline comments

function load(exe) {
  const dir = exe ? path.dirname(exe) : '';
  const files = {
    settings: path.join(dir, 'settings.toml'), game: path.join(dir, 'game.toml'),
    ini: path.join(dir, 'config.ini'), input: path.join(dir, 'input.ini'), keybinds: path.join(dir, 'keybinds.ini'),
    bios: path.join(dir, cfg.bios.file)
  };
  const text = {}; for (const k of Object.keys(files)) text[k] = readText(files[k]);
  return {
    dir, files, text,
    settings: parseToml(text.settings), game: parseToml(text.game),
    ini: parseToml(text.ini, { ini: true }), input: parseToml(text.input, { ini: true }), keybinds: parseToml(text.keybinds, { ini: true })
  };
}

const has = (o, s, k) => !!(o[s] && Object.prototype.hasOwnProperty.call(o[s], k));
function effective(c, section, key) {
  if (has(c.settings, section, key)) return { value: c.settings[section][key], source: 'settings' };
  if (has(c.game, section, key)) return { value: c.game[section][key], source: 'game' };
  return { value: undefined, source: '' };
}
const isScalar = (v) => v !== undefined && !(typeof v === 'string' && /^\s*[\[{]/.test(v));
const humanize = (k) => k.replace(/[_-]+/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
function typeOf(v) {
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'number';
  return 'text';
}
function groupFor(name) {
  for (const [g, re] of cfg.groupRules) if (re.test(name)) return g;
  return cfg.fallbackGroup;
}

/* ------------------------------------------------------------------ video / display controls */
function buildControls(c) {
  const controls = [];
  const seen = new Set();
  const offerVulkan = (has(c.game, 'video', 'offer_vulkan') && c.game.video.offer_vulkan === true) || (has(c.settings, 'video', 'offer_vulkan') && c.settings.video.offer_vulkan === true);

  for (const d of cfg.documented) {
    const id = `${d.section}.${d.key}`;
    if (hidden.has(lc(id)) || isHiddenName(d.key)) continue;
    seen.add(id);
    const cur = effective(c, d.section, d.key);
    const ctl = { id, group: d.group, label: d.label, section: d.section, key: d.key, type: d.type, source: cur.source, documented: true, note: d.note || '', valueType: d.valueType || '' };
    const value = cur.value !== undefined ? cur.value : d.default;
    if (d.type === 'select') {
      const choices = d.choices.map(([v, l]) => ({ value: v, label: l }));
      if (d.vulkanKey && offerVulkan) choices.push({ value: 'vulkan', label: 'Vulkan' });
      if (!choices.some(x => x.value === value)) choices.push({ value, label: `Custom (${value})` });
      ctl.choices = choices;
    }
    ctl.value = value;
    controls.push(ctl);
  }

  for (const section of cfg.discoverSections) {
    const keys = new Set([...Object.keys(c.settings[section] || {}), ...Object.keys(c.game[section] || {})]);
    for (const key of keys) {
      const id = `${section}.${key}`;
      if (seen.has(id) || hidden.has(lc(id)) || isHiddenName(key) || /^offer_/i.test(key)) continue;
      const cur = effective(c, section, key);
      if (!isScalar(cur.value)) continue;
      seen.add(id);
      controls.push({ id, group: groupFor(key), label: humanize(key), section, key, type: typeOf(cur.value), value: cur.value, source: cur.source, discovered: true });
    }
  }
  return controls;
}

/* ---------------------------------------------------------------------------------- hotkeys */
const camelWords = (k) => k.replace(/([a-z])([A-Z])/g, '$1 $2');
function buildHotkeys(c) {
  const km = c.ini.KeyMap || {};
  const known = new Set(cfg.hotkeys.keyboard.map(k => k.key));
  const keyboard = cfg.hotkeys.keyboard.map(d => ({
    key: d.key, label: d.label, default: d.default,
    value: has(c.ini, 'KeyMap', d.key) ? String(km[d.key]).trim() : null     // null = not in the file = the built-in default
  }));
  for (const [k, v] of Object.entries(km)) if (!known.has(k)) keyboard.push({ key: k, label: camelWords(k), default: '', value: String(v).trim() });

  const pad = cfg.hotkeys.pad.map(d => {
    const own = has(c.settings, 'hotkeys', d.key) ? c.settings.hotkeys[d.key] : undefined;
    const state = own === undefined ? 'default' : (own === 0 || own === '0' ? 'off' : 'custom');
    return { key: d.key, label: d.label, state };
  });
  const opt = (key) => { const cur = effective(c, 'hotkeys', key); return cur.value === undefined ? null : { key, value: cur.value }; };
  return { keyboard, pad, options: { speed: opt('fast_forward_speed'), mode: opt('fast_forward_mode') },
    speedRange: cfg.hotkeys.speedRange, modes: cfg.hotkeys.modes };
}

/* ------------------------------------------------------------------------------- controller */
function buildController(c) {
  const enabled = c.input.controller ? c.input.controller.enabled : undefined;
  const pads = Object.entries(c.input.gamepads || {}).map(([guid, name]) => ({ guid, name: String(name) }));
  const device = effective(c, 'controller', 'p1_device').value;
  const mode = effective(c, 'controller', 'p1_mode').value;
  const deviceSection = typeof device === 'string' && c.input[`mapping.${device}`] ? `mapping.${device}` : '';
  const rows = (tree, section) => Object.entries(tree[section] || {}).filter(([, v]) => isScalar(v)).map(([key, value]) => ({ key, value: String(value) }));
  return {
    inputExists: isFile(c.files.input), keybindsExists: isFile(c.files.keybinds),
    enabled: typeof enabled === 'boolean' ? enabled : undefined,
    device: typeof device === 'string' ? device : '', mode: typeof mode === 'string' ? mode : '',
    modes: cfg.input.padMode, pads,
    mapping: rows(c.input, 'mapping'), deviceSection,
    keyboard: rows(c.keybinds, 'player1')
  };
}

/* ------------------------------------------------------------------------------ BIOS file */
function readBios(c) {
  const line = c.text.bios.split(/\r?\n/).map(x => x.trim()).find(Boolean);
  return line || '';
}

/* ------------------------------------------------------------------------- write control */
function allowedWrites(c, ctl, hot, pad) {
  const set = new Set();
  for (const x of ctl) set.add(`settings:${x.section}.${x.key}`);
  for (const x of hot.keyboard) set.add(`ini:KeyMap.${x.key}`);
  for (const x of hot.pad) set.add(`settings:hotkeys.${x.key}`);
  set.add('settings:hotkeys.fast_forward_speed'); set.add('settings:hotkeys.fast_forward_mode');
  set.add('settings:controller.p1_device'); set.add('settings:controller.p1_mode');
  set.add('input:controller.enabled');
  for (const r of pad.mapping) { set.add(`input:mapping.${r.key}`); if (pad.deviceSection) set.add(`input:${pad.deviceSection}.${r.key}`); }
  for (const r of pad.keyboard) set.add(`keybinds:player1.${r.key}`);
  const m = cfg.memcard;
  set.add(`settings:${m.dirSection}.${m.dirKey}`);
  for (const s of m.slots) { set.add(`settings:${s.section}.${s.pathKey}`); set.add(`settings:${s.section}.${s.enableKey}`); }
  return set;
}

function writeKey(c, file, section, key, value, raw) {
  const target = c.files[file];
  if (!target || !['settings', 'ini', 'input', 'keybinds'].includes(file)) throw new Error(`Unknown config file "${file}".`);
  const ini = INI_FILES.has(file);
  if (file === 'ini' && !isFile(target)) { fs.writeFileSync(target, '', 'utf8'); c.text.ini = ''; }
  if (ini && file !== 'ini' && !isFile(target)) throw new Error(`${path.basename(target)} does not exist yet. Start the game once to create it.`);
  const next = setTomlValue(c.text[file], section, key, value, { raw: raw || ini, ini });
  fs.writeFileSync(target, next, 'utf8');
  c.text[file] = next;
  return target;
}

// Delete a key so the game falls back to its built-in default.
function removeKey(c, file, section, key) {
  const target = c.files[file];
  if (!target || !isFile(target)) return false;
  const next = removeTomlKey(c.text[file], section, key);
  if (next === c.text[file]) return false;
  fs.writeFileSync(target, next, 'utf8'); c.text[file] = next;
  return true;
}

function writeBios(c, value) {
  fs.writeFileSync(c.files.bios, value ? `${value}\n` : '\n', 'utf8');
  c.text.bios = value ? `${value}\n` : '\n';
  return c.files.bios;
}

/* ------------------------------------------------------------------ configuration check */
function configReport(c) {
  const rows = [];
  const add = (label, found, where) => rows.push({ label, found, where });
  const inSettings = (s, k) => has(c.settings, s, k) || has(c.game, s, k);
  for (const d of cfg.documented) add(d.label, inSettings(d.section, d.key), `[${d.section}] ${d.key}`);
  add('Controller device', inSettings('controller', 'p1_device'), '[controller] p1_device');
  add('Controller mode', inSettings('controller', 'p1_mode'), '[controller] p1_mode');
  add('Controller input on/off', has(c.input, 'controller', 'enabled'), 'input.ini [controller] enabled');
  add('Keyboard bindings', !!c.keybinds.player1, 'keybinds.ini [player1]');
  add('Memory-card folder', inSettings(cfg.memcard.dirSection, cfg.memcard.dirKey), `[${cfg.memcard.dirSection}] ${cfg.memcard.dirKey}`);
  cfg.memcard.slots.forEach((s, i) => add(`Memory Card ${i + 1}`, inSettings(s.section, s.pathKey), `[${s.section}] ${s.pathKey}`));
  return { rows, files: { 'settings.toml': isFile(c.files.settings), 'game.toml': isFile(c.files.game), 'input.ini': isFile(c.files.input), 'keybinds.ini': isFile(c.files.keybinds), 'config.ini': isFile(c.files.ini), 'bios.cfg': isFile(c.files.bios) } };
}

module.exports = { load, effective, buildControls, buildHotkeys, buildController, readBios, writeBios, allowedWrites, writeKey, removeKey, configReport, humanize };
