# Osiris app (Android and iPhone)

This folder turns Osiris into a real phone app with
[Capacitor](https://capacitorjs.com), a free and open-source tool that puts
a website inside a native app shell.

The app does **not** contain its own copy of the site. It opens
https://osiris-ai.se (see `server.url` in `capacitor.config.json`), so every
merge to main reaches the app straight away. You only build the app again
when something in this folder changes (icon, splash, plugins, settings).

Nothing here publishes to Google Play or the App Store.

## What the app adds

| | In the app | On the website |
| --- | --- | --- |
| Icon and splash screen | Bright icon and splash (orange sun) in light mode, dark ones (blue planet) in dark mode, then the site's own animated intro | Home-screen icon if added as a PWA |
| Haptics | Tick on tabs, bump and boom when opening an orb, success buzz on check-in and finished steps | Short vibration only when installed as a PWA on Android; a normal tab stays silent |
| Daily reminder | Booked on the phone itself, two weeks ahead; today's is skipped once you check in | Web push from the server (unchanged) |
| Back button (Android) | Closes the open sheet, then goes back, then leaves the app | Browser's own back |
| No internet when opening | Built-in sleepy-sprout screen (`www/offline.html`) | `public/offline.html` from the service worker |

All of that lives in one site file, `public/js/native-app.js`. It checks for
`window.Capacitor`, which only exists inside the app. In a browser it does
nothing, so the website behaves exactly as before.

## Files

- `capacitor.config.json`: app id (`se.osirisai.app`), name, the site to
  open, splash and notification settings.
- `package.json`: Capacitor and the plugins (haptics, local notifications,
  splash screen, app/back button).
- `www/`: the only pages built into the app. `index.html` is never shown;
  `offline.html` shows when the site can't be reached.
- `assets/` and `scripts/make-logos.mjs`: the icon and splash images.
  `npm run assets` draws them from the site's two logos and makes every
  size Android and iOS need, bright and dark.
- `android/`: the Android Studio project.
- `ios/`: the Xcode project (needs a Mac).

## Run it on Android (Windows, Mac or Linux)

You need, once:

1. [Node.js](https://nodejs.org) 22 or newer (the LTS download).
2. [Android Studio](https://developer.android.com/studio) (latest). It
   brings Java and the Android SDK. Open it once and let it finish its
   setup.

Then, in a terminal in this folder (on Arvid's PC:
`E:\min kladd\osiris-site\app`):

```sh
npm install
npx cap sync android
npx cap open android
```

Android Studio opens the project. Wait for "Gradle sync" to finish, pick a
device at the top and press the green Run button:

- **Emulator**: Device Manager → create a phone (for example Pixel 8).
- **Your own phone**: Settings → About phone → tap "Build number" 7 times,
  then Developer options → turn on USB debugging, and plug it in.

Run `npx cap sync android` again after changing anything in this folder.

## Run it on iPhone (needs a Mac)

You need a Mac with [Xcode](https://apps.apple.com/app/xcode/id497799835)
(latest) and Node.js. No CocoaPods is needed: the project uses Swift
Package Manager.

```sh
npm install
npx cap sync ios
npx cap open ios
```

In Xcode: click "App" in the left list → Signing & Capabilities → Team →
add your Apple ID (a free one works). Plug in the iPhone, pick it at the
top and press Run. With a free Apple ID the app works for 7 days, then you
run it from Xcode again. On the iPhone you may need to trust yourself
once: Settings → General → VPN & Device Management.

## Change the icon or splash

The icons and splash screens are drawn from the website's own logos:
`public/background-logo.png` (bright) and `public/arvid-logo.png` (dark).
After changing a logo, or the colors and sizes at the top of
`scripts/make-logos.mjs`, run:

```sh
npm run assets
npx cap sync
```

The icon follows the phone's light or dark mode. iPhones do this on
their own (iOS 18 and newer). On Android it depends on the phone's home
screen app; the splash screen always follows.

The small white icon in the Android status bar for reminders is
`android/app/src/main/res/drawable/ic_stat_osiris.xml`.

## Try the app against a test server

Change `server.url` in `capacitor.config.json` to your test server (for
example `http://10.0.2.2:8080` reaches your computer from the Android
emulator), add `"cleartext": true` under `server` for plain http, and run
`npx cap sync`. Change it back before you share a build.

## Good to know

- **Google sign-in** is hidden in the app. Google blocks its sign-in page
  inside apps' built-in browsers, so the app offers email and password
  only. A native Google sign-in plugin could bring it back later.
- **Friends' nudges** still arrive only through web push in the browser.
  The app's own reminders don't need a server; real server push into the
  app would need Firebase (Android) and a paid Apple developer account
  (iPhone), so it is left for later.
- **The app id** `se.osirisai.app` can't change once an app is published
  in a store. Pick the final one before publishing.
- **Security**: the app only opens osiris-ai.se; other links open in the
  phone's browser. It sends the same Origin as the website, so the
  server's Origin check and CSP work unchanged. Android backup is off so
  the sign-in cookie is never copied to a cloud backup.
- **Publishing** (later): Google Play costs 25 USD once and the App Store
  99 USD a year, and both need an adult account holder.
