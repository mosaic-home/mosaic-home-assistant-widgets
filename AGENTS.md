# Notes for agents

Read README.md (setup, commands) and docs/architecture.md first. This file holds what they don't: the project's
rules and the practical tricks for testing on phones. The workspace rules (clean room, nothing personal, no
ESPHome, permissive dependencies only, no licence paperwork files) apply here in full.

## Rules

- **Nothing in between.** The app and its widgets talk only to the person's own Home Assistant. No servers of
  ours, no telemetry, no third-party services, no crash reporting.
- **No coupling to one setup.** Never assume entity names, areas, agents, languages or anyone's home. Everything
  comes from whatever the person's Home Assistant has. Never assume what a home contains or what an entity means
  (defaults, store text and screenshots included): no special treatment of some devices over others, only options
  the person sets. No real hostnames, addresses, entity ids or names in code,
  tests, docs or commits: use generic examples (`light.kitchen`, `climate.hall`, `homeassistant.local`).
- **Widget logic lives in the kit.** Widget types, what they fetch and what they show belong in
  `@mosaic-home/ha-widgets`; the home-screen side in `@mosaic-home/capacitor-ha-widgets`. This app only lets people
  choose, preview and place them. A change to a widget is made in the kit, not worked around here.
- **Design system.** Colours, type, spacing and controls come from `@mosaic-home/design-system` (themes and
  `--mh-*` variables), and widget palettes are resolved from its themes (`src/state/themes.ts`). Don't add
  hard-coded colours or a second set of tokens.
- **Privacy page.** Any new data flow (what leaves the phone, what is stored where) goes into site/privacy.html,
  PRIVACY.md and store/data-safety.md in the same change.
- **Secrets never leave the device.** Tokens stay in the Keystore-backed storage; never log or print them.
- **Silent tests at night.** Test phones may be in someone's home: keep them silent at night (no sounds, no
  media playing from a widget test, no assistant answers read aloud).

## Checks

- `npm run check` must pass (lint, typecheck, unit tests).
- After changing the Android project or a kit package's Java, build the debug APK (`node tooling/android.ts
  --build-only`).

## Phones

- Build and install: `node tooling/android.ts --serial <serial>` (builds once; install to a second phone with
  `adb -s <serial> install -r android/app/build/outputs/apk/debug/app-debug.apk`).
- Drive the app's JavaScript and native plugins: `node tooling/cdp.ts --serial <serial> "<expression>"`, for
  example `Capacitor.Plugins.HomeWidgets.list()`. Only works while the app is in the foreground.
- Place a widget without touching the launcher: `Capacitor.Plugins.HomeWidgets.pin({ config, theme })` through
  cdp, with a config such as `{ type: 'light', entities: ['light.kitchen'], options: {} }` and a theme of the
  `WidgetTheme` shape. The launcher still asks the person to confirm.
- Test against the Docker Home Assistant harness in the chat repository (`mosaic-home-assistant-chat/harness`,
  see its README): start and seed it there, then `adb reverse tcp:8123 tcp:8123` (again after reconnecting the
  phone) and sign in at `localhost:8123` with the harness's throwaway test user. Never test against someone's real
  home.
- Refresh every widget now: Settings → Update all widgets now, or `Capacitor.Plugins.HomeWidgets.refresh({})`
  through cdp. `adb logcat` shows refresh failures; check it never shows a token.
- On Windows, Git Bash (MSYS) rewrites arguments that look like paths: prefix adb commands that take
  `/sdcard/...` with `MSYS_NO_PATHCONV=1`.
- Leave test phones as found: remove the widgets you placed and sign out of the harness.

## Store pictures

- Captures (`store/capture.ts`) find things by the words on screen: after changing a screen's text, check its anchors.
- Look at every raw capture before framing. Give the test home's entities short names: long ones can break mid-word on
  small widgets. Keep its sensor values changing during the capture, or the widgets show old data.

## Writing code here

- TypeScript runs directly with Node 22.18 or newer (erasable syntax only).
- Multi-line edits from shell heredocs mangle backslashes; use the file tools.
- Never commit or push unless the owner himself asks for that one (workspace AGENTS.md, first rule).
