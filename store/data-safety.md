# Data safety (Google Play)

Worked out from the code for 0.1.0 (this app and the kit packages it installs). Update it whenever a network call
or a dependency changes; the privacy policy (site/privacy.html and PRIVACY.md) must say the same.

## Where data goes

| Destination | What goes there | When | Code |
| --- | --- | --- | --- |
| The person's own Home Assistant (an address they enter or that the app finds on their network) | Login (OAuth or a long-lived token), requests for entity states (with people's positions, for a Location widget), history, forecasts, calendar events and to-do items, service calls from taps, an Ask widget's text for the conversation agent, camera, artwork and people pictures | Always: it is the app's purpose. In the background on the schedule the person picks, on taps (then 2 s and 10 s later), at the end of a timer shown on a widget, while the app is open, and over one WebSocket while the screen is on when the person turned on "Live while the screen is on" | `src/state/account.ts`, `src/state/home.ts`, `src/state/widgetSync.ts`; in the kit: `HaRest.java`, `Fetcher.java`, `ActionReceiver.java`, `Pictures.java`, `LiveService.java`, `WebSocketClient.java` |
| The local network | An mDNS query for Home Assistant (`_home-assistant._tcp`) | During sign-in | Kit: `HomeAssistantPlugin.java` |
| The privacy policy and source code pages | Nothing until the person taps the link in Settings; then their browser opens it | On tap | `src/ui/Settings.tsx` |

There is no server of the developer, no analytics, no crash reporting, no ads SDK and no advertising ID (check the
merged manifest of each release bundle). Permissions: `INTERNET` and `ACCESS_NETWORK_STATE`; for the opt-in
"Live while the screen is on" `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE` and `POST_NOTIFICATIONS`
(asked when the person turns it on); `RECEIVE_BOOT_COMPLETED` to put the background schedule and live mode back
after a restart. The foreground service's Play Console declaration is in docs/play-foreground-service.md.

## What stays on the phone

| Data | Where | Code |
| --- | --- | --- |
| Home Assistant tokens | Storage encrypted with an Android Keystore key, under `tokens.<accountId>` | Kit: `SecureStore.java` |
| Account (user id and name, Home Assistant's name and addresses) | WebView local storage; account id and addresses also in the widgets' preferences | `src/state/account.ts`; kit: `WidgetStore.java` |
| Widget settings (entity ids, names, options such as an Ask widget's text, colours), last views, what each widget fetches (to know which changes affect it), last answers, refresh interval, the live-mode switch and its traffic counters | The widgets' shared preferences | Kit: `WidgetStore.java` |
| Pictures widgets show | The app's cache directory | Kit: `Pictures.java` |

Backups are off (`android:allowBackup="false"`), so none of this leaves the phone through Android's backup or
device transfer.

## Answers for the form

The app transmits user data only to a server the user chose and controls (their own Home Assistant); the developer
receives nothing and no third party receives anything. That is the basis for declaring **no data collected**, the
same answer other Home Assistant clients give.

| Question | Answer | Why |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | **No** | Data goes only to the user's own Home Assistant; nothing to the developer or third parties |
| Is all of the user data encrypted in transit? | (not asked when nothing is collected) | Note for a later change: home addresses may be plain http on the local network, by the user's choice |
| Account creation | The app has no accounts of its own; it signs in to the user's Home Assistant | |
| Data deletion | (not asked when nothing is collected) | Removing a widget deletes its settings; signing out removes the login; uninstalling removes everything |
