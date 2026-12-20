# Play Console answers (App content and declarations)

Prepared for 0.2.0 (versionCode 4), the first public release. Fill these in Play Console (there is no API for them),
press **Save**, and keep this file in step. Written from the code, PRIVACY.md,
[data-safety.md](data-safety.md) and [docs/play-foreground-service.md](../docs/play-foreground-service.md).

## App content

| Form | Answer |
| --- | --- |
| Privacy policy | https://mosaic-home.github.io/mosaic-home-assistant-widgets/privacy.html |
| Ads | No, the app contains no ads |
| App access | **Some functionality is restricted**: everything needs a Home Assistant server to sign in to. Enter: "Sign in to the reviewer's Home Assistant; details in Play Console" and give the address, a non-admin test user and the steps in the Play Console form only (see below). Nothing of it goes in this repository |
| Advertising ID | **No**: the app does not use the advertising ID (no ads or analytics SDK; the merged manifest has no `AD_ID` permission, check with `publish.ts inspect`) |
| Content rating | See *Content rating questionnaire* below |
| Target audience | **18 and over** only (a home-control app; keeps it out of the Families policy) |
| News app | No |
| COVID-19 contact tracing and status apps | No |
| Government apps | No: the app is not made by or for a government |
| Financial features | None: the app has no payments, banking, loans, crypto or similar features |
| Health features | None: no health, fitness or medical features (Health apps declaration: "My app doesn't have any health features") |
| Data safety | See [data-safety.md](data-safety.md): no data collected, none shared |
| AI-generated content | The app does not generate content itself. An "Ask the assistant" widget sends the person's own text to the conversation agent of their own Home Assistant and shows its reply; if a form asks, generative AI is provided by a service the user configures in their own Home Assistant |
| Store listing | Category House & Home, free, contact details in Play Console; text in [listing.md](listing.md) |

## Content rating questionnaire (IARC)

- **Email address and category:** the developer contact address, in Play Console only. Category: **All other app
  types**.
- **Ratings-relevant content in the app package:** No.
- **Violence** (any kind, also cartoon or fantasy, or towards humans or animals): No.
- **Sexuality and nudity:** No.
- **Profanity and crude humour:** No.
- **Controlled substances** (drugs, alcohol, tobacco; references or depictions): No.
- **Gambling or simulated gambling:** No.
- **User interaction:** the app has **no way for users to interact or exchange content** with other users: no chat,
  no sharing, no user profiles. The widgets show information from the user's own Home Assistant.
- **Shares the user's current physical location with other users:** No. (A Location widget shows where a person of
  the user's own home is, as Home Assistant reports it; the app shares nothing with anyone.)
- **Allows users to purchase digital goods:** No. The app has no purchases.
- **Unrestricted internet access or a web browser:** No. The app only talks to the user's own Home Assistant; the
  privacy policy and source links in Settings open in the phone's own browser.
- **Online content** (content that isn't part of the download, AI-generated content included): **Yes**, because an
  Ask widget shows the reply of the user's own assistant and other widgets show the user's own pictures and media
  titles. The questions that follow (violence, sexual material, offensive language, drugs) are all **No**: the app
  supplies no such content.
- **Generative AI features:** the app has none of its own (see *AI-generated content* above).
- **Expected result:** rated for all ages (IARC 3+, PEGI 3, ESRB Everyone). The target audience stays 18 and over:
  the two are independent answers.

## App access: what reviewers get

Play reviewers cannot use anyone's home. Before submitting, set up a **test Home Assistant reachable from the
internet** (an invented home, for example the chat app's harness configuration on a small server) and give, in the
App access form only:

1. The server address (the "Address" field on the first screen).
2. A non-admin test user and how to sign in (Home Assistant's own login page, or a long-lived access token under
   "Use a long-lived access token instead").
3. Steps: open the app, sign in, tap a widget in the list to see its live preview, then "Add to home screen";
   long-press the home screen → Widgets → Mosaic Widgets to place others; Settings has the live-mode switch.

Keep the server's name and credentials out of this repository. Before every submission sign in once with exactly
the details in the App access form: Play rejects the release ("Login credentials are incorrect") when the server's
password has changed since the form was filled in.

## Declarations

### Foreground service: special use (`FOREGROUND_SERVICE_SPECIAL_USE`)

Policy → App content → Foreground service permissions. The service is `dev.mosaichome.hawidgets.LiveService`, type
`specialUse`. The same answers, with the reasoning, are in docs/play-foreground-service.md: keep both in step.

**Foreground service type:** Special use.

**Describe the functionality** (the manifest's `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` says the same in short):

> Opt-in setting "Live while the screen is on", off by default. While the screen is on, the app keeps one
> connection to the user's own Home Assistant server and updates the user's home-screen widgets within seconds when
> the devices they show change. The connection closes when the screen turns off. A silent notification is shown the
> whole time; tapping it opens the setting that turns the feature off.

**What the service does and when it is in the foreground:** it is started only when the person turns the switch on.
While the screen is on it holds one WebSocket to their own Home Assistant, subscribed only to the entities their
widgets show, and redraws only the widgets that show a changed entity. When the screen goes off it closes the
connection and does no work (no network, no timers, no wake locks); the service itself **stays in the foreground,
idle, while the screen is off**, so that it hears the screen come back on and reconnects. It stops completely when
the person turns the switch off, signs out, or removes their last widget that shows a Home Assistant entity.

**Why it must run in the foreground (user impact if deferred or interrupted):**

> Home-screen widgets have no process of their own: without a running service, nothing can receive Home
> Assistant's change events, so a widget keeps showing an old state (a light shown off while it is on, a door shown
> closed while it is open) until the next periodic refresh, which Android allows at most every 15 minutes. The user
> turned this feature on precisely to see changes as they happen, typically on a wall-mounted tablet or a phone used
> as a home dashboard. If the system defers or stops it, the widgets silently fall back to the 15-minute schedule and
> may show a wrong state of their home for up to 15 minutes.

**User-initiated:** yes. Off by default; the switch is in Settings with "Changes show within seconds. Silent
notification, more battery." under it. On Android 13 and later the system's notification permission prompt follows
when the person turns it on.

**Why the other options don't fit:** WorkManager and JobScheduler run at most every 15 minutes and cannot hold a
connection that receives changes (the app already uses WorkManager for its 15-minute default); Firebase Cloud
Messaging would need a relay server of the developer, which the privacy policy rules out, and many Home Assistants
are reachable only on the home network; `dataSync` is for finite transfers (and capped at 6 hours a day on Android
15); `connectedDevice` is for a paired nearby device, not a server; `shortService` ends after about 3 minutes;
`remoteMessaging`, `mediaPlayback`, `location` and the rest are not what the feature does.

**Video** (Play asks for a link, 90 seconds at most, unlisted, recorded on a test device or emulator signed in to
the test Home Assistant with two widgets placed):

1. Open the app → Settings, turn on "Live while the screen is on", allow notifications.
2. Show the notification in the shade, then go to the home screen.
3. In Home Assistant (a browser on a second screen) switch a light shown on a widget: the widget changes within a
   few seconds.
4. Turn the screen off and on: the widget still follows changes.
5. Tap the notification: the app opens at the setting; turn it off; the notification disappears.

## Permissions in the bundle (check with `publish.ts inspect` on every release)

| Permission | Why |
| --- | --- |
| `INTERNET`, `ACCESS_NETWORK_STATE` | Talking to the user's Home Assistant; waiting for the network |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE` | The opt-in live mode (declaration above) |
| `POST_NOTIFICATIONS` | The live mode's silent notification (asked when the person turns it on) |
| `RECEIVE_BOOT_COMPLETED` | Putting the background schedule and live mode back after a restart |
| `WAKE_LOCK`, `…DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | Added by AndroidX libraries in the merged manifest (WorkManager); nothing to declare |

The app asks for no location, camera, microphone, contacts, storage or phone permission. No advertising ID.
