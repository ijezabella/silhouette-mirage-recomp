'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => (...a) => ipcRenderer.invoke(name, ...a);

contextBridge.exposeInMainWorld('launcher', {
  getConfig: call('config:get'),
  pickGame: call('game:pick'), forgetGame: call('game:forget'), launch: call('game:launch'),
  setSetting: call('settings:set'), removeSetting: call('settings:remove'), openOwnLauncher: call('game:openOwnLauncher'),
  pickBios: call('bios:pick'), useBios: call('bios:use'), clearBios: call('bios:clear'),
  setMapping: call('input:setMapping'), setKey: call('input:setKey'),
  memcard: {
    pickDir: call('memcard:pickDir'), browse: call('memcard:browse'), assign: call('memcard:assign'),
    import: call('memcard:import'), eject: call('memcard:eject')
  },
  saveMods: call('mods:save'),
  deleteState: call('states:delete'),
  appearance: {
    pickBackground: call('appearance:pickBackground'), clearBackground: call('appearance:clearBackground'),
    pickLogo: call('appearance:pickLogo'), clearLogo: call('appearance:clearLogo'),
    setOpacity: call('appearance:setOpacity')
  },
  minimize: call('window:minimize'), maximize: call('window:maximize'), close: call('window:close'),
  setFullscreen: call('window:fullscreen'),
  onMusicStop: (cb) => ipcRenderer.on('music:stop', () => cb()),
  onGameClosed: (cb) => ipcRenderer.on('game:closed', () => cb()),
  onFullscreen: (cb) => ipcRenderer.on('fullscreen:changed', (_e, v) => cb(v))
});
