# Privacy policy: Mosaic Widgets

Last updated 19 December 2026.

Mosaic Widgets is an open-source Android app that puts widgets for your own Home Assistant on your home screen.

## The short version

**We collect nothing.** The developers of Mosaic Widgets run no servers and receive no data from the app: no
analytics, no advertising, no crash reports, no accounts. The app and its widgets talk only to the Home Assistant
you connect them to.

## What the app stores, and where

Everything the app stores stays on your phone.

- **Your login** (a Home Assistant token) is stored on your phone, encrypted with a key held by Android's Keystore,
  and is sent only to your Home Assistant.
- **Your Home Assistant's addresses** (home and remote) are stored on your phone so the widgets can reach it at
  home and away.
- **Your widgets' settings**: the entities each widget shows, the name you give it, its options (for example what an
  Ask widget asks) and its colours. They are stored on your phone only, until you remove the widget.
- **What each widget showed last**, so it can be drawn again at once without asking Home Assistant, and the
  assistant's last answer on an Ask widget.
- **Where people are**, on a Location widget: your Home Assistant sends the positions it has for the people you chose
  and for your home. The distance is worked out on your phone, which keeps only what the widget shows (the place, the
  distance and since when), not the positions.
- **Pictures** a widget shows (a camera's picture, media artwork, people's photos), fetched from your Home Assistant
  and kept in the app's cache on the phone.

The app's data is not included in Android's backups, and nothing is stored in your Home Assistant.

## What the app and widgets send to your Home Assistant

- **In the app.** While the app is open, it follows your entities' states live and reads your areas, so the
  previews show your own home, and widgets on the home screen showing a changed entity update at once. Buttons in a
  preview work like the widget's.
- **Live while the screen is on** (off unless you turn it on in Settings). While the screen is on, the widgets keep
  one connection to your Home Assistant open and are told when the entities they show change, so they update within
  seconds. A silent notification shows while it is on. The connection closes when the screen goes off.
- **Updates.** Widgets update in the background on the schedule you pick (every 15 minutes up to every 3 hours, or
  only when you tap them), once more when a timer on a widget ends, and a few times in the seconds after you tap
  one. Each update asks your Home Assistant, straight from the phone, for what the widgets show:
  entity states, history for graphs, weather forecasts, calendar events and to-do items.
- **Taps.** Tapping a control (turn on a light, start a vacuum, tick off a to-do item) asks your Home Assistant to do
  it, as the Home Assistant user you signed in as.
- **Ask widgets.** Tapping an Ask widget sends the text you wrote for it to your Home Assistant's Assist
  conversation agent, and shows the answer on the widget.

## Your assistant

What happens to an Ask widget's text inside Home Assistant depends on how you set up Assist there. If you chose a
cloud AI service in Home Assistant, Home Assistant sends the text to it under that service's terms. Mosaic Widgets
never contacts an AI service itself.

## Finding Home Assistant

When you sign in, the app looks for Home Assistant on your local network (mDNS). This stays on your network. You can
also type the address yourself.

## Other connections

- **Links** in Settings (this policy and the source code) open in your browser only when you tap them.

There are no others.

## Deleting your data

Removing a widget from the home screen deletes its settings from the phone. "Sign out" removes the login and your
Home Assistant's addresses from the phone; to end the login in Home Assistant as well, remove it from your Home
Assistant profile (Security, Refresh tokens). Uninstalling the app removes everything it stored on the phone.

## Children

Mosaic Widgets is meant for adults who run their own Home Assistant. It is not directed at children.

## Changes

Changes to this policy are published at this address, with a new date at the top.

## Contact

Questions: open an issue at <https://github.com/mosaic-home/mosaic-home-assistant-widgets/issues>.
