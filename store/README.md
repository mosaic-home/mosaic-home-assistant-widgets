# Google Play assets: Mosaic Widgets

Store text: [listing.md](listing.md). Releases and notes: [RELEASES.md](RELEASES.md). Data safety:
[data-safety.md](data-safety.md). App content and declarations: [play-forms.md](play-forms.md). Config for the
screenshots and graphics: [store.config.ts](store.config.ts), read by a separate store tool (`publish.ts`, not part
of this repository) that captures and frames the screenshots, renders the graphics, checks bundles and talks to
the Play Developer API. Screenshot capture hooks: [capture.ts](capture.ts).

The Play title is "Mosaic: Home Assistant Widgets" (exactly Play's 30 characters); under the icon and in the app it is "Mosaic Widgets".

F-Droid reads the same text from `fastlane/metadata/android/en-GB/`: after changing `listing.md` or `RELEASES.md`,
copy title, short and full description and the newest notes (`changelogs/<versionCode>.txt`) there too.

## Assets for 0.2.0 (4), the first public release

| Asset | File | Status |
| --- | --- | --- |
| App name, short and full description | `listing.md` | Checked against the code for 0.2.0 (`publish.ts listing-check --dir store` for the counts) |
| Release notes | `RELEASES.md`, `fastlane/…/changelogs/4.txt` | Written (476/500) |
| Icon 512, feature graphic | `icon-512.png`, `feature-graphic.png` | Rendered from the launcher artwork (`icon.svg`) |
| Screenshots | `phone/`, `tablet-7/`, `tablet-10/` | 5 per device class, captured from the app and framed (see *Screenshots*) |
| Release bundle | built and signed by the maintainer (README.md, *Release build*) | Not part of this folder |
| Data safety | `data-safety.md` | No data collected |
| App content, declarations | `play-forms.md` | The foreground-service declaration needs a short video |

## Release checklist

1. Release build and `publish.ts inspect <aab> --expect-version-code 4` (the foreground-service permission is
   allowed in `store.config.ts`; anything else sensitive fails it).
2. Play Console: create the app (package `dev.mosaichome.widgets`, default language en-GB, free, app), then the App
   content forms from `play-forms.md` and `data-safety.md`.
3. First upload: `publish.ts play release 0.2.0 --dir store --tracks internal --bundle <aab>` (dry run), then
   `--apply`. For an app never published, Play sends the first committed edit for review, so a maintainer runs it by
   hand.
4. Listing: `publish.ts play listing push --dir store` and `play images push --dir store` (dry runs, then `--apply`).
5. The foreground-service declaration appears after Play has scanned the bundle (text and video steps in
   `play-forms.md`).
6. Send for review in Play Console.

## Screenshots

Captured from the real app (debug build of the release commit) and its real widgets on an emulator, talking to the test Home Assistant of
the chat app's harness (an invented home) as its non-admin user. Nothing but the launcher's chrome is retouched.

`capture.ts` drives the app through its own screens (`03-gallery`, `04-editor`, `05-live`) and places widgets for
the two home-screen shots (`01-home`, `02-colours`): it calls the app's own `HomeWidgets.pin()` through the
WebView's DevTools socket (the call the editor's Save makes), with widget themes from `src/state/themes.ts`, and
confirms the launcher's "Add to home screen" sheet, then drags the launcher's resize handles so the page is full.
Each home-screen shot starts from a reset launcher (`pm clear`), so it always shows exactly its own widgets.
Details that matter:

- **Emulator:** an image with the Pixel launcher, booted cold (`-no-snapshot`). The emulator's own Google, camera and
  other apps are disabled by the hooks (`pm disable-user`, repeated at every capture) so their icons never show. The
  wallpaper is a plain gradient the hooks draw and set; it also covers the launcher's search bar and suggested apps
  in the raw capture of the two home-screen shots, with a plain dock drawn in their place.
- **The test home:** give its entities short, clean names before capturing, and invented media titles without
  artwork (Home Assistant's demo media and camera pictures aren't ours). Keep a sensor changing for the graph. Pause
  any timer: a running countdown never lets the screen settle, and the capture times out.
- **Density:** the hooks change it for some shots: lower for the phone's home screens, where the launcher's narrow
  cells shorten names, and higher for the 10-inch gallery, which would otherwise reach the camera preview.
- **Harness token:** read from `harness/.tokens.json` of the chat app's checkout next to this one (override with
  the `HARNESS_TOKENS` environment variable), typed into the sign-in screen in pieces, never printed.
- **Version in Settings:** `05-live` shows the Settings page's version line: capture from the release's own debug
  build (the version bumped) so it says the version being released.
- **Live mode:** `05-live` turns "Live while the screen is on" on for the shot and off again afterwards.

```sh
docker compose -f ../mosaic-home-assistant-chat/harness/docker-compose.yml up -d    # test Home Assistant, port 8123
emulator -avd <phone AVD> -read-only -no-snapshot -port 5570                          # add -no-window -no-audio when unattended
node tooling/android.ts --build-only                                                  # debug APK (from a clean checkout)
adb -s emulator-5570 install --user 0 -r android/app/build/outputs/apk/debug/app-debug.apk
publish.ts capture android all --serial emulator-5570 --dir store                     # raw/<target>/
publish.ts capture android phone --serial emulator-5570 --dir store --only 05-live --keep-data   # retake one
publish.ts generate --dir store                                                       # icon, feature graphic, framed shots, verify
adb -s emulator-5570 emu kill
```

Always pass `--serial` with the emulator: capture resizes the display and clears the app's data. Look at every raw
capture before framing. Raw captures (`raw/`) are not committed; the framed ones (`phone/`, `tablet-7/`,
`tablet-10/`) are.
