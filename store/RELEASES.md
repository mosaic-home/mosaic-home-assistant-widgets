# Mosaic Widgets: releases

One `## <version> (<versionCode>)` section per store release, newest first. The notes go in a fenced block with
`<lang>` and `</lang>` on their own lines: at most 500 characters per language for Google Play. `publish.ts notes
<version> --dir store` prints them; `publish.ts listing-check --dir store` counts them. The same text goes to
fastlane/metadata/android/en-GB/changelogs/<versionCode>.txt for F-Droid.

## 0.7.0 (10)

- **Track:** production
- **Date:** not released

```
<en-GB>
Safer connections away from home.
• If your saved address is unencrypted, the app offers to sign in again with https. Your widgets stay
• The chosen preview size is readable again
</en-GB>
```

## 0.6.0 (9)

- **Track:** production
- **Date:** not released

```
<en-GB>
New in Settings: Ask before acting. Widgets confirm before they change anything.
</en-GB>
```

## 0.5.0 (8)

- **Track:** production
- **Date:** not released

```
<en-GB>
Template widgets with emoji work again.
• A Template widget's text keeps its emoji and other symbols
• When Home Assistant itself fails, the widget says "Home Assistant error" with its message; tap to try again
</en-GB>
```

## 0.4.0 (7)

- **Track:** production
- **Date:** not released

```
<en-GB>
Widgets say what is true about your devices.
• Offline devices show Offline, never Off
• A widget that couldn't update for a while shows when it last did
• A tap switches by what the widget shows, and only if that is still so: an out-of-date widget redraws instead
</en-GB>
```

## 0.3.0 (5)

- **Track:** production
- **Date:** not released

```
<en-GB>
Make your own widget from Home Assistant templates.
• Template widget: icon, title, big value, rows, bar and colour, each with its live value and Home Assistant's error beside it
• Ready-made starts: where someone is, open doors and windows, sunset countdown, energy today
• Small widgets have room for the name and state again
• Fixed "Mosaic Widgets isn't responding" after tapping a widget
• Signing in with a remote or keyboard starts on the user name
</en-GB>
```

## 0.2.0 (4)

- **Track:** production (first public release)
- **Date:** 2026-12-20

```
<en-GB>
First release: widgets for your own Home Assistant.
• 28 kinds of widget: lights, thermostats, sensors, graphs, weather, media, cameras, people, lists, calendars and more
• Previews with your own entities, live, at the size you pick
• Your phone's colours and corners by default, or four looks, accents and corners of your own
• Updates in the background, while the app is open, and straight after a tap
• Optional "Live while the screen is on" for wall tablets and dashboards
</en-GB>
```

<!--
Template for the next release (copy it above this comment):

## X.Y.Z (versionCode)

- **Track:** internal
- **Date:** YYYY-MM-DD

```
<en-GB>
What changed, in plain words, for the people using the app.
</en-GB>
```
-->
