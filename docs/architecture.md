# Architecture

Three parts: the Android app, the person's own Home Assistant, and a static `client_id` page (site/) that holds no
user data and is not contacted during use. The widget logic and the home-screen side come from the
[Mosaic Home Assistant kit](https://github.com/mosaic-home/mosaic-home-assistant-kit); its docs/architecture.md
describes how home-screen widgets refresh, draw and handle taps. This app is where people sign in, choose widgets,
preview them and place them.

```
┌──────────────────────────── Android app (Capacitor) ────────────────────────────┐
│  UI (React): Onboarding · Gallery · Editor · Settings                            │
│     │                         │                                                  │
│     ▼                         ▼                                                  │
│  state/account.ts         state/home.ts ── live states ──▶ Preview (WidgetView)  │
│  (sign-in)                (connection, subscribe_entities, areas)                 │
│     │                         │ setAccount, save, pin, finishConfigure           │
│     ▼                         ▼                                                  │
│  @mosaic-home/capacitor-   @mosaic-home/capacitor-ha-widgets ──▶ home screen      │
│  home-assistant (tokens)   (refreshes on its own over REST)                       │
└──────────────────────────────────┬───────────────────────────────────────────────┘
                                   ▼
                    User's Home Assistant (LAN, remote URL or Nabu Casa)
```

## Screens

- **Onboarding** (`ui/Onboarding.tsx`): Home Assistants found on the network over mDNS, or a typed address
  (`checkServer` works out the scheme and port by probing). Sign-in opens Home Assistant's own login page in a
  native WebView (`loginWithBrowser`, with PKCE when the server takes it); a long-lived access token is the
  fallback, and the only way in the browser preview. `identify` connects once to learn the user and the home's
  name and addresses. The tokens go to Keystore-backed storage under `tokens.<userId>`.
- **Gallery** (`ui/Gallery.tsx`): the widgets already on the home screen (`homeWidgets.list()`), and every widget
  type previewed with a fitting entity from the person's home. Warns when the phone can't run widgets (no recent
  Android System WebView).
- **Editor** (`ui/Editor.tsx`): entities (picked by name or area), name, the type's options, and the look: a
  design-system theme or "Match phone", accent, corners and background opacity. A live preview at a size the person
  picks. Saving places a new widget, updates a placed one, or finishes the launcher's set-up.
- **Settings** (`ui/Settings.tsx`): which Home Assistant and how it is reached, "Live while the screen is on"
  (the kit's foreground service, off by default; turning it on asks for the notification permission on Android
  13+; its notification opens this page; Play declaration in `docs/play-foreground-service.md`), the background
  update interval
  (15 minutes to 3 hours, or only on tap), "Ask before acting" (off by default, previews follow it too), "Update all widgets now", links, and sign-out.

## Live states

`state/home.ts` holds one `HaConnection` per signed-in account, with `TokenManager` refreshing tokens (written back
with `storeTokens` so the widgets read the same ones). Addresses are probed with `resolveReachableUrl`; a rejected
login on a shared local address means "not this server", not "signed out". Once connected it reads the config and
cloud status (for the remote address), subscribes to every entity with `subscribe_entities` (Home Assistant's
compressed state stream) and reads the area registry for the entity picker. The ids each event names go to the
home-screen widgets (`state/widgetSync.ts`: gathered for 250 ms, then `homeWidgets.statesChanged`), which redraw the
ones showing them; the first event names every entity, so opening the app brings all widgets up to date.

`dataFor` answers a widget's needs from the live states, with history and service responses (forecasts, calendar
events, to-do items) fetched over the WebSocket and cached for a minute. `run` performs a preview's action: a
service call, or `conversation/process` for an Ask widget.

## Previews are the widgets

A preview (`ui/Preview.tsx`) calls `needsFor` and `buildView` from `@mosaic-home/ha-widgets`, then draws the view
with its React `WidgetView`, coloured from the widget's theme. The home-screen widget runs the same
`@mosaic-home/ha-widgets` code (its engine bundle) and draws the same view natively, so what the person sees in the
editor is what they get on the home screen.

## Themes

`state/themes.ts` turns a design-system theme and accent into a `WidgetTheme`: a palette of `#rrggbb` colours per
role, for light and dark, plus corners and opacity. "Match phone" pairs the Daylight and Midnight themes and lets
the widget follow the phone's dark mode. The palette is saved with each widget, so the native side needs no
knowledge of the design system.

## Placing a widget

- **From the app.** Saving a new widget calls `homeWidgets.pin(config, theme)`. Where the launcher supports pinning,
  it asks the person to place the widget, which then gets those settings. Where it doesn't, the app explains how to
  add it from the launcher's widget list.
- **From the launcher.** The launcher opens the kit's configure activity, which loads this app's pages. At start,
  `App.tsx` asks `takeConfigureRequest()`; when there is one, it shows only the editor (`ConfigureFlow`), starting
  from a fitting entity, and answers with `finishConfigure(widgetId, settings)`. Back or Cancel calls
  `finishConfigure(widgetId)`, which removes the half-placed widget.
- **Tapping a widget that opens the app** lands on that widget's editor (`takeOpenRequest`, or the `open` event
  while running).

`Home.syncWidgets` tells the widgets which account to use (`setAccount`: account id, addresses, OAuth client id,
temperature and length units) at start and whenever the addresses change. Signing out calls `setAccount(null)`; the widgets
then stop updating and ask the person to open the app.

## Storage

Everything stays on the phone: the account in the WebView's local storage, tokens in Keystore-backed storage,
widget settings and last views in the kit's `WidgetStore`. Android backup is off. Nothing is written to Home
Assistant.
