# OrbitDown

Native desktop and Android client for qBittorrent (4.x and 5.x), connecting directly to the qBittorrent WebUI API without an intermediary server.

## Structure

- `desktop/` — Electron + React 19 + shadcn/ui desktop client (macOS, Windows, Linux)
- `android/` — Kotlin + Jetpack Compose + Miuix native Android client
- `shared/` — Cross-platform qBittorrent preference schema and localization dictionaries
- `brand/` — Vector marks and platform application icons

## Requirements

- qBittorrent 4.x or 5.x with WebUI enabled (HTTP or HTTPS, LAN or reverse proxy)
- Node.js 22+ for `desktop/`
- Android SDK & JDK 17/21 for `android/`

## Development

```bash
# Desktop (Electron)
make dev-desktop

# Desktop (Browser preview; append ?demo=1 for demo mode)
make dev-web

# Desktop tests & production build
make check-desktop

# Android tests & debug APK
make check-android

# Android tests & signed release APK / AAB (reads android/local.properties or ANDROID_KEYSTORE_* env)
make dist-android
```

## CI & Release Packaging

GitHub Actions workflows live in `.github/workflows/`:

- `ci.yml` — Runs desktop unit tests & build and Android unit tests & signed Release APK assembly (falls back to Debug APK on forks without signing secrets) on pushes/PRs to `main`, uploading a downloadable Android APK artifact.
- `release.yml` — Triggered on version tags (`v*`) or manual `workflow_dispatch`. Builds macOS (`arm64` + `x64` `.dmg`/`.zip`), Windows (`x64` NSIS `.exe`/`.zip`), Linux (`x64` `.AppImage`/`.deb`), and Android (`.apk`/`.aab`), generates `SHA256SUMS.txt`, and publishes a GitHub Release.
  - Optional Android release signing secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (without them, builds produce both an installable Debug APK and an unsigned Release APK).
  - Optional desktop signing secrets: `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.

## License

Licensed under [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) (`LicenseRef-MITNC-1.0`).
