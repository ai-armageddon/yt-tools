<h1 align="center">
  <img src="icons/icon128.png" width="88" alt=""><br>
  YT Tools
</h1>

<p align="center">
  <b>YouTube's speed shortcuts, past 2x.</b><br>
  A small Chrome extension that keeps YouTube's own controls and lets the same two keys go up to 16x.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-000000">
  <img alt="Permissions: storage only" src="https://img.shields.io/badge/permissions-storage_only-2ea44f">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center">
  <img src="docs/hero.jpg" width="860" alt="A YouTube video playing at 4x, with the YT Tools popup open next to it">
</p>

## Shortcuts

| Shortcut | Action |
| --- | --- |
| <kbd>Shift</kbd> + <kbd>&gt;</kbd> | Faster |
| <kbd>Shift</kbd> + <kbd>&lt;</kbd> | Slower |

These are YouTube's existing shortcuts. YouTube still handles every speed up to 2x, with its own menu and on-screen display. When you keep pressing past 2x, the extension takes over.

<p align="center">
  <img src="docs/player.jpg" width="720" alt="The YouTube player showing a 2.5x readout over the video">
</p>

## Install

1. Download this repo (**Code → Download ZIP**, then unzip) or clone it:
   ```bash
   git clone https://github.com/ai-armageddon/yt-tools.git
   ```
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `yt-tools` folder.
4. Reload any YouTube tabs that were already open.

Needs Chrome 111 or later.

## Settings

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/popup-dark.png">
  <img src="docs/popup-light.png" width="292" align="right" alt="The popup, with speed buttons from 1x to 16x and settings">
</picture>

Click the toolbar icon to jump straight to a speed, or to change:

- **Default speed:** the speed new videos start at. Off by default. See below.
- **Fastest speed:** where <kbd>Shift</kbd> + <kbd>&gt;</kbd> stops. 4x by default, up to 16x, which is Chrome's own limit.
- **Step above 2x:** how much each press adds. 0.5x by default, or 0.25x or 1x.

The popup follows your light or dark theme.

<br clear="right">

## Default speed

With a default speed set, each video waits while a small prompt over the player asks whether to use that speed. If you do nothing for 5 seconds, it plays at the default.

| Input | Action |
| --- | --- |
| <kbd>←</kbd> <kbd>→</kbd>, <kbd>Shift</kbd> + <kbd>&lt;</kbd> <kbd>&gt;</kbd>, or the − and + buttons | Change the speed and restart the countdown |
| <kbd>Enter</kbd>, <kbd>Space</kbd>, the Play button, or a click on the video | Play now |

The change applies to that video only; the default stays as set. The prompt comes after any opening ad, appears once per video, and skips Shorts and live streams.

## Good to know

- Works on `www.youtube.com` videos and Shorts, not on videos embedded in other sites.
- A speed above 2x carries over to the next video in the same tab, unless you've set a default speed.
- Ads play at normal speed.
- YouTube's speed menu shows 2x while you're going faster, because it can't display more. Picking a speed there takes over.

## Privacy

The extension collects nothing and makes no network requests. It runs only on `www.youtube.com`, and `storage` is its only permission. It saves your three settings with Chrome's sync storage, and the current boosted speed in the tab's session storage.

## Project layout

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest |
| `player.js` | Shortcuts, speed control and the speed prompt, running in the YouTube page |
| `bridge.js` | Passes settings and popup messages to `player.js` |
| `popup.html`, `popup.js` | The toolbar popup |

There is no build step. Edit a file, then reload the extension in `chrome://extensions`.

## Credits

Screenshots show [Big Buck Bunny](https://peach.blender.org/) © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Not affiliated with or endorsed by YouTube or Google.

## License

[MIT](LICENSE)
