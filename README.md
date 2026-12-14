# Luma

A Windows x64 game library built with Electron. Browse games, customize artwork, launch games and track playtime in English or Vietnamese.

## Install

Get `Luma-Setup-<version>-x64.exe` from [Releases](https://github.com/eve2k/luma-laucnher/releases) and run it. Use **Settings → Apps → Installed apps → Luma → Uninstall** in Windows to remove the application.

By default, uninstalling keeps your library. Select **Also delete my Luma data** to remove preferences, game entries, playtime, cached artwork and the detection database from `%APPDATA%\Luma`. The next install starts with first-time setup. Installed games and original media files are not removed.

On first launch, choose the interface language and visual mode, then select a scan method or add games manually. **Settings → Audio** lets you preview Classic, set the volume and enable sounds for navigation, actions and notifications separately.

Game detection uses launcher manifests, local engine files and a cached copy of Discord's detectable applications list. Scanning works without Discord. Artwork lookup uses online sources including Steam and HoYoPlay.

## Development

Windows x64, Node.js 24 and npm:

```shell
npm ci
npm start
npm test
npm run build
```

The build produces an NSIS installer in `dist/`. GitHub Actions tests the UI, builds the installer and checks installation and removal on pull requests and pushes to `main`. To publish a release, push a tag matching `package.json`, e.g. `v0.1.0`. Releases include the installer and SHA-256 checksum.

## Audio credits

Classic uses 11 Ogg files from [Kenney Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds) via [soundcn](https://github.com/kapishdima/soundcn/tree/7cbfbb3f56e8548b81fb26410bdcea657447d087/assets/kenney_interface-sounds). See the included [CC0 notice](sounds/classic/License.txt).
