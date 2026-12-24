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
```

## License

Licensed under [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) (`LicenseRef-MITNC-1.0`).
