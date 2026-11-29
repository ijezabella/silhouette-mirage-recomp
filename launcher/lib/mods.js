'use strict';
// Mod catalog + mods/state.toml handling. Logic carried over unchanged from the
// original launcher so existing mod behaviour is preserved.
const fs = require('fs');
const path = require('path');
const exists = (p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return !!p && fs.statSync(p).isDirectory(); } catch { return false; } };
const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

function quoteToml(v) { return JSON.stringify(String(v)); }
function parseManifest(file) {
  const text = readText(file);
  const topId = /^\s*id\s*=\s*"([^"]+)"/m.exec(text);
  const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(text);
  const features = [];
  const chunks = text.split(/(?=^\s*\[\[feature\]\]\s*$)/m).slice(1);
  for (const chunk of chunks) {
    const first = chunk.replace(/^\s*\[\[feature\]\]\s*/, '').split(/^\s*\[\[/m)[0];
    const get = (key) => {
      const m = new RegExp(`^\\s*${key}\\s*=\\s*(?:"([^"]*)"|(true|false))`, 'm').exec(first);
      return m ? (m[1] !== undefined ? m[1] : m[2] === 'true') : undefined;
    };
    const id = get('id');
    if (!id) continue;
    features.push({
      id, name: get('name') || id, description: get('description') || '',
      defaultEnabled: get('default_enabled') === true,
      options: []
    });
  }
  // Parse [[option]] blocks and attach options to their owning feature.
  const optionChunks = text.split(/(?=^\s*\[\[option\]\]\s*$)/m).slice(1);
  for (const chunk of optionChunks) {
    const first = chunk.replace(/^\s*\[\[option\]\]\s*/, '').split(/^\s*\[\[/m)[0];
    const get = (key) => {
      const m = new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm').exec(first);
      return m ? m[1] : '';
    };
    const featureId = get('feature'), id = get('id');
    const owner = features.find(f => f.id === featureId);
    if (!owner || !id) continue;
    const type = get('type');
    const defMatch = /^\s*default\s*=\s*(?:"([^"]*)"|(-?\d+(?:\.\d+)?|true|false))/m.exec(first);
    const defaultValue = defMatch ? (defMatch[1] !== undefined ? defMatch[1] : defMatch[2]) : '';
    const choices = [];
    const choiceChunks = chunk.split(/(?=^\s*\[\[option\.choice\]\]\s*$)/m).slice(1);
    for (const c of choiceChunks) {
      const value = /^\s*value\s*=\s*"([^"]+)"/m.exec(c);
      const label = /^\s*label\s*=\s*"([^"]+)"/m.exec(c);
      if (value) choices.push({ value: value[1], label: label ? label[1] : value[1] });
    }
    owner.options.push({ id, label: get('label') || id, type, defaultValue, choices });
  }
  return { id: topId ? topId[1] : path.basename(path.dirname(file)), version: version ? version[1] : '1.0.0', features };
}
function scanModCatalog(exe) {
  if (!exists(exe)) return { features: [], error: 'Choose the game executable to inspect its mod catalog.' };
  const root = path.join(path.dirname(exe), 'mods');
  const catalog = new Map();
  for (const folder of ['bundled', 'installed', 'packages']) {
    const base = path.join(root, folder);
    if (!isDir(base)) continue;
    for (const pkgDir of fs.readdirSync(base, { withFileTypes: true })) {
      if (!pkgDir.isDirectory()) continue;
      const pkgRoot = path.join(base, pkgDir.name);
      let manifest = '';
      const direct = path.join(pkgRoot, 'manifest.toml');
      if (exists(direct)) manifest = direct;
      else {
        for (const ver of fs.readdirSync(pkgRoot, { withFileTypes: true })) {
          const candidate = path.join(pkgRoot, ver.name, 'manifest.toml');
          if (ver.isDirectory() && exists(candidate)) { manifest = candidate; break; }
        }
      }
      if (!manifest) continue;
      try { const p = parseManifest(manifest); p.root = folder; catalog.set(p.id, p); } catch {}
    }
  }
  const features = [];
  for (const p of catalog.values()) for (const f of p.features) {
    features.push({ packageId: p.id, version: p.version, root: p.root, ...f });
  }
  return { features, root };
}
function readModState(exe) {
  const file = exe ? path.join(path.dirname(exe), 'mods', 'state.toml') : '';
  const text = readText(file);
  const state = { __packages: {} };
  const packageChunks = text.split(/(?=^\s*\[\[package\]\]\s*$)/m).slice(1);
  for (const chunk of packageChunks) {
    const block = chunk.replace(/^\s*\[\[package\]\]\s*/, '').split(/^\s*\[\[/m)[0];
    const id = /^\s*id\s*=\s*"([^"]+)"/m.exec(block);
    const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(block);
    if (id) state.__packages[id[1]] = version ? version[1] : '1.0.0';
  }
  const chunks = text.split(/(?=^\s*\[\[feature\]\]\s*$)/m).slice(1);
  for (const chunk of chunks) {
    const block = chunk.replace(/^\s*\[\[feature\]\]\s*/, '').split(/^\s*\[\[/m)[0];
    const pkg = /^\s*package_id\s*=\s*"([^"]+)"/m.exec(block);
    const id = /^\s*id\s*=\s*"([^"]+)"/m.exec(block);
    const enabled = /^\s*enabled\s*=\s*(true|false)/m.exec(block);
    if (!pkg || !id) continue;
    state[`${pkg[1]}::${id[1]}`] = { enabled: enabled ? enabled[1] === 'true' : true, values: {} };
    const values = /^\s*\[feature\.values\]\s*([\s\S]*?)(?=^\s*\[|^\s*\[\[|$)/m.exec(chunk);
    if (values) {
      for (const line of values[1].split(/\r?\n/)) {
        const m = /^\s*([A-Za-z0-9_.-]+)\s*=\s*(?:"([^"]*)"|([^#]+))/.exec(line);
        if (m) state[`${pkg[1]}::${id[1]}`].values[m[1]] = m[2] !== undefined ? m[2] : m[3].trim();
      }
    }
  }
  return state;
}
function writeModState(exe, catalog, state) {
  const root = path.join(path.dirname(exe), 'mods');
  ensureDir(root);
  const packageMap = new Map(Object.entries(state.__packages || {}));
  for (const f of catalog.features) packageMap.set(f.packageId, f.version);
  const lines = ['format_version = 2', ''];
  for (const [id, version] of packageMap) lines.push('[[package]]', `id = ${quoteToml(id)}`, `version = ${quoteToml(version)}`, '');
  const known = new Set();
  const appendFeature = (packageId, id, fallback, version) => {
    const key = `${packageId}::${id}`;
    known.add(key);
    const s = state[key] || fallback || { enabled: false, values: {} };
    lines.push('[[feature]]', `package_id = ${quoteToml(packageId)}`, `id = ${quoteToml(id)}`, `enabled = ${s.enabled ? 'true' : 'false'}`);
    const values = Object.assign({}, s.values || {});
    if (fallback && fallback.options) {
      for (const opt of fallback.options) if (values[opt.id] === undefined && opt.defaultValue !== '') values[opt.id] = opt.defaultValue;
    }
    if (Object.keys(values).length) {
      lines.push('', '[feature.values]');
      for (const [k, v] of Object.entries(values)) {
        const val = (v === 'true' || v === 'false' || /^-?\d+(\.\d+)?$/.test(String(v))) ? String(v) : quoteToml(v);
        lines.push(`${k} = ${val}`);
      }
    }
    lines.push('');
  };
  for (const f of catalog.features) {
    appendFeature(f.packageId, f.id, { enabled: f.defaultEnabled, values: {}, options: f.options }, f.version);
  }
  // Keep dormant selections for packages/features that are not in this build's catalog.
  for (const [key, value] of Object.entries(state)) {
    if (key === '__packages' || known.has(key) || !key.includes('::')) continue;
    const split = key.indexOf('::');
    appendFeature(key.slice(0, split), key.slice(split + 2), value, packageMap.get(key.slice(0, split)) || '1.0.0');
  }
  const file = path.join(root, 'state.toml');
  fs.writeFileSync(file, lines.join('\n'), 'utf8');
  return file;
}

module.exports = { parseManifest, scanModCatalog, readModState, writeModState };
