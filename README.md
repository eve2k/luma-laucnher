# Luma

A Windows x64 game library built with Electron. Browse games, customize artwork, launch games and track playtime in English or Vietnamese.

## Install

Get `Luma-Setup-<version>-x64.exe` from [Releases](https://github.com/eve2k/luma-laucnher/releases) and run it. Use **Settings → Apps → Installed apps → Luma → Uninstall** in Windows to remove the application.

By default, uninstalling keeps your library. Select **Also delete my Luma data** to remove preferences, game entries, playtime, cached artwork and the detection database from `%APPDATA%\Luma`. The next install starts with first-time setup. Installed games and original media files are not removed.

On first launch, choose the interface language and visual mode, then select a scan method or add games manually. **Settings → Audio** lets you preview Classic and enable navigation, action and notification sounds separately. Master volume is fixed at 15%.

Game detection uses launcher manifests, local engine files and a cached copy of Discord's detectable applications list. Scanning works without Discord.

### Game artwork

Starting with 0.1.6, Luma displays game titles by default, including when upgrading from 0.1.5. Logos you choose yourself still take priority. Enable **Settings → Display → Show detected logos** to use automatically discovered logos. Changing this setting does not delete cached images.

Luma ships without game artwork. Your own images take priority. For games in your library, Luma checks the game folder and its `artwork/` subfolder for `cover`, `hero` or `background`, and `logo` images. It also checks local launcher caches. Missing artwork can be retrieved by game ID or title from HoYoPlay, Yostar and Steam, with Discord or the executable icon as fallbacks. If no image is available, Luma draws a colored background.

Images are cached per Windows user under `%APPDATA%\Luma\art`. Optional: set `STEAMGRIDDB_API_KEY` in your Windows user environment and restart Luma to enable an additional title lookup when other sources have no artwork.

Closing the window lets you minimize to the Windows system tray or exit. Check **Don’t ask again** to remember your choice. Change it in **Settings → General → When closing Luma**. Click the tray icon to reopen, or right-click it to exit. When a launched game starts, Luma releases the library window and continues tracking playtime. The library reopens automatically after play unless you explicitly sent it to the tray.

Installed builds check GitHub Releases for newer stable installers when active, at most once every six hours. **Settings → About** shows the installed version, developer, credits and GitHub link. Choose **Check for updates** in About or General to check on demand. Starting with 0.1.5, choose **Download update** and then **Install and restart** when you’re done playing. You can hide the download and reopen it from Settings. Luma streams the installer to `%APPDATA%\Luma\updates`, checks the GitHub asset’s SHA-256 digest after download and again before installation, and keeps your library and preferences.

## Project layout

| Directory | Contents |
| --- | --- |
| `src/main/` | Electron entry point, preload bridge and Windows integration |
| `src/main/services/` | Game discovery, file watching, artwork, playtime, updates and uninstall |
| `src/main/providers/` | Steam, Epic Games, Discord, HoYoPlay and Silver Palace integrations |
| `src/renderer/` | User interface, styles, scripts and English/Vietnamese translations |
| `assets/` | Luma branding and interface sounds |
| `build/` | Electron Builder configuration and Windows installer customization |
| `tests/` | Smoke tests using a temporary profile |
| `tools/` | Development utilities, including the update preview |

## Development

Windows x64, Node.js 24 and npm:

```shell
npm ci
npm start
npm test
npm run preview:update
npm run build
```

`npm run preview:update` opens the real update dialog using a simulated next version and a temporary profile. Use `npm run preview:update -- --en` for English. The download uses locally generated test bytes. Install closes the preview without running an installer.

The build produces a compressed NSIS installer in `dist/` with English and Vietnamese Electron locales. Updates download the full installer. Starting with 0.1.6, Luma removes the cached installer when relaunched by the updater. GitHub Actions tests the UI, builds the installer and checks installation, in-place updates and removal on pull requests and pushes to `main` or `release-*`. To publish a release, push a tag matching `package.json`, e.g. `v0.1.0`. Releases include the installer and SHA-256 checksum.

## Audio credits

Classic uses 11 Ogg files from [Kenney Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds) via [soundcn](https://github.com/kapishdima/soundcn/tree/7cbfbb3f56e8548b81fb26410bdcea657447d087/assets/kenney_interface-sounds). See the included [CC0 notice](assets/sounds/classic/License.txt).
