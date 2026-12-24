# SmartTizen for Android TV

SmartTizen is [SmartTube](https://github.com/yuliskov/SmartTube) (MIT, by yuliskov) with its own name, icon, package
(`com.mohdev.smarttizen`), update channel and extra features. This folder holds only the differences:

| Path | What |
|---|---|
| `version.env` | Version of SmartTizen and the SmartTube commit it is built from |
| `overlay/` | Files copied over the SmartTube checkout |
| `apply.py` | The overlay plus small edits; stops if SmartTube changed one of the edited places |
| `update_json.py`, `release_notes/` | What the updater inside the app shows |

SmartTizen uses SmartTube's `stfdroid` flavor, the one without Firebase.

## Build

`.github/workflows/android.yml` builds it. Pull requests give a debug APK (artifact). A push to `main` publishes a signed
release when the repository has the secrets `KEYSTORE_B64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD`.
Every debug APK has another key, so uninstall it before installing the next one or the signed release.

## Release

Raise `VERSION_NAME` and `VERSION_CODE`, and write `release_notes/`. To take a newer SmartTube, change `UPSTREAM_COMMIT`;
if `apply.py` then reports a place, adapt that edit (`versionCode` and `versionName` always change).
