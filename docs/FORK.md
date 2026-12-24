# This fork: building and installing TizenTubeOld on a Tizen 3 TV

This fork targets older Samsung TVs (Tizen 3 to 5.5) running `TizenTubeOld.wgt` in proxy mode
(the TV's Developer Mode Host PC IP stays set to the PC).

## What is different from upstream

- The userscript is built from `mods/` and shipped inside the package (`service/dist/userScript.js`).
  The TV no longer downloads it from jsDelivr, so fixes in `mods/` reach the TV. The npm copy is only
  used when the package has none.
- The proxy keeps redirects, Request objects and image URLs on the proxy, caches rewritten player
  scripts, and times out stuck requests.
- A status page for the PC: `http://<TV IP>:8102/` (version, mode, request counters, last errors).
- Settings are backed up to the service and restored when the page's storage is empty.
- New settings: sleep timer, retry a video once on a playback error. Arabic translation completed.
- "Exit app" at the end of the left menu and in the TizenTube settings (green button); Back on the home
  screen also closes the app when YouTube asks to exit.
- Skip intro: a button appears over the video when the intro's position is known (SponsorBlock or a chapter
  named like an intro); OK jumps to its end. The player controls also get a button that jumps forward by a
  set length (85 s by default) for series without that data.
- Anonymous statistics and error reports of this fork go to the developer's dashboard (random id, version, TV
  model, Tizen version, language, errors of the TizenTube script and service), and a message from the developer
  can appear as a toast. Never what is watched, searches or the account. Setting "Anonymous Statistics and
  Error Reports", on by default; off also deletes waiting reports. Proxy mode only.
- The app is called SmartTizen on the TV. The package id is still TizenTube's, so it installs over the old version and
  keeps the account and settings. The Android TV build is in [android/](../android/README.md).
- From SmartTube: speed remembered per channel, blocked channels (long press on a video), repeat or pause when a video
  ends, and the time at which the video ends next to the player controls.
- On the standalone app, a toast says when a newer release of this fork exists.

## Build

```sh
cd mods && npm install && npm run build && cd ..
cd service && npm install && npx rollup -c rollup.config.js && cd ..
cd standalone/service && npm install && npm test && npm run build
```

GitHub Actions (`build-unsigned.yaml`) does the same on every push and pull request and uploads an
unsigned `TizenTubeOld-unsigned.wgt`. Pushing a `v*.*.*` tag also attaches it to a release.

## Install

The package must be signed with your own Samsung certificate profile (bound to the TV's DUID).
On the PC with Tizen Studio:

```powershell
.\tools\install-on-tv.ps1 -Wgt .\TizenTubeOld-unsigned.wgt -TvIp <TV IP> -Profile FA -IconDir .\icons
```
