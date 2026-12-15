<div align="center">

# LUMA

**Your games, one place.**

A lightweight Windows game library with automatic discovery, artwork, playtime tracking and in-app updates.

[![Latest release](https://img.shields.io/github/v/release/eve2k/luma-launcher?label=release)](https://github.com/eve2k/luma-launcher/releases/latest)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-0078D4)
[![Windows installer](https://github.com/eve2k/luma-launcher/actions/workflows/windows.yml/badge.svg?branch=main)](https://github.com/eve2k/luma-launcher/actions/workflows/windows.yml)

**[Download](https://github.com/eve2k/luma-launcher/releases/latest)** · **[Tiếng Việt](#tiếng-việt)** · **[Build from source](#development)**

</div>

![Luma's game library with Silver Palace selected](docs/screenshots/library.jpg)

<details>
<summary>View the grid layout</summary>

![Luma's grid view with five games](docs/screenshots/grid.jpg)

</details>

> Screenshots show Luma with locally installed games. Game names and artwork belong to their respective owners; Luma does not bundle game artwork.

## Highlights

- **Find your games:** Quick, Deep and Custom scans; support for Steam, Epic Games, HoYoPlay, Yostar and standalone or portable games. Review scan results before adding them.
- **Make it yours:** Carousel and grid layouts, favorites, collections, custom covers and backgrounds. Detected logos are optional; custom logos still show.
- **Play and track:** Launch or stop games from your library and keep cumulative playtime. Luma can release its window while you play and reopen it afterward.
- **Discover artwork:** Check local game files and launcher caches first, then supported online sources. Your own images always take priority. No artwork? Luma draws a gradient instead.
- **Stay current:** Check for stable releases in Luma, download with progress, verify the installer’s SHA-256 and install when you are not playing.
- **Choose your controls:** English and Vietnamese UI, keyboard and controller navigation, optional interface sounds and a first-run setup.

## Install

Download **`Luma-Setup-<version>-x64.exe`** from [GitHub Releases](https://github.com/eve2k/luma-launcher/releases/latest) and run it on Windows x64. Updates can then be checked under **Settings → About** or **Settings → General**. The installer updates Luma in place without removing your games or library.

To uninstall, use **Windows Settings → Apps → Installed apps → Luma**. Luma keeps your library, preferences, playtime and cached artwork by default. The optional **Also delete my Luma data** choice removes Luma’s profile under `%APPDATA%\Luma`, but never your installed games or original media.

### Artwork and privacy

Luma looks for explicitly named images in game directories and launcher caches, then optionally searches HoYoPlay, Yostar and Steam. Discord artwork and executable icons can be used as fallbacks. You can provide your own artwork. Files are cached in `%APPDATA%\Luma\art`; Luma does **not** ship game-specific images.

For an additional title lookup, set your personal `STEAMGRIDDB_API_KEY` environment variable and restart Luma. No shared API key is included. Scanning works without Discord or SteamGridDB, and unavailable artwork falls back gracefully.

Detected logos are **off by default** as of v0.1.6 because their quality varies by game. To display them, enable **Settings → Display → Show detected logos**; your custom logos remain visible either way. Switching this setting does not delete cached images.

### Updates

Installed builds check GitHub Releases for a newer stable version when active (at most once every six hours), or on demand. Downloads can continue while the update dialog is hidden. Luma checks the release asset’s size and SHA-256 before installation, does not install while you play, and keeps your profile during the update. From v0.1.6, it removes the cached installer on reopening after an in-app update. The updater downloads a **full installer**, not a differential patch.

## Tiếng Việt

**Luma** là thư viện game gọn nhẹ cho Windows x64: tự tìm game, hiển thị artwork, khởi chạy, theo dõi thời gian chơi và cập nhật ngay trong ứng dụng. Giao diện hỗ trợ tiếng Việt và tiếng Anh.

### Điểm nổi bật

- **Tìm game:** Quét nhanh, quét sâu hoặc chọn thư mục; nhận diện Steam, Epic Games, HoYoPlay, Yostar và game độc lập/portable. Bạn duyệt kết quả trước khi thêm.
- **Thư viện của riêng bạn:** Chế độ carousel hoặc lưới, yêu thích, bộ sưu tập, ảnh bìa/ảnh nền tự chọn. Có thể bật logo tự tìm; logo do bạn chọn luôn được ưu tiên.
- **Chơi và theo dõi:** Mở/dừng game, cộng dồn thời gian chơi. Luma có thể giải phóng cửa sổ khi chơi rồi tự mở lại sau đó.
- **Artwork linh hoạt:** Ưu tiên ảnh trong máy và ảnh bạn tự chọn; nếu không tìm được thì dùng nền chuyển màu. Không kèm sẵn ảnh game trong bộ cài.
- **Cập nhật trong Luma:** Tải bản phát hành ổn định từ GitHub, theo dõi tiến trình, kiểm tra SHA-256 rồi cài khi không chơi game.
- **Điều khiển:** Bàn phím hoặc tay cầm; âm thanh giao diện tùy chọn với mức âm lượng cố định 15%.

### Cài đặt và cập nhật

Tải **`Luma-Setup-<version>-x64.exe`** từ [GitHub Releases](https://github.com/eve2k/luma-launcher/releases/latest). Sau khi cài, vào **Cài đặt → Giới thiệu** hoặc **Chung → Kiểm tra cập nhật**. Luma giữ nguyên thư viện, thời gian chơi, cài đặt và artwork khi nâng cấp. Bản cập nhật được tải đầy đủ, kiểm tra dung lượng và SHA-256; từ v0.1.6, Luma tự dọn bộ cài lưu tạm sau khi mở lại.

Để gỡ cài đặt, vào **Windows Settings → Apps → Installed apps → Luma**. Theo mặc định dữ liệu trong `%APPDATA%\Luma` được giữ lại. Bạn có thể chọn xóa dữ liệu Luma khi gỡ; **game đã cài và ảnh gốc không bị xóa**.

Luma tự tìm ảnh trong thư mục game, cache launcher và một số nguồn trực tuyến. Ảnh được lưu trong `%APPDATA%\Luma\art`. Có thể đặt `STEAMGRIDDB_API_KEY` của riêng bạn để mở thêm một nguồn tìm kiếm (không bắt buộc). Vì chất lượng logo tự tìm khác nhau, v0.1.6 mặc định hiện **tên game bằng chữ**; bật lại trong **Cài đặt → Hiển thị → Hiện logo tự tìm** nếu muốn. Logo bạn tự chọn vẫn hiển thị.

## Development

Requires Windows x64, Node.js 24 and npm:

```powershell
npm ci
npm start
npm test
npm run build
```

The build creates an NSIS installer under `dist/`. `npm run preview:update` opens a simulated update using a temporary profile and local test bytes; add `-- --en` to preview in English. No real installer runs during the preview.

| Directory | Purpose |
| --- | --- |
| `src/main/` | Electron app, Windows integration and preload bridge |
| `src/main/services/`, `src/main/providers/` | Discovery, playtime, artwork, updates and launcher integrations |
| `src/renderer/` | UI, styles and English/Vietnamese translations |
| `assets/` | Luma branding and interface sounds |
| `build/`, `tests/`, `tools/` | Installer configuration, smoke tests and developer utilities |

GitHub Actions tests the source and packaged app, builds the installer, and checks installation, in-place updates and removal. A matching `v*` tag publishes the installer and its SHA-256 checksum. See [the workflow](.github/workflows/windows.yml).

## Credits

Classic uses 11 Ogg sounds from [Kenney Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds) via [soundcn](https://github.com/kapishdima/soundcn/tree/7cbfbb3f56e8548b81fb26410bdcea657447d087/assets/kenney_interface-sounds). See the included [CC0 notice](assets/sounds/classic/License.txt).
