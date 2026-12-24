# OrbitDown

- Communicate with the user in Chinese; develop all source code, comments, commit messages, error codes, and source UI strings in **English** with full **i18n** support (`en` source + `zh-CN`).
- Keep product UI strictly functional: display only feature names, live states, and necessary hints. Never add marketing slogans, decorative English phrases, or bloated KPI walls.
- License: **MIT + NO CLAUDE License (MITNC-1.0)** (`LicenseRef-MITNC-1.0`).

## Repository Layout

- `brand/`: Brand mark (`logo.svg`, `app-icon.svg`, `app-icon-1024.png`, `icon.icns`, `icon.ico`) — Swiss minimalist negative-space orbital arrow mark.
- `shared/`: Single source of truth for qBittorrent preference metadata (`preferences.json`) and shared preference locales (`locales/preferences.{en,zh-CN}.json`).
- `desktop/`: Electron (`electron-vite` + `electron-builder`) + **React 19** + **shadcn/ui** (Radix UI + Tailwind CSS v4) + TypeScript desktop client.
  - Main process (`src/main/`) connects directly to qBittorrent (4.x & 5.x) via Node native `http`/`https` with matched `Origin`/`Referer`, isolated `SID` session handling, LAN default `bypassProxy: true`, optional self-signed HTTPS support, and Electron `safeStorage` credential encryption.
  - Native desktop aesthetic: compact controls, 42px unified titlebar, collapsible sidebar, dense sortable torrent table, toggleable Inspector panel, 28px bottom status bar, light/dark/system themes.
- `android/`: Native **Kotlin + Jetpack Compose + Miuix** Android client.
  - Direct OkHttp client supporting qBittorrent 4.x & 5.x, LAN cleartext HTTP (`network_security_config.xml`), optional self-signed TLS, `Proxy.NO_PROXY`, Android Keystore AES-GCM credential encryption, and Miuix floating navigation bar + floating action button.

## Commands

- Desktop dev (Electron): `make dev-desktop` (`npm --prefix desktop run dev`)
- Desktop dev (Browser + demo `?demo=1`): `make dev-web` (`npm --prefix desktop run dev:web`)
- Desktop test & build: `make check-desktop` (`npm --prefix desktop test && npm --prefix desktop run build`)
- Desktop package: `make dist-desktop` (`npm --prefix desktop run dist`)
- Android test & debug APK: `make check-android` (`cd android && ./gradlew testDebugUnitTest assembleDebug`)
- Never touch external sibling projects or mutate real qBittorrent user data during automated tests.
