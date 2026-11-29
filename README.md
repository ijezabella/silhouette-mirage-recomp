# Silhouette Mirage

<!-- retcomm-readme-metrics -->
[![GitHub downloads (all assets, all releases)](https://img.shields.io/github/downloads/ijezabella/silhouette-mirage-recomp/total)](https://github.com/ijezabella/silhouette-mirage-recomp/releases)
[![GitHub downloads (latest release)](https://img.shields.io/github/downloads/ijezabella/silhouette-mirage-recomp/latest/total)](https://github.com/ijezabella/silhouette-mirage-recomp/releases/latest)
[![GitHub release](https://img.shields.io/github/v/release/ijezabella/silhouette-mirage-recomp)](https://github.com/ijezabella/silhouette-mirage-recomp/releases/latest)
<!-- /retcomm-readme-metrics -->

<!-- retcomm-readme-boxart -->
<p align="center">
  <img src="launcher_assets/img/boxart.png" alt="Silhouette Mirage box art" width="280">
</p>
<!-- /retcomm-readme-boxart -->

Static recompilation of **Silhouette Mirage** built on
[psxrecomp](https://github.com/mstan/psxrecomp) and
[recomp-ui](https://github.com/RetroPortingToolKit/recomp-ui).

A 2D action platformer where players control Shyna and navigate a world divided between the forces of Light and Dark.

| | |
|---|---|
| Players | 1 |
| Region | USA |
| Publisher | Working Designs |
| Year | 1997 |

A static recompilation of **Silhouette Mirage** for Windows, built with [PSXRecomp](https://github.com/mstan/psxrecomp).

Silhouette Mirage is a 2D action platformer starring Shyna, set in a world divided between the forces of Light and Dark using the magic of Silhouette or Mirage.

## Project Status

**Playable**

- Successfully built and launched on Windows.
- All levels verified as working.
- Infinite Credits cheat tested and confirmed working.
- Linux: Unverified (built and untested).
- macOS: Unverified (built and untested).

Would like it if anyone with Linux or MacOS can confirm if the recomp works, feel free to drop me a message or if there are issues post there.

## Optional Launcher

<!-- retcomm-launcher -->
<p align="center">
  <img src="launcher.png" alt="Silhouette Mirage Launcher" width="600">
</p>
<!-- /retcomm-launcher -->

- The Launcher is now available in releases, Windows tested and working, instructions are on the releases page
- Linux and MacOS are unverified if they are working.
- 16:9 support does not function and I couldn't fix it no matter how hard I tried for some reason so it's not going to be fixed
- Ability to use your own background and logos, ability to play music which stops upon playing the game, all important settings are working

## Cheat Support

Includes an optional built-in cheat package with toggles available in the mod menu.

| Cheat | Description |
|---|---|
| Infinite Credits | Restores credits to 9 after each level transition. |
| All Options | Unlocks all options. |
| Secret Mode | Enables all options and Secret Mode. |

All cheats are optional and disabled by default.

### Infinite Credits behaviour

Credits may decrease during gameplay. When the next loading screen completes during a level transition, credits are restored to 9.

This behaviour has been tested and confirmed.

## Requirements

- A legally obtained copy of the original Silhouette Mirage (SLUS-00728).

The project uses the bundled MIT-licensed OpenBIOS. No retail PlayStation BIOS is required.

Game disc images are not included. You must provide your own legally obtained copy of the game.

## Building

This project uses [PSXRecomp](https://github.com/mstan/psxrecomp).

Clone the repository with its submodules:

```bash
git clone --recurse-submodules https://github.com/ijezabella/silhouette-mirage-recomp.git
cd silhouette-mirage-recomp
```

On Windows, configure your game disc in the project configuration, then run:

```powershell
python .\psxrecomp\psxrecomp_cli.py rebuild --config game.toml --project-root . --build-dir build-release --no-pgo
```

The build process generates the Windows executable in the build directory.

## Credits

- **Working Designs** — Original game's publisher.
- **PSXRecomp** — PlayStation static recompilation framework.
- **OpenBIOS** — MIT-licensed BIOS implementation.

Silhouette Mirage is © its respective rights holders.

This is an unofficial fan project and is not affiliated with or endorsed by the original rights holders.
