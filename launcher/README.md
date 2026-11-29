# Silhouette Mirage Launcher

A cross-platform launcher (Windows, Linux, macOS) for the **Silhouette Mirage PSXRecomp** build.
It starts the game and edits the game's **own** configuration files, so nothing you change here is a
launcher-only copy that the game ignores. It contains no game code, BIOS files, music or save data.

## Quick start

1\. For automatic game detection, put the launcher \*\*in the same folder as the game\*\* (next to `Silhouette\_Mirage.exe`).

2\. Alternatively, you can keep the launcher in a separate folder. Start it, then go to \*\*Settings → Game Executable → Find game…\*\* and select `Silhouette\_Mirage.exe` manually.

3\. Press \*\*PLAY\*\*.

## Game executable: detection and manual selection

On start the launcher checks, in order:

1. an executable you chose by hand with **Find game…**, while it still exists;
2. the launcher's own folder, then up to five parent folders (so a `launcher` subfolder or a build
output folder inside the game folder still works);
3. common folders: `game`, `Silhouette Mirage`, Program Files (Windows), `/Applications` (macOS),
`\~/Games` and Downloads.

In each folder it looks for `Silhouette\_Mirage.exe` (and similar names). If the exe was renamed it
recognises the game by its own files: a folder with `game.toml` or `settings.toml` and an exe that has a
matching `<name>.execution.json`. Files with "launcher" in the name are never chosen.

If you move the game, the old choice stops matching and the launcher searches again; **Browse** if it
cannot find it. **Re-detect** forgets a manual choice.

### Supported versions and compatibility check

The launcher checks that the file is a program for **this** operating system, that `game.toml` names
Silhouette Mirage, that the disc ID is on the supported list (`SLUS-00728`, USA), and that a `mods` folder
exists. It shows the build version from `psx\_game\_version.txt`. Errors block **PLAY**; warnings do not.

## Where settings are saved

Everything is read from and written to files next to the game. Only the line you change is edited.

|File|Used for|
|-|-|
|`settings.toml`|Video, hotkey combos, controller device and mode, memory cards. Your overrides.|
|`game.toml`|Read only: the build's defaults.|
|`input.ini`|Controller on/off, known controllers, controller button mapping.|
|`keybinds.ini`|Keyboard bindings (Player 1).|
|`config.ini`|Keyboard hotkeys (`\[KeyMap]`).|
|`bios.cfg`|The selected BIOS (empty = bundled OpenBIOS).|
|`mods/state.toml`|Mod and cheat choices.|

Changes save the moment you make them. **Settings → Game Executable → Configuration check** shows which
files and keys the launcher found.

When you press **PLAY** the launcher sets `skip\_launcher = true` in `settings.toml`, so the game starts
straight away instead of opening its own built-in launcher on top of this one.

## Settings sections

* **Display / Rendering / Presentation / PGXP:** the `\[video]` settings your game writes (the window size is not shown). Fullscreen, V-Sync
and PGXP are shown exactly as the game stores them. Frame interpolation and generation are here; internal
resolution and dynamic resolution come from the game's **mods**.
* **Post Processing:** appears only if the game has a post-processing mod. Anti-aliasing and texture
filtering live there and nowhere else.
* **Hidden on purpose:** supersample factor, the framework's known-broken `geometry\_correction`, and
anything named *bezel*. The list is in `config-map.js`.

### BIOS

Pick a file from the game's `bios` folder or browse for one. It is saved in `bios.cfg`.
**Use bundled OpenBIOS** empties it. Save states are BIOS-specific; memory-card saves are not.

### Mods and cheats

Every mod feature and its options are listed and saved in `mods/state.toml`. Changes apply on the next
game start.

### Hotkeys

* **Keyboard:** Fast-forward (hold), Fast-forward (toggle), Save-state menu and Rewind always appear, with their
defaults (Tab, F9, F7, F8), plus any other shortcut already in `config.ini` (such as Volume Up). Press **Listen**, then
the key you want. **Unbind** leaves it unbound; **Reset** removes the line so the game's default applies again.
* **Controller:** shown as *Default combo*, *Custom combo* or *Unbound*, never as numbers. **Unbind** and **Reset**
work here. To record a new button combination use **Set controller shortcuts…**: it opens the game's own launcher
(`--launcher`) where you set them under Controller → Host Shortcuts. The game stores combos in an encoding only the game
understands, so the launcher doesn't edit them itself. Music pauses while that window is open and comes back
when you close it.
* **Fast-forward speed** (2x to 16x) and **mode** appear when the game has written them to `settings.toml`.

Changes apply the next time the game starts.

## Controller

* **Use a controller** turns controller input on or off (`input.ini`), so you can run keyboard only.
* **Player 1 controller** picks from the controllers the game has seen before and sets the game's
controller device. **Controller mode** is analog or digital.
* **Live test:** connected gamepads and their buttons light up (the launcher window must be focused).
* **Controller button mapping** and **Keyboard bindings** list every input. Change one from the list or press
**Listen** and then the button or key. Controller changes apply to the default mapping and to your active
controller's own mapping.

## Memory Card 1 and 2

Both slots are shown together, using `card1` / `card2` / `enable1` / `enable2` in `settings.toml`.
For each slot: see the card (file, format, size, blocks used, modified), **Browse…** or pick a card from the
folder, **Import / Replace…** (copied into the memory-card folder; a same-named file is backed up first),
and **Remove**. **Remove switches the slot off after a confirmation. The save file is never deleted.**

## Save states

Lists `state\_\*.pst` files by name, size and date, with **Delete** (with confirmation). Saving and loading happens in game;
the matching keyboard shortcuts are listed, plus fullscreen (F11 / Alt+Enter, Cmd+F on macOS).

## Music

The launcher plays **every audio file in the `music` folder** next to the launcher (or next to the game), in a random order,
and a single file loops. It starts when the launcher opens and **stops when you press PLAY**. No volume slider, no play/pause.
Supported: MP3, OGG, WAV, FLAC, M4A, OPUS. No music is included, so add your own (only music you have the right to use).

## Appearance

* **Background:** choose an image; **Background opacity** fades it live (0–100%). *Reset* removes it.
* **Logo:** replaces the top-left **SM** mark. *Reset to SM* restores it.
* **Launcher fullscreen** (title-bar button or **F11**) covers the taskbar/dock.
* "iJezabella Launcher" is plain text at the bottom-right. No artwork is bundled.

## Privacy

The launcher never shows where anything is on your computer: no folders, drive letters or user name appear in the
settings, messages, errors or lists. BIOS and memory cards are shown by file name only, save states by name, and error
text is cleaned of paths. There are no "show in folder" buttons, and developer tools are disabled in the built launcher.
(File-chooser windows, for choosing a card, BIOS, background or logo, are the operating system's own and show folders while
you use them.)

## Building

You need [Node.js LTS](https://nodejs.org).

|Platform|Command|Output (`dist/`)|
|-|-|-|
|Windows|`build.bat`|portable `.exe` and installer|
|Linux|`./build.sh`|`.AppImage` and `.deb`|
|macOS|`./build.sh`|`.dmg` (unsigned: right-click → Open the first time)|

Each platform must be built on that platform. To build all three, push this folder to GitHub and run the
included workflow (`.github/workflows/build.yml`).

**Icon (optional):** drop your own square PNG (1024×1024 recommended) at `build/icon.png` before building.
Without it the default icon is used. To embed it in the Windows `.exe`, turn on Developer Mode in Windows
(or run `build.bat` as Administrator); otherwise `build.bat` builds without the custom exe icon.

```
npm install
npm start    # run it
npm test     # logic tests (run against real config files) + UI smoke test
```

## Changing assumptions: `config-map.js`

Executable names, the supported disc ID, hidden keys, the `\[video]` keys with friendly labels, the BIOS and
memory-card keys, and the music file name are all in `config-map.js`.

## Known limits

* Controller shortcut combos are recorded in the game's own launcher (see Hotkeys). Whether `--launcher` is honoured depends on your build of the game.
* The three-way fullscreen setting and V-Sync are shown as the game stores them.
* This launcher cannot remove a setup window compiled into the game itself; it only sets `skip\_launcher`.

