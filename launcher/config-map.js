'use strict';
// Everything game- or runtime-specific lives here. Key names below were checked against a real
// Silhouette Mirage build (settings.toml, game.toml, input.ini, keybinds.ini, config.ini, bios.cfg).

module.exports = {
  // ---- Game identity / compatibility -------------------------------------
  game: {
    displayName: 'Silhouette Mirage',
    namePatterns: [/silhouette[\s_-]*mirage/i],
    supportedSerials: ['SLUS-00728'],            // Silhouette Mirage (USA), from game.toml [game] id
    exeNames: {
      win32: ['Silhouette_Mirage.exe', 'Silhouette Mirage.exe', 'Silhouette-Mirage.exe', 'psx-runtime.exe'],
      linux: ['Silhouette_Mirage', 'Silhouette Mirage', 'Silhouette-Mirage', 'psx-runtime'],
      darwin: ['Silhouette_Mirage.app', 'Silhouette Mirage.app', 'Silhouette_Mirage', 'Silhouette Mirage', 'psx-runtime']
    },
    versionFile: 'psx_game_version.txt'
  },

  // ---- Never shown --------------------------------------------------------
  hiddenKeys: [
    'video.supersampling', 'video.supersample',   // removed on request
    'video.geometry_correction',                  // documented by the framework as known-broken
    'video.window_width', 'video.window_height', 'video.window_scale',   // window size: not useful here
    'runtime.openbios', 'audio.buffer_ms', 'runtime.turbo_loads'
  ],
  hiddenControlPatterns: [/bezel/i, /anti[-_ ]?alias/i, /texture[-_ ]?filter/i],
  hiddenModPatterns: [/bezel/i],

  // ---- [video] keys, in the order they appear in the UI -------------------
  // `default` is only what is shown while the key is absent from settings.toml; nothing is written until you change it.
  documented: [
    { id: 'renderer', group: 'display', label: 'Renderer', section: 'video', key: 'renderer', type: 'select', default: 'opengl',
      choices: [['opengl', 'OpenGL'], ['software', 'Software']], vulkanKey: 'video.offer_vulkan' },
    { id: 'aspect', group: 'presentation', label: 'Aspect ratio', section: 'video', key: 'aspect_ratio', type: 'select', default: '4:3',
      choices: [['4:3', '4:3 (original)'], ['16:9', '16:9']] },
    { id: 'frame_interpolation', group: 'rendering', label: 'Frame interpolation', section: 'video', key: 'frame_interpolation', type: 'bool', default: false },
    { id: 'frame_interpolation_fps', group: 'rendering', label: 'Interpolation target FPS (0 = game default)', section: 'video', key: 'frame_interpolation_fps', type: 'int', default: 0 },
    { id: 'frame_generation', group: 'rendering', label: 'Frame generation', section: 'video', key: 'frame_generation', type: 'bool', default: false },
    { id: 'render_thread', group: 'rendering', label: 'Render thread', section: 'video', key: 'render_thread', type: 'bool', default: false },
    { id: 'present_thread', group: 'rendering', label: 'Present thread', section: 'video', key: 'present_thread', type: 'bool', default: false },
    { id: 'perspective', group: 'pgxp', label: 'Perspective-correct textures (PGXP)', section: 'video', key: 'perspective_texturing', type: 'bool', default: false }
  ],

  // Other [video]/[display]/[presentation] keys found in the files are listed too, filed by name:
  discoverSections: ['video', 'display', 'presentation'],
  groupRules: [
    ['pgxp',         /pgxp|perspective|vertex/i],
    ['rendering',    /interpol|dynamic_?res|internal_?res|frame|fps|thread/i],
    ['display',      /full|window|monitor|display|vsync|renderer|resolution|borderless/i],
    ['presentation', /aspect|wide|view|crop|overscan|integer|letterbox|screen|layout|stretch|border/i]
  ],
  fallbackGroup: 'presentation',
  modGroupRules: [
    ['pgxp', /pgxp/i], ['rendering', /interpol|dynamic[-_ ]?res|internal[-_ ]?res/i], ['presentation', /widescreen|presentation|aspect|hud/i]
  ],

  // ---- BIOS: bios.cfg holds one line, the BIOS path. Empty = bundled OpenBIOS. -------
  bios: { file: 'bios.cfg', folder: 'bios', extensions: ['.bin', '.rom', '.img'] },

  // ---- Memory cards: settings.toml [memcard] ---------------------------------------
  memcard: {
    dirSection: 'memcard', dirKey: 'dir',
    slots: [ { section: 'memcard', pathKey: 'card1', enableKey: 'enable1' }, { section: 'memcard', pathKey: 'card2', enableKey: 'enable2' } ],
    extensions: ['.mcd', '.mcr', '.mc', '.gme', '.vmp', '.srm']
  },

  // ---- Controller / input ---------------------------------------------------------------
  // settings.toml [controller] p1_device (SDL GUID) + p1_mode; input.ini [controller] enabled,
  // [gamepads] (known pads), [mapping] (+ [mapping.<guid>]); keybinds.ini [player1].
  input: { padMode: ['analog', 'digital'] },

  // Keyboard hotkeys in config.ini [KeyMap]; pad hotkeys in settings.toml [hotkeys].
  // Shortcuts. Keyboard ones are config.ini [KeyMap] keys (a missing line keeps the built-in default, None = unbound).
  // Controller ones are settings.toml [hotkeys] button-combo values (0 = unbound, missing = default). Names and defaults
  // are from the PSXRecomp documentation. The combo numbers themselves are not documented, so the launcher never edits
  // them directly: it only clears or resets them, and the game's own editor is used to record a new combo.
  hotkeys: {
    keyboard: [
      { key: 'Turbo', label: 'Fast-forward (hold)', default: 'Tab' },
      { key: 'TurboToggle', label: 'Fast-forward (toggle)', default: 'F9' },
      { key: 'SaveStateMenu', label: 'Save-state menu', default: 'F7' },
      { key: 'Rewind', label: 'Rewind', default: 'F8' }
    ],
    pad: [
      { key: 'fast_forward_pad', label: 'Fast-forward (hold)' },
      { key: 'fast_forward_toggle_pad', label: 'Fast-forward (toggle)' },
      { key: 'rewind_pad', label: 'Rewind' },
      { key: 'save_state_menu_pad', label: 'Save-state menu' }
    ],
    speedRange: [2, 16],
    modes: ['hold', 'toggle'],
    ownLauncherArg: '--launcher'
  },
  hotkeySections: ['hotkeys', 'KeyMap'],

  // ---- Music: every audio file in <launcher folder>/music plays (random order; a single file loops) ----
  music: { folder: 'music' }
};
