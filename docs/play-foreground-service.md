# Foreground service declaration (Google Play)

Mosaic Widgets has one foreground service, `dev.mosaichome.hawidgets.LiveService` (from the kit package
`@mosaic-home/capacitor-ha-widgets`), type `specialUse`. Play Console asks about it under Policy → App content →
Foreground service permissions. The answers below are what to enter; keep them in step with the code.

## The feature

"Live while the screen is on" is a switch in the app's Settings, **off by default**. When the person turns it on,
the widgets on their home screen show changes from their own Home Assistant within seconds (a light switched on by
someone else, a door opening, a temperature changing) instead of at the next background refresh, which Android
allows at most every 15 minutes.

What the person sees:

- The switch in Settings, with "Changes show within seconds. Silent notification, more battery." under it.
- On Android 13 and later, the system's notification permission prompt when they turn it on.
- A permanent, silent, low-importance notification on its own channel ("Live widgets"): "Widgets update live while
  the screen is on". It has no sound, no badge and is hidden on the lock screen. Tapping it opens the app at the
  setting that turns the mode off.
- Their widgets changing within seconds of the change in Home Assistant while the screen is on.

What it does:

- While the screen is on, it keeps one WebSocket connection to the person's own Home Assistant (the server they
  signed in to; no other server is involved) and subscribes only to the entities shown by the widgets they placed.
  When one of those entities changes, it redraws only the widgets that show it.
- When the screen goes off, it closes the connection and does no work: no network, no timers, no wake locks. The
  service itself stays in the foreground, idle, so that it hears the screen come back on and reconnects.
- It stops completely when the person turns the switch off, signs out, or removes their last widget that shows a
  Home Assistant entity.

## Play Console answers

**Foreground service type:** Special use (`FOREGROUND_SERVICE_SPECIAL_USE`).

**Description of the functionality** (the manifest's `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` says the same in short):

> Opt-in setting "Live while the screen is on", off by default. While the screen is on, the app keeps one
> connection to the user's own Home Assistant server and updates the user's home-screen widgets within seconds when
> the devices they show change. The connection closes when the screen turns off. A silent notification is shown the
> whole time; tapping it opens the setting that turns the feature off.

**Why it must run in the foreground (user impact if deferred or interrupted):**

> Home-screen widgets have no process of their own: without a running service, nothing can receive Home
> Assistant's change events, so a widget keeps showing an old state (a light shown off while it is on, a door shown
> closed while it is open) until the next periodic refresh, which Android allows at most every 15 minutes. The user
> turned this feature on precisely to see changes as they happen, typically on a wall-mounted tablet or a phone used
> as a home dashboard. If the system defers or stops it, the widgets silently fall back to the 15-minute schedule and
> may show a wrong state of their home for up to 15 minutes.

**Why the other options don't fit:**

- **WorkManager / JobScheduler:** periodic work runs at most every 15 minutes and is deferred further in Doze and
  by App Standby; it cannot hold a connection that receives changes as they happen. The app already uses WorkManager
  for the default 15-minute refresh; this setting exists for people who need more than that.
- **Firebase Cloud Messaging (push):** Home Assistant would need to send pushes through Google and a relay server
  run by the developer. The app talks only to the user's own Home Assistant and runs no server, which its privacy
  policy promises; many Home Assistant installs are reachable only on the home network.
- **`dataSync`:** meant for finite, user-initiated transfers (uploads, downloads, backups), limited to 6 hours a day
  on Android 15. This is a long-lived, mostly idle connection that shows live state, not a transfer.
- **`connectedDevice`:** meant for continuous interaction with a nearby external device (Bluetooth, USB, NFC,
  companion devices). Home Assistant is a server reached over the internet or the home network, not a paired device,
  and the type's runtime prerequisites (Bluetooth, NFC, USB or Wi-Fi control permissions) would require permissions
  the app does not need.
- **`remoteMessaging`, `mediaPlayback`, `location` and the rest:** not what the feature does.
- **`shortService`:** ends after about 3 minutes.

`specialUse` is Android's type for valid foreground uses that none of the named types covers; the use is described
above and in the manifest property.

**Video** (Play asks for a link showing how the user starts the feature): record on a phone with the app signed in
to a test Home Assistant and two widgets placed:

1. Open the app → Settings, turn on "Live while the screen is on", allow notifications.
2. Show the notification in the shade, then go to the home screen.
3. In Home Assistant (a browser on a second screen), switch a light shown on a widget: the widget changes within
   a few seconds.
4. Turn the screen off and on: the widget still follows changes.
5. Tap the notification: the app opens at the setting; turn it off; the notification disappears.

## Measured cost

See the numbers in the Mosaic Widgets release notes for the version that introduces the feature (battery and data
for 30 minutes with the mode on and off, measured on a Galaxy Tab S7+).

## Where it lives

- Service, notification, screen and network handling: kit `LiveService.java`.
- When it runs: kit `LiveMode.java`; which widgets a change affects: kit `Listeners.java`.
- The WebSocket: kit `WebSocketClient.java` (the token goes only to the signed-in Home Assistant's
  `/api/websocket`, see `TokenScope.webSocketUrl`).
- The manifest entries (service, `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`, permissions): kit `tools/generate.ts`.
- The switch: `src/ui/Settings.tsx`.
