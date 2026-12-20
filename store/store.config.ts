/**
 * Store assets for Mosaic Widgets: listing artwork, screenshot capture and framing, read by the store tool
 * (`publish.ts`, not part of this repository), whose `StoreConfig` type documents every field.
 *
 *   publish.ts capture android all --serial <emulator>     demo setup on an emulator → raw/<target>/
 *   publish.ts generate                                     icon, feature graphic, framed screenshots, verify
 *
 * Screenshots come from the real app and its real widgets talking to a test Home Assistant (an invented home),
 * never from anyone's own home. See store/README.md.
 *
 * The Play title is the first line of listing.md ("Mosaic Widgets": the full name "Mosaic Widgets for Home
 * Assistant" is 33 characters and Play allows 30).
 */
import * as shots from './capture.ts';

export default {
  app: {
    name: 'Mosaic Widgets',
    packageName: 'dev.mosaichome.widgets',
    bundleId: 'dev.mosaichome.widgets',
  },
  language: 'en-GB',
  brand: {
    look: 'dark',
    // The app's own dark background and its four mosaic tile colours (the launcher icon).
    background: '#0F1013',
    background2: '#171A22',
    text: '#F3F4F7',
    muted: '#A3A8B6',
    accent: '#6B93FF',
  },
  icon: { source: 'icon.svg' },
  featureGraphic: {
    eyebrow: 'For Home Assistant',
    title: ['Mosaic *Widgets*'],
    keywords: ['Lights', 'Climate', 'Sensors'],
    tagline: 'Your own Home Assistant, on your home screen',
  },
  targets: ['phone', 'tablet-7', 'tablet-10'],
  capture: {
    // A fresh install opens on the sign-in screen; with --keep-data on the widget list.
    launchReady: /^(Sign in|Widgets)$/,
    // Signs in to the harness (typed token, never printed) and blacks out the wallpaper.
    prepare: shots.prepare,
    permissions: ['POST_NOTIFICATIONS'],
    locale: 'en-GB',
    // The app screens first (before any widget is placed, the list starts with "Add a widget"), then the two home screens.
    order: ['03-gallery', '04-editor', '05-live', '01-home', '02-colours'],
  },
  play: {
    // Used on purpose and explained in play-forms.md: the opt-in "Live while the screen is on" service.
    allowedPermissions: ['FOREGROUND_SERVICE_SPECIAL_USE'],
  },
  // Each shot is driven by a hook in capture.ts; captions are final.
  shots: [
    { id: '01-home', eyebrow: 'On your home screen', caption: ['Your home,', '*in every size*'], capture: shots.home },
    { id: '02-colours', eyebrow: 'Your look', caption: ['Colours and corners,', '*your way*'], capture: shots.colours },
    { id: '03-gallery', eyebrow: '28 kinds of widget', caption: ['Pick a widget,', '*see your own home*'], capture: shots.gallery },
    { id: '04-editor', eyebrow: 'Live preview', caption: ['See it before', '*you place it*'], capture: shots.editor },
    { id: '05-live', eyebrow: 'Always up to date', caption: ['Optionally live,', '*while the screen is on*'], capture: shots.live },
  ],
};
