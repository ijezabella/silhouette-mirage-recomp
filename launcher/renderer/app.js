(function () {
  'use strict';
  const L = window.launcher;
  const $ = (id) => document.getElementById(id);
  let config = null;
  let toastTimer = null;
  const openGroups = new Set(['display']);

  /* ------------------------------------------------------------------ helpers */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'checked' || k === 'disabled' || k === 'value' || k === 'selected') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  }
  const note = (text, cls) => el('p', { class: 'note ' + (cls || ''), text });
  const btn = (text, onclick, cls, extra) => el('button', Object.assign({ type: 'button', class: 'btn rb ' + (cls || ''), onclick, text }, extra || {}));

  function toast(message) {
    const t = $('toast');
    t.textContent = message; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
  }
  const baseName = (p) => String(p || '').split(/[\\/]/).pop();
  const fmtSize = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1024).toFixed(1) + ' KB';

  async function refresh(keepScroll = true) {
    const panel = $('panel');
    const top = panel.scrollTop;
    try { config = await L.getConfig(); } catch (e) { toast('Could not read configuration: ' + e.message); return; }
    render();
    applyAppearance();
    if (keepScroll) panel.scrollTop = top;
    syncMusic();
  }
  async function guarded(promise, okMsg) {
    const r = await promise;
    if (r == null) return null; // cancelled dialog
    if (r === false || r.ok === false) { toast((r && r.error) || 'That did not work.'); return null; }
    if (okMsg) toast(okMsg);
    return r;
  }

  /* ----------------------------------------------------------------- appearance */
  function applyAppearance() {
    const a = config.appearance || {};
    $('bgImage').style.backgroundImage = a.background ? `url("${a.background}")` : 'none';
    document.body.classList.toggle('has-bg', !!a.background);
    const mark = $('railMark');
    mark.textContent = '';
    mark.classList.toggle('has-logo', !!a.logo);
    $('bgImage').style.opacity = String((a.opacity == null ? 60 : a.opacity) / 100);
    if (a.logo) mark.append(el('img', { src: a.logo, alt: 'Logo' }));
    else mark.textContent = 'SM';
  }

  /* ------------------------------------------------------------ generic controls */
  async function writeControl(ctl, value) {
    const r = await L.setSetting('settings', ctl.section, ctl.key, value, false);
    if (!r || r.ok === false) { toast((r && r.error) || 'Could not save setting.'); return false; }
    ctl.value = value;
    toast(`Saved ${ctl.section}.${ctl.key}`);
    return true;
  }

  function controlRow(ctl) {
    const id = 'c_' + ctl.id.replace(/[^\w]/g, '_');
    const wrap = el('div', { class: 'field' });
    const hint = ctl.note || (ctl.source === 'game' ? 'Using the game default. Saving writes your own override to settings.toml.' : '');
    if (ctl.type === 'bool') {
      const cb = el('input', { type: 'checkbox', id, checked: ctl.value === true, disabled: !!ctl.disabled });
      cb.addEventListener('change', async () => { if (!(await writeControl(ctl, cb.checked))) cb.checked = !cb.checked; });
      wrap.append(el('label', { class: 'check', for: id }, cb, el('span', { text: ctl.label })));
    } else if (ctl.type === 'select') {
      const sel = el('select', { id, disabled: !!ctl.disabled });
      ctl.choices.forEach(c => sel.add(new Option(c.label, String(c.value))));
      sel.value = String(ctl.value);
      const parse = (v) => (ctl.valueType === 'int' ? parseInt(v, 10) : v);
      sel.addEventListener('change', async () => { if (!(await writeControl(ctl, parse(sel.value)))) sel.value = String(ctl.value); });
      wrap.append(el('label', { for: id, text: ctl.label }), sel);
    } else {
      const isNum = ctl.type === 'int' || ctl.type === 'number';
      const inp = el('input', { id, type: isNum ? 'number' : 'text', value: String(ctl.value), disabled: !!ctl.disabled, step: ctl.type === 'int' ? '1' : (isNum ? 'any' : null) });
      inp.addEventListener('change', async () => {
        let v = inp.value;
        if (isNum) { v = ctl.type === 'int' ? parseInt(v, 10) : parseFloat(v); if (Number.isNaN(v)) { toast('Enter a number.'); inp.value = String(ctl.value); return; } }
        if (!(await writeControl(ctl, v))) inp.value = String(ctl.value);
      });
      wrap.append(el('label', { for: id, text: ctl.label }), inp);
    }
    if (hint) wrap.append(note(hint));
    return wrap;
  }

  /* ----------------------------------------------------------------------- mods */
  const findFeatures = () => (config && config.mods) || [];
  const featureState = (f) => config.modState[`${f.packageId}::${f.id}`] || { enabled: !!f.defaultEnabled, values: {} };
  function modGroup(f) {
    const s = f.packageId + ' ' + f.name;
    if (/pgxp/i.test(s)) return 'pgxp';
    if (/post[-_ ]?process/i.test(s)) return 'postprocessing';
    if (/interpol|dynamic[-_ ]?res|internal[-_ ]?res/i.test(s)) return 'rendering';
    if (/widescreen|presentation|aspect|hud/i.test(s)) return 'presentation';
    return 'mods';
  }
  async function updateFeature(feature, update) {
    const r = await L.saveMods([{ packageId: feature.packageId, id: feature.id, ...update }]);
    if (!r || !r.ok) { toast((r && r.error) || 'Could not save mod settings.'); return; }
    toast('Mod settings saved. They apply the next time the game starts.');
    await refresh();
  }
  function optionControl(host, feature, opt) {
    const state = featureState(feature);
    const current = state.values[opt.id] !== undefined ? state.values[opt.id] : opt.defaultValue;
    if (opt.choices && opt.choices.length) {
      const sel = el('select');
      opt.choices.forEach(c => sel.add(new Option(c.label, c.value)));
      if (![...sel.options].some(o => o.value === String(current))) sel.add(new Option(String(current), String(current)));
      sel.value = String(current);
      sel.addEventListener('change', () => updateFeature(feature, { option: opt.id, value: sel.value }));
      host.append(el('div', { class: 'mod-option' }, el('label', { text: opt.label }), sel));
    } else if (opt.type === 'boolean') {
      const cb = el('input', { type: 'checkbox', checked: current === true || String(current) === 'true' });
      cb.addEventListener('change', () => updateFeature(feature, { option: opt.id, value: String(cb.checked) }));
      host.append(el('label', { class: 'check' }, cb, el('span', { text: opt.label })));
    } else if (['integer', 'decimal', 'number'].includes(opt.type)) {
      const inp = el('input', { type: 'number', value: String(current), step: opt.type === 'integer' ? '1' : 'any' });
      inp.addEventListener('change', () => updateFeature(feature, { option: opt.id, value: inp.value }));
      host.append(el('div', { class: 'mod-option' }, el('label', { text: opt.label }), inp));
    }
  }
  function modRow(host, f) {
    const state = featureState(f);
    const cb = el('input', { type: 'checkbox', checked: !!state.enabled });
    cb.addEventListener('change', () => updateFeature(f, { enabled: cb.checked }));
    host.append(el('div', { class: 'mod-row' },
      el('div', { class: 'mod-copy' }, el('strong', { text: f.name }), el('span', { text: f.description || f.packageId })),
      el('label', { class: 'switch' }, cb, el('span', { class: 'switch-track' }))));
    (f.options || []).forEach(o => optionControl(host, f, o));
  }
  function internalResolution(host, f) {
    const opt = f.options.find(o => o.id === 'resolution');
    const choices = opt.choices.length ? opt.choices : [
      { value: 'default', label: 'Game default' }, { value: 'native', label: 'Native (1x)' },
      ...Array.from({ length: 32 }, (_, i) => ({ value: `${i + 1}x`, label: `${i + 1}x` })),
      { value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }, { value: '1440p', label: '1440p' },
      { value: '4k', label: '4K' }, { value: '5k', label: '5K' }, { value: '8k', label: '8K' },
      { value: 'display', label: 'Match display' }, { value: 'auto', label: 'Auto' }];
    const sel = el('select');
    choices.forEach(c => sel.add(new Option(c.label, c.value)));
    const cur = featureState(f).values.resolution || opt.defaultValue || '4x';
    if (![...sel.options].some(o => o.value === cur)) sel.add(new Option(cur, cur));
    sel.value = cur;
    sel.addEventListener('change', () => updateFeature(f, { enabled: true, option: 'resolution', value: sel.value }));
    host.append(el('div', { class: 'field' }, el('label', { text: 'Internal resolution' }), sel,
      note('Uses the framework’s Internal Resolution mod. Some choices may be limited by your graphics hardware.')));
    f.options.filter(o => o.id !== 'resolution').forEach(o => optionControl(host, f, o));
  }

  /* -------------------------------------------------------------- group bodies */
  const EMPTY_HINT = 'Nothing for this section was found in the game’s configuration yet. Settings appear here once the game has written its settings.toml, or if its game.toml defines them (see Game Executable → Configuration check).';

  function standardGroup(id) {
    return (body) => {
      const controls = (config.controls || []).filter(c => c.group === id);
      const features = findFeatures().filter(f => modGroup(f) === id);
      controls.forEach(c => body.append(controlRow(c)));
      features.forEach(f => {
        if (f.packageId === 'psx.enhancement.internal-resolution' && f.options.some(o => o.id === 'resolution')) internalResolution(body, f);
        else { const host = el('div', { class: 'mod-inline' }); modRow(host, f); body.append(host); }
      });
      if (!controls.length && !features.length) body.append(note(EMPTY_HINT, 'empty'));
      if (id === 'display') body.append(note('In the game, fullscreen covers the taskbar (default shortcut F11 or Alt+Enter, Cmd+F on macOS).'));
    };
  }

  function biosBody(body) {
    const list = config.biosFiles || [];
    body.append(el('div', { class: 'field' },
      el('label', { text: 'Selected BIOS' }),
      el('div', { class: 'path', text: config.biosName || 'Bundled OpenBIOS (default)' })));
    if (list.length) {
      const sel = el('select', { 'aria-label': 'BIOS files in the bios folder', disabled: !config.hasExe });
      sel.add(new Option('Choose from the bios folder…', ''));
      list.forEach(b => sel.add(new Option(b.name, b.name)));
      sel.addEventListener('change', async () => { if (sel.value && await guarded(L.useBios(sel.value), 'BIOS selection saved.')) refresh(); });
      body.append(el('div', { class: 'field' }, sel));
    }
    body.append(el('div', { class: 'btnrow' },
      btn('Browse for BIOS…', async () => { if (await guarded(L.pickBios(), 'BIOS selection saved.')) refresh(); }, '', { disabled: !config.hasExe }),
      btn('Use bundled OpenBIOS', async () => { if (await guarded(L.clearBios(), 'Using bundled OpenBIOS.')) refresh(); }, 'subtle', { disabled: !config.hasExe || !config.biosName })));
    body.append(note('OpenBIOS works out of the box. A retail BIOS must be the exact image the build was made for. Save states are BIOS-specific; memory-card saves are shared.'));
  }

  function modsBody(body) {
    const features = findFeatures().filter(f => modGroup(f) === 'mods');
    body.append(note('Toggle available features. Changes take effect the next time you launch the game.'));
    if (!features.length) {
      body.append(note(config.modsError || 'No other mod or cheat packages were found beside the game executable. Check that the build includes its mods/bundled folder.', 'empty'));
      return;
    }
    const list = el('div', { class: 'mods-list' });
    features.forEach(f => modRow(list, f));
    body.append(list);
  }

  const KEY_NAMES = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', NumpadEnter: 'Keypad Enter', Space: 'Space', Tab: 'Tab', Backspace: 'Backspace',
    ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt',
    NumpadAdd: 'Keypad +', NumpadSubtract: 'Keypad -', NumpadMultiply: 'Keypad *', NumpadDivide: 'Keypad /', NumpadDecimal: 'Keypad .', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', CapsLock: 'CapsLock' };
  function sdlKeyName(e) {
    const c = e.code;
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit\d$/.test(c)) return c.slice(5);
    if (/^F\d{1,2}$/.test(c)) return c;
    if (/^Numpad\d$/.test(c)) return 'Keypad ' + c.slice(6);
    return KEY_NAMES[c] || '';
  }
  // Wait for the next key press (Esc cancels) and hand back its SDL name.
  function listenKey(done) {
    toast('Press the key you want to use… (Esc to cancel)');
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      document.removeEventListener('keydown', onKey, true);
      if (e.key === 'Escape') { toast('Cancelled.'); return; }
      const name = sdlKeyName(e);
      if (!name) { toast('That key cannot be used here.'); return; }
      done(name);
    };
    document.addEventListener('keydown', onKey, true);
  }
  const SDL_BUTTONS = ['a', 'b', 'x', 'y', 'leftshoulder', 'rightshoulder', 'lefttrigger', 'righttrigger', 'back', 'start', 'leftstick', 'rightstick', 'dpup', 'dpdown', 'dpleft', 'dpright', 'guide'];
  const SDL_AXES = ['leftx', 'lefty', 'rightx', 'righty'];
  // Wait for a button/stick movement on a standard controller and hand back its SDL name.
  function listenPad(done) {
    const list = pads();
    if (!list.length) { toast('No controller detected. Connect one and press a button on it first.'); return; }
    if (!list.some(g => g.mapping === 'standard')) { toast('This controller is not reported as a standard gamepad. Pick the button from the list instead.'); return; }
    toast('Press a button or move a stick on your controller… (8 seconds)');
    const t0 = Date.now();
    const base = list.map(g => ({ b: g.buttons.map(b => b.pressed) }));
    const tick = () => {
      if (Date.now() - t0 > 8000) { toast('Timed out.'); return; }
      const now = pads();
      for (let i = 0; i < now.length; i++) {
        const g = now[i]; if (g.mapping !== 'standard') continue;
        for (let b = 0; b < SDL_BUTTONS.length; b++) if (g.buttons[b] && g.buttons[b].pressed && !(base[i] && base[i].b[b])) return done(SDL_BUTTONS[b]);
        for (let a = 0; a < SDL_AXES.length; a++) if (Math.abs(g.axes[a]) > 0.7) return done(SDL_AXES[a] + (g.axes[a] < 0 ? '-' : '+'));
      }
      setTimeout(tick, 50);
    };
    tick();
  }

  async function setKeyboardHotkey(key, value) {
    const r = await L.setSetting('ini', 'KeyMap', key, value, true);   // INI value: written as-is
    if (!r || r.ok === false) { toast((r && r.error) || 'Could not save.'); return false; }
    return true;
  }
  async function resetSetting(file, section, key) {
    const r = await L.removeSetting(file, section, key);
    if (!r || r.ok === false) { toast((r && r.error) || 'Could not reset.'); return false; }
    return true;
  }
  const padStateText = { default: 'Default combo', custom: 'Custom combo', off: 'Unbound' };

  function hotkeysBody(body) {
    const hk = config.hotkeys;
    if (!config.hasExe) { body.append(note('Game not found yet.', 'empty')); return; }

    body.append(el('div', { class: 'subhead', text: 'Keyboard' }));
    body.append(note('Press Listen, then the key you want. Changes apply the next time the game starts.'));
    hk.keyboard.forEach(k => {
      const unbound = k.value !== null && /^none$/i.test(k.value);
      const shown = k.value === null ? (k.default ? `${k.default} (default)` : 'Not set') : (unbound ? 'Unbound' : k.value);
      body.append(el('div', { class: 'mod-option hk' }, el('label', { text: k.label }),
        el('div', { class: 'hk-edit' }, el('span', { class: 'hk-value', text: shown }),
          btn('Listen', () => listenKey(async (name) => { if (await setKeyboardHotkey(k.key, name)) { toast(`${k.label}: ${name}`); refresh(); } }), 'subtle'),
          btn('Unbind', async () => { if (await setKeyboardHotkey(k.key, 'None')) { toast(`${k.label} unbound.`); refresh(); } }, 'subtle', { disabled: unbound }),
          btn('Reset', async () => { if (await resetSetting('ini', 'KeyMap', k.key)) { toast(`${k.label} reset to the default.`); refresh(); } }, 'subtle', { disabled: k.value === null }))));
    });

    body.append(el('div', { class: 'subhead', text: 'Controller' }));
    body.append(note('Controller shortcuts are button combinations. Record them in the game’s own shortcut editor (Controller → Host Shortcuts): press the button below, set them there, then close the game window.'));
    body.append(el('div', { class: 'btnrow' }, btn('Set controller shortcuts…', async () => { const r = await guarded(L.openOwnLauncher(), 'The game’s own launcher is open. Set your shortcuts there.'); if (r) { /* music stopped by the main process */ } }, '', { disabled: !config.hasExe })));
    hk.pad.forEach(p => {
      body.append(el('div', { class: 'mod-option hk' }, el('label', { text: p.label }),
        el('div', { class: 'hk-edit' }, el('span', { class: 'hk-value', text: padStateText[p.state] }),
          btn('Unbind', async () => { const r = await L.setSetting('settings', 'hotkeys', p.key, 0, false); if (r && r.ok !== false) { toast(`${p.label} unbound.`); refresh(); } else toast((r && r.error) || 'Could not save.'); }, 'subtle', { disabled: p.state === 'off' }),
          btn('Reset', async () => { if (await resetSetting('settings', 'hotkeys', p.key)) { toast(`${p.label} reset to the default combo.`); refresh(); } }, 'subtle', { disabled: p.state === 'default' }))));
    });

    const o = hk.options;
    if (o.speed || o.mode) body.append(el('div', { class: 'subhead', text: 'Fast-forward' }));
    if (o.speed) {
      const [lo, hi] = hk.speedRange; const cur = Number(o.speed.value);
      const sel = el('select', { id: 'ffspeed' });
      const vals = []; for (let n = lo; n <= hi; n++) vals.push(n); if (!vals.includes(cur)) vals.push(cur);
      vals.sort((a, b) => a - b).forEach(n => sel.add(new Option(`${n}x`, String(n))));
      sel.value = String(cur);
      sel.addEventListener('change', async () => { const r = await L.setSetting('settings', 'hotkeys', 'fast_forward_speed', Number(sel.value), false); if (!r || r.ok === false) { toast((r && r.error) || 'Could not save.'); sel.value = String(cur); } else toast(`Fast-forward speed ${sel.value}x.`); });
      body.append(el('div', { class: 'field' }, el('label', { for: 'ffspeed', text: 'Fast-forward speed' }), sel));
    }
    if (o.mode) {
      const cur = String(o.mode.value);
      const sel = el('select', { id: 'ffmode' });
      const vals = hk.modes.slice(); if (!vals.includes(cur)) vals.push(cur);
      vals.forEach(v => sel.add(new Option(v[0].toUpperCase() + v.slice(1), v)));
      sel.value = cur;
      sel.addEventListener('change', async () => { const r = await L.setSetting('settings', 'hotkeys', 'fast_forward_mode', sel.value, false); if (!r || r.ok === false) { toast((r && r.error) || 'Could not save.'); sel.value = cur; } else toast(`Fast-forward: ${sel.value}.`); });
      body.append(el('div', { class: 'field' }, el('label', { for: 'ffmode', text: 'Fast-forward mode' }), sel));
    }
  }

  /* ------------------------------------------------------------------ controller */
  const PAD_NAMES = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3', 'D-Pad Up', 'D-Pad Down', 'D-Pad Left', 'D-Pad Right', 'Home'];
  const PSX_LABELS = { up: 'D-Pad Up', down: 'D-Pad Down', left: 'D-Pad Left', right: 'D-Pad Right', triangle: 'Triangle', circle: 'Circle', cross: 'Cross', square: 'Square', l1: 'L1', l2: 'L2', r1: 'R1', r2: 'R2', l3: 'L3', r3: 'R3', start: 'Start', select: 'Select',
    ls_up: 'Left stick up', ls_down: 'Left stick down', ls_left: 'Left stick left', ls_right: 'Left stick right', rs_up: 'Right stick up', rs_down: 'Right stick down', rs_left: 'Right stick left', rs_right: 'Right stick right' };
  const openSubs = new Set();
  let padTimer = null, padHost = null;
  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []);
  function paintPads() {
    if (!padHost || !padHost.isConnected) { clearInterval(padTimer); padTimer = null; return; }
    const list = pads();
    padHost.textContent = '';
    if (!list.length) { padHost.append(note('No controller detected. Connect one and press any button on it. (This launcher window must be focused.)', 'empty')); return; }
    list.forEach(gp => {
      const row = el('div', { class: 'pad' });
      row.append(el('div', { class: 'state-copy' }, el('strong', { text: `#${gp.index}  ${gp.id}` }),
        el('span', { text: `${gp.buttons.length} buttons · ${gp.axes.length} axes · ${gp.mapping || 'non-standard'} mapping` })));
      const grid = el('div', { class: 'padgrid' });
      gp.buttons.slice(0, PAD_NAMES.length).forEach((b, i) => grid.append(el('span', { class: 'padbtn' + (b.pressed ? ' on' : ''), text: gp.mapping === 'standard' ? PAD_NAMES[i] : `Btn ${i}` })));
      row.append(grid);
      padHost.append(row);
    });
  }
  function sub(title, id, fill) {
    const d = el('details', { class: 'subgrp' });
    if (openSubs.has(id)) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) openSubs.add(id); else openSubs.delete(id); });
    d.append(el('summary', { text: title }));
    const b = el('div', { class: 'subbody' }); fill(b); d.append(b);
    return d;
  }
  async function saveSetting(file, section, key, value, ok) {
    const r = await L.setSetting(file, section, key, value, false);
    if (!r || r.ok === false) { toast((r && r.error) || 'Could not save.'); return false; }
    toast(ok || 'Saved.'); return true;
  }
  function mappingRow(r, kind) {
    const isPad = kind === 'pad';
    const label = PSX_LABELS[r.key] || r.key;
    const save = async (v) => {
      const res = await (isPad ? L.setMapping(r.key, v) : L.setKey(r.key, v));
      if (!res || res.ok === false) { toast((res && res.error) || 'Could not save.'); return false; }
      r.value = v; toast(`${label} → ${v}`); return true;
    };
    const wrap = el('div', { class: 'mod-option hk' }, el('label', { text: label }));
    const edit = el('div', { class: 'hk-edit' });
    if (isPad) {
      const options = [...SDL_BUTTONS, ...SDL_AXES.flatMap(a => [a + '-', a + '+'])];
      if (!options.includes(r.value)) options.push(r.value);
      const sel = el('select');
      options.forEach(o => sel.add(new Option(o, o)));
      sel.value = r.value;
      sel.addEventListener('change', async () => { if (!(await save(sel.value))) sel.value = r.value; });
      edit.append(sel, btn('Listen', () => listenPad(async (name) => { if (await save(name)) { sel.value = name; if (![...sel.options].some(o => o.value === name)) sel.add(new Option(name, name)); sel.value = name; } }), 'subtle'));
    } else {
      const inp = el('input', { type: 'text', value: r.value, spellcheck: 'false' });
      inp.addEventListener('change', async () => { if (!(await save(inp.value))) inp.value = r.value; });
      edit.append(inp,
        btn('Listen', () => listenKey(async (name) => { if (await save(name)) inp.value = name; }), 'subtle'),
        btn('None', async () => { if (await save('None')) inp.value = 'None'; }, 'subtle'));
    }
    wrap.append(edit);
    return wrap;
  }
  function controllerBody(body) {
    const c = config.controller;
    body.append(note('Keyboard and controller input can both be active. Turn controller input off for keyboard only.'));
    if (!c.inputExists) body.append(note('input.ini was not found. Start the game once so it creates its input files, then press Reload settings.', 'empty'));

    const en = el('input', { type: 'checkbox', checked: c.enabled !== false, disabled: !c.inputExists });
    en.addEventListener('change', async () => { if (!(await saveSetting('input', 'controller', 'enabled', en.checked, en.checked ? 'Controller input on.' : 'Controller input off (keyboard only).'))) en.checked = !en.checked; });
    body.append(el('label', { class: 'check' }, en, el('span', { text: 'Use a controller (input.ini)' })));

    const devSel = el('select', { id: 'p1dev' });
    devSel.add(new Option('No controller chosen', ''));
    c.pads.forEach(p => devSel.add(new Option(p.name, p.guid)));
    if (c.device && !c.pads.some(p => p.guid === c.device)) devSel.add(new Option(`Saved controller (${c.device.slice(0, 8)}…)`, c.device));
    devSel.value = c.device;
    devSel.addEventListener('change', async () => { if (devSel.value && await saveSetting('settings', 'controller', 'p1_device', devSel.value, 'Controller selected.')) refresh(); else devSel.value = c.device; });
    body.append(el('div', { class: 'field' }, el('label', { for: 'p1dev', text: 'Player 1 controller' }), devSel,
      note(c.pads.length ? 'Controllers the game has seen before.' : 'No controllers recorded yet. Connect one and start the game once.')));

    const modeSel = el('select', { id: 'p1mode' });
    const modes = c.modes.slice(); if (c.mode && !modes.includes(c.mode)) modes.push(c.mode);
    modes.forEach(m => modeSel.add(new Option(m[0].toUpperCase() + m.slice(1), m)));
    modeSel.value = c.mode || modes[0];
    modeSel.addEventListener('change', async () => { if (!(await saveSetting('settings', 'controller', 'p1_mode', modeSel.value, 'Controller mode saved.'))) modeSel.value = c.mode; });
    body.append(el('div', { class: 'field' }, el('label', { for: 'p1mode', text: 'Controller mode' }), modeSel));

    body.append(el('div', { class: 'subhead', text: 'Connected controllers (live test)' }));
    padHost = el('div', { class: 'pads' });
    body.append(padHost);
    paintPads();
    clearInterval(padTimer); padTimer = setInterval(paintPads, 250);

    body.append(sub('Controller button mapping', 'padmap', (b) => {
      if (!c.mapping.length) { b.append(note('No mapping found in input.ini yet.', 'empty')); return; }
      b.append(note(c.deviceSection ? 'Changes apply to the default mapping and to your active controller’s own mapping.' : 'Changes apply to the default mapping.'));
      c.mapping.forEach(r => b.append(mappingRow(r, 'pad')));
    }));
    body.append(sub('Keyboard bindings', 'keymap', (b) => {
      if (!c.keyboard.length) { b.append(note('No keyboard bindings found in keybinds.ini yet.', 'empty')); return; }
      b.append(note('Player 1. Press Listen, then the key. “None” leaves an input unbound.'));
      c.keyboard.forEach(r => b.append(mappingRow(r, 'key')));
    }));
  }

  /* ---------------------------------------------------------------- memory cards */
  function slotCard(s) {
    const info = s.info;
    const files = config.memcard.files;
    const card = el('div', { class: 'slot' + (s.enabled ? '' : ' off') }, el('div', { class: 'slot-title', text: `Memory Card ${s.slot}${s.enabled ? '' : ' · removed'}` }));
    if (info && info.exists) {
      card.append(el('div', { class: 'slot-name', text: info.name }),
        el('div', { class: 'slot-meta', text: `${info.format} · ${fmtSize(info.size)}` }),
        el('div', { class: 'slot-meta', text: info.blocksUsed != null ? `${info.blocksUsed} of ${info.blocksTotal} blocks used` : 'Block usage unavailable' }),
        el('div', { class: 'slot-meta', text: `Modified ${new Date(info.modified).toLocaleString()}` }));
      if (!s.enabled) card.append(el('div', { class: 'slot-meta', text: 'Removed from the console. The file is kept. Browse or Replace to insert a card.' }));
    } else if (info) {
      card.append(el('div', { class: 'slot-name warn', text: info.name || 'Missing file' }), el('div', { class: 'slot-meta', text: 'The assigned file could not be found.' }));
    } else card.append(el('div', { class: 'slot-name dim', text: 'No card assigned' }));
    if (files.length) {
      const sel = el('select', { 'aria-label': `Cards available for slot ${s.slot}` });
      sel.add(new Option('Pick a card…', ''));
      files.forEach(f => sel.add(new Option(f.name, f.name)));
      sel.addEventListener('change', async () => { if (sel.value && await guarded(L.memcard.assign(s.slot, sel.value), `Memory Card ${s.slot} inserted.`)) refresh(); });
      card.append(sel);
    }
    card.append(el('div', { class: 'slot-actions' },
      btn('Browse…', async () => { if (await guarded(L.memcard.browse(s.slot), `Memory Card ${s.slot} inserted.`)) refresh(); }),
      btn(info && info.exists ? 'Replace…' : 'Import…', async () => {
        const r = await guarded(L.memcard.import(s.slot));
        if (r) { toast(r.backup ? 'Imported. The previous file was backed up.' : `Imported into Memory Card ${s.slot}.`); refresh(); }
      }),
      btn('Remove', async () => { if (await guarded(L.memcard.eject(s.slot), `Memory Card ${s.slot} removed. The file was not deleted.`)) refresh(); }, 'danger', { disabled: !s.enabled || !s.hasCard })));
    return card;
  }
  function memcardBody(body) {
    body.append(el('div', { class: 'slots' }, (config.memcard.slots || []).map(slotCard)));
    body.append(el('div', { class: 'btnrow' }, btn('Choose card folder…', async () => { if (await guarded(L.memcard.pickDir(), 'Memory-card folder saved. Existing files were not moved.')) refresh(); }, 'subtle', { disabled: !config.hasExe })));
    body.append(note('Removing a card only switches the slot off. Save files are never deleted by the launcher, and a backup copy is kept when an import would overwrite a file.'));
  }

  /* ------------------------------------------------------------------ save states */
  function statesBody(body) {
    const states = config.saves || [];
    body.append(el('div', { class: 'state-head' }, el('span', { text: states.length ? `${states.length} save state${states.length === 1 ? '' : 's'} found` : 'No save states found' }),
      btn('Refresh', async () => { await refresh(); toast('Save-state list refreshed.'); }, 'subtle')));
    const list = el('div', { class: 'states-list' });
    if (!states.length) list.append(note('No save states were found.', 'empty'));
    states.forEach(s => {
      list.append(el('div', { class: 'state-row' },
        el('div', { class: 'state-copy' }, el('strong', { text: s.name }), el('span', { text: `${(s.size / 1048576).toFixed(1)} MB · ${new Date(s.modified).toLocaleString()}` })),
        el('div', { class: 'state-actions' },
          btn('Delete', async () => {
            if (!window.confirm(`Permanently delete ${s.name}?`)) return;
            if (await guarded(L.deleteState(s.id), 'Save state deleted.')) refresh();
          }, 'danger'))));
    });
    body.append(list);
    const sc = (config.hotkeys.keyboard || []).filter(k => /state|rewind|turbo/i.test(k.key));
    body.append(el('div', { class: 'subhead', text: 'Shortcuts' }));
    body.append(el('div', { class: 'maptable' }, sc.map(k => el('span', { text: `${k.label}: ${k.value === null ? (k.default || 'default') : k.value}` }))));
    body.append(note('Saving and loading states is done in game with these keys (change them under Hotkeys). Fullscreen: F11 or Alt+Enter (Cmd+F on macOS). Save states are BIOS-specific.'));
  }

  /* ----------------------------------------------------------------------- music */
  function musicBody(body) {
    const n = config.music.tracks.length;
    if (n) body.append(note(`${n} track${n === 1 ? '' : 's'} found. They play in a random order while the launcher is open and stop when you press Play.`));
    else body.append(note('No music found. Add your own audio files to the music folder and they will play automatically.', 'empty'));
    body.append(note('The music folder is the “music” folder next to the launcher. MP3, OGG, WAV, FLAC, M4A and OPUS files are supported. Only use music you have the right to use.'));
  }

  /* ------------------------------------------------------------------- appearance */
  function appearanceBody(body) {
    const a = config.appearance;
    body.append(el('div', { class: 'field' }, el('label', { text: 'Background' }),
      el('div', { class: 'btnrow' }, btn('Choose image…', async () => { if (await guarded(L.appearance.pickBackground(), 'Background updated.')) refresh(); }),
        btn('Reset', async () => { await guarded(L.appearance.clearBackground(), 'Background reset.'); refresh(); }, 'subtle', { disabled: !a.background }))));
    const pct = el('span', { class: 'pct', text: `${a.opacity}%` });
    const slider = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(a.opacity), disabled: !a.background, 'aria-label': 'Background opacity' });
    slider.addEventListener('input', () => { pct.textContent = `${slider.value}%`; $('bgImage').style.opacity = String(slider.value / 100); });
    slider.addEventListener('change', async () => { const r = await L.appearance.setOpacity(Number(slider.value)); if (r && r.ok) a.opacity = r.value; else toast((r && r.error) || 'Could not save opacity.'); });
    body.append(el('div', { class: 'field' }, el('label', { text: 'Background opacity' }), el('div', { class: 'sliderrow' }, slider, pct),
      note(a.background ? 'Lower the opacity to make the background fainter.' : 'Choose a background image first.')));
    body.append(el('div', { class: 'field' }, el('label', { text: 'Top-left logo' }),
      el('div', { class: 'btnrow' }, btn('Choose image…', async () => { if (await guarded(L.appearance.pickLogo(), 'Logo updated.')) refresh(); }),
        btn('Reset to SM', async () => { await guarded(L.appearance.clearLogo(), 'Logo reset.'); refresh(); }, 'subtle', { disabled: !a.logo })),
      note('Square images with a transparent background work best. Your files are copied, so the originals can be moved or deleted.')));
    const cb = el('input', { type: 'checkbox', checked: !!config.fullscreen });
    cb.addEventListener('change', async () => { await L.setFullscreen(cb.checked); });
    body.append(el('label', { class: 'check' }, cb, el('span', { text: 'Launcher fullscreen (covers the taskbar, F11)' })));
  }

  /* ---------------------------------------------------------------- game executable */
  function gameBody(body) {
    const c = config.compat || { level: 'error', messages: [] };
    body.append(note(config.hasExe ? (config.detected === 'saved' ? 'Using the game you chose.' : 'Game found automatically.') : 'The launcher looks next to itself and in the folders above it. If the game is somewhere else, use Find game.'));
    body.append(el('div', { class: 'compat ' + c.level }, c.messages.map(m => el('div', { text: (c.level === 'ok' ? '✔ ' : c.level === 'warn' ? '⚠ ' : '✖ ') + m }))));
    body.append(el('div', { class: 'btnrow' },
      btn('Find game…', async () => { const r = await guarded(L.pickGame(), 'Game selected.'); if (r) refresh(); }),
      btn('Re-detect', async () => { await L.forgetGame(); await refresh(); toast(config.hasExe ? 'Game found.' : 'No game found automatically.'); }, 'subtle')));
    body.append(el('div', { class: 'subhead', text: 'Configuration check' }));
    const rep = config.report;
    body.append(el('div', { class: 'maptable' }, Object.entries(rep.files || {}).map(([f, ok]) => el('span', { class: ok ? 'ok' : 'miss', text: `${ok ? '✔' : '–'} ${f}` }))));
    body.append(el('div', { class: 'cfgrows' }, (rep.rows || []).map(r => el('div', { class: r.found ? 'ok' : 'miss' }, el('span', { text: r.found ? '✔' : '–' }), el('span', { text: r.label }), el('code', { text: r.where })))));
    body.append(note('✔ means the setting exists in the game’s files. “–” settings are created the first time you change them, or appear once the game has written them.'));
  }

  /* ------------------------------------------------------------------------ render */
  const GROUPS = [
    ['display', 'Display', standardGroup('display')],
    ['rendering', 'Rendering', standardGroup('rendering')],
    ['presentation', 'Presentation', standardGroup('presentation')],
    ['pgxp', 'PGXP', standardGroup('pgxp')],
    ['postprocessing', 'Post Processing', standardGroup('postprocessing')],
    ['bios', 'BIOS', biosBody],
    ['mods', 'Mods & Cheats', modsBody],
    ['hotkeys', 'Hotkeys', hotkeysBody],
    ['controller', 'Controller', controllerBody],
    ['memcard', 'Memory Cards', memcardBody],
    ['states', 'Save States', statesBody],
    ['music', 'Music', musicBody],
    ['appearance', 'Appearance', appearanceBody],
    ['game', 'Game Executable', gameBody]
  ];
  function render() {
    const host = $('groups');
    host.textContent = '';
    GROUPS.filter(([id]) => id !== 'postprocessing' || findFeatures().some(f => modGroup(f) === 'postprocessing')).forEach(([id, title, fill], i) => {
      const d = el('details', { class: 'grp', 'data-id': id });
      if (openGroups.has(id)) d.open = true;
      d.addEventListener('toggle', () => { if (d.open) openGroups.add(id); else openGroups.delete(id); });
      d.append(el('summary', {}, el('span', { text: title }), el('small', { text: String(i + 1).padStart(2, '0') })));
      const body = el('div', { class: 'grpbody' });
      try { fill(body); } catch (e) { body.append(note('This section could not be shown: ' + e.message, 'empty')); }
      d.append(body);
      host.append(d);
    });
  }

  /* ------------------------------------------------------------------------- music */
  let audio = null, playlistKey = '', queue = [], musicStopped = false;
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function nextTrack() {
    if (musicStopped) return;
    if (!queue.length) queue = shuffle(config.music.tracks);
    const t = queue.shift();
    if (!t) return;
    audio.loop = !!config.music.loop;
    audio.src = t.url;
    audio.play().catch(() => { if (!musicStopped) setTimeout(nextTrack, 500); });
  }
  function syncMusic() {
    const tracks = (config.music && config.music.tracks) || [];
    const key = tracks.map(t => t.url).join('|');
    if (musicStopped || key === playlistKey) return;
    playlistKey = key;
    if (audio) { audio.pause(); audio.removeAttribute('src'); }
    if (!tracks.length) return;
    audio = audio || new Audio();
    audio.onended = nextTrack; audio.onerror = () => setTimeout(nextTrack, 300);
    queue = [];
    nextTrack();
  }
  function stopMusic() {
    musicStopped = true;
    if (audio) { audio.onended = null; audio.onerror = null; audio.pause(); audio.removeAttribute('src'); audio.load(); }
  }
  function resumeMusic() { musicStopped = false; playlistKey = ''; syncMusic(); }

  /* ----------------------------------------------------------------------- wiring */
  $('play').addEventListener('click', async () => {
    stopMusic();
    const r = await L.launch();
    if (!r || !r.ok) { toast((r && r.error) || 'Could not start the game.'); resumeMusic(); }
    else toast('Silhouette Mirage launched.');
  });
  L.onMusicStop(stopMusic);
  L.onGameClosed(() => { resumeMusic(); refresh(); });
  L.onFullscreen(on => { if (config) config.fullscreen = on; document.body.classList.toggle('is-fullscreen', on); });
  $('refreshAll').addEventListener('click', () => refresh());
  $('aboutBtn').addEventListener('click', () => { $('aboutModal').hidden = false; });
  $('aboutClose').addEventListener('click', () => { $('aboutModal').hidden = true; });
  $('aboutModal').addEventListener('click', e => { if (e.target === $('aboutModal')) $('aboutModal').hidden = true; });
  $('exit').addEventListener('click', () => L.close());
  $('wMin').addEventListener('click', () => L.minimize());
  $('wMax').addEventListener('click', () => L.maximize());
  $('wClose').addEventListener('click', () => L.close());
  $('wFull').addEventListener('click', () => L.setFullscreen());
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') $('aboutModal').hidden = true;
    if (e.key === 'F11') { e.preventDefault(); L.setFullscreen(); }
  });
  // Safety net: if the first track was held back by the autoplay policy, start on first interaction.
  document.addEventListener('pointerdown', () => { if (audio && audio.paused && !musicStopped && audio.src) audio.play().catch(() => {}); });

  refresh(false);
})();
