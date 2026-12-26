# Mosaic Widgets

Home-screen widgets for **Home Assistant** on Android. Lights, thermostats, sensors, graphs, the weather, media,
cameras, lists, calendars and more, right on the home screen, talking **only to your own Home Assistant**.

- **Nothing in between.** No server, account or cloud of ours. Widgets call your Home Assistant's API straight
  from the phone.
- **Nothing to install on the server.** No add-on, no custom integration. Install the app, pick your Home
  Assistant, sign in.
- **See it before you place it.** Every widget is previewed with your own entities, live, in the look you pick.
- **Runs without the app.** Widgets update in the background on a schedule you choose, and a tap on a control
  acts at once.

Part of [Mosaic Home](https://github.com/mosaic-home), a family of open-source Home Assistant projects. The
widgets come from the [Mosaic Home Assistant kit](https://github.com/mosaic-home/mosaic-home-assistant-kit),
and their looks from the [Mosaic Home design system](https://github.com/mosaic-home/mosaic-home-design-system).

## Widgets

| | |
|---|---|
| Control | Light, Switch, Thermostat, Blinds and doors, Lock, Fan, Media player, Button (scenes, scripts, automations), Number, Choice, Timer, Vacuum and mower, Alarm |
| Read | Sensor, Graph, Weather, Camera, People, Location, Calendar, Batteries, Lights on, Doors and windows |
| Lists | Several entities (a room, a floor, a set), To-do list (tick items off) |
| Ask | Ask the assistant: a question or command of your own, answered on the widget |
| Your own | Template: a widget of your own from Home Assistant templates (icon, title, value, rows, bar, colour, or Markdown text) |
| Anything else | Entity: any entity's state, with a switch when it has one |

## Features

| | |
|---|---|
| Gallery | Every widget type, previewed with entities from your home; the widgets already on your home screen |
| Editor | Pick entities (with their areas), a name and the type's options; colours from the design system's themes or matching the phone, an accent, corners and background opacity |
| Placing | Add straight to the home screen where the launcher allows it, or from the launcher's widget list |
| Updates | In the background every 15 minutes (or 30, 60, 180, or only when tapped); at once while the app is open; a burst after each tap; timers count down on the widget; optional "Live while the screen is on" (a foreground service with one WebSocket, off by default) |
| Ask before acting | Optional, off by default: a tap that changes something first shows one question with Cancel, the same for every entity and widget |
| Sign-in | Finds Home Assistant on your network, Home Assistant's own login page, or a long-lived access token |

## Repository

```
src         React app: sign-in, gallery, editor, settings
android     Capacitor Android project
site        Static client_id page and privacy policy (no user data)
store       Store icon and listing text
fastlane    Store listing text for F-Droid
docs        Architecture
tooling     Build, install and on-phone debugging scripts
```

## Develop

Requirements: Node 22.18 or newer (runs `.ts` directly), Android SDK and a JDK 21 or newer (Android Studio's
bundled JBR is picked up by `tooling/android.ts`).

```sh
npm install
npm run check                               # lint, typecheck, unit tests

npm run dev                                 # browser preview (sign in with a long-lived access token)
node tooling/android.ts --serial <id>       # build the debug APK and install it on that phone
```

Widgets on the home screen need an up-to-date Android System WebView: their logic runs in its JavaScript sandbox.

### Release build

Signing comes from `android/keystore.properties` (never committed):

```properties
storeFile=/path/to/release.keystore
storePassword=…
keyAlias=…
keyPassword=…
```

or from the environment variables `MOSAIC_WIDGETS_KEYSTORE`, `MOSAIC_WIDGETS_KEYSTORE_PASSWORD`,
`MOSAIC_WIDGETS_KEY_ALIAS` and `MOSAIC_WIDGETS_KEY_PASSWORD`. Then:

```sh
node tooling/android.ts --release --build-only
```

Without either, the release APK is built unsigned.

## Requirements

Android 8.0 or newer, with an up-to-date Android System WebView. Anyone with a Home Assistant user can use it; no
admin rights needed.

## Licence

Apache-2.0 (see [LICENSE](LICENSE)). Not affiliated with the Open Home Foundation or Nabu Casa.
