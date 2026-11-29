// Osiris inside the phone app (the Capacitor shell in app/).
//
// The app is a thin native wrapper that opens https://osiris-ai.se, so every
// merge to main reaches the app right away. When the site runs inside it,
// Capacitor adds a small "bridge" (window.Capacitor) before any of our
// scripts run. This file is the only place that talks to that bridge; the
// rest of the site calls window.osirisNative and never needs to know
// whether it runs in a browser or in the app.
//
// In a normal browser window.Capacitor does not exist, isApp is false and
// every function here quietly does nothing (or uses a web fallback), so the
// site behaves exactly as before.
//
// What it does in the app:
//   1. Marks <html> with "is-native-app" (and "is-standalone", like an
//      installed PWA) so the CSS can hide browser-only things.
//   2. Haptics: a light tick, a bump, a boom and a success buzz for the
//      game moments (check-in, finished step, opening an orb, tab taps).
//   3. Hides the native splash screen as soon as the page is ready, so the
//      site's own animated intro takes over.
//   4. Android back button: closes the open sheet first, then goes back,
//      then puts the app in the background.
//   5. Gives reminders.js the phone's own notification scheduler
//      (local notifications), which works without any push server.
//
// Why call the bridge by plugin name instead of importing @capacitor/haptics?
// The site has no build step (plain scripts), and the npm packages only
// wrap the same bridge call: Capacitor.nativePromise(plugin, method, options).

(() => {
  const cap = window.Capacitor;
  const isApp = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const root = document.documentElement;

  // ---- 1. Mark the page ----
  if (isApp) {
    root.classList.add("is-native-app", "is-standalone");
    root.dataset.platform = cap.getPlatform();
  }

  // ---- Talking to the native plugins ----
  // PluginHeaders lists the plugins the app was built with (app/package.json).
  const hasPlugin = (name) => isApp && Array.isArray(cap.PluginHeaders)
    && cap.PluginHeaders.some((header) => header.name === name);
  const call = (plugin, method, options = {}) => (hasPlugin(plugin)
    ? cap.nativePromise(plugin, method, options)
    : Promise.reject(new Error(`${plugin} is not in this app.`)));
  const listen = (plugin, eventName, handler) => {
    if (hasPlugin(plugin)) cap.nativeCallback(plugin, "addListener", { eventName }, handler);
  };

  // ---- 2. Haptics ----
  // Inside the app: the phone's real haptic engine. In a browser: a short
  // vibration, but only when Osiris is installed from the home screen
  // (Android supports it; iPhone browsers ignore it). A normal browser tab
  // stays silent, so the website feels the same as before.
  const NATIVE_HAPTICS = {
    tap: ["impact", { style: "LIGHT" }],
    bump: ["impact", { style: "MEDIUM" }],
    boom: ["impact", { style: "HEAVY" }],
    success: ["notification", { type: "SUCCESS" }],
    warning: ["notification", { type: "WARNING" }],
  };
  const WEB_VIBRATION = {
    tap: 8,
    bump: 15,
    boom: 35,
    success: [12, 70, 24],
    warning: [30, 50, 30],
  };
  const haptic = (kind = "tap") => {
    if (hasPlugin("Haptics")) {
      const [method, options] = NATIVE_HAPTICS[kind] || NATIVE_HAPTICS.tap;
      call("Haptics", method, options).catch(() => {});
      return;
    }
    if (root.classList.contains("is-standalone") && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(WEB_VIBRATION[kind] || WEB_VIBRATION.tap);
      } catch {
        // Some browsers block vibration until the first tap; that's fine.
      }
    }
  };

  // Every tab in the bottom bar and the side panel gives a light tick.
  document.addEventListener("click", (event) => {
    if (event.target.closest(".launcher-actions button, [role='tab']")) haptic("tap");
  });

  // ---- 3. Splash screen ----
  // The app shows the Osiris icon while the site loads (at most 4 seconds,
  // see app/capacitor.config.json). Hide it as soon as the page can paint.
  if (hasPlugin("SplashScreen")) {
    const hideSplash = () => call("SplashScreen", "hide", { fadeOutDuration: 250 }).catch(() => {});
    // Wait for the intro's logo pictures too (js/appearance-boot.js), so
    // the splash hands over to an intro that is ready to play.
    const pageReady = new Promise((resolve) => {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", resolve, { once: true });
      } else {
        resolve();
      }
    });
    const picturesReady = new Promise((resolve) => {
      if (window.osirisStartupReady) {
        resolve();
      } else {
        document.addEventListener("osiris:startup-ready", resolve, { once: true });
      }
    });
    Promise.all([pageReady, picturesReady]).then(hideSplash);
  }

  // ---- 4. Android back button ----
  // With this listener Capacitor leaves the back button to us.
  listen("App", "backButton", (data) => {
    const dialogs = [...document.querySelectorAll("dialog[open]")];
    const top = dialogs[dialogs.length - 1];
    if (top) {
      // The same as pressing Escape: the page's own "cancel" handlers run
      // their closing animation. If nobody handles it, just close.
      const cancel = new Event("cancel", { cancelable: true });
      if (top.dispatchEvent(cancel)) top.close();
      return;
    }
    if (data?.canGoBack) {
      window.history.back();
    } else {
      call("App", "minimizeApp").catch(() => {});
    }
  });

  // ---- 5. Local notifications (used by reminders.js) ----
  const notifications = {
    available: () => hasPlugin("LocalNotifications"),
    // Resolves to "granted", "denied" or "prompt".
    permission: async () => (await call("LocalNotifications", "checkPermissions")).display,
    requestPermission: async () => (await call("LocalNotifications", "requestPermissions")).display,
    // items: [{ id, title, body, at: Date }]
    schedule: (items) => call("LocalNotifications", "schedule", {
      notifications: items.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        schedule: { at: item.at, allowWhileIdle: true },
      })),
    }),
    cancel: (ids) => call("LocalNotifications", "cancel", {
      notifications: ids.map((id) => ({ id })),
    }),
  };

  window.osirisNative = Object.freeze({
    isApp,
    platform: isApp ? cap.getPlatform() : "web",
    haptic,
    notifications,
  });
})();
