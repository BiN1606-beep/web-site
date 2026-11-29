// Paints the page in your color theme and fonts before it is shown, so it
// doesn't flash in the default colors first. It only reads what
// js/appearance.js remembered in this browser; your account still has the
// real choice and js/appearance.js applies it once the page has loaded.
// Runs in <head>, before the styles.
//
// It also reads the light/dark cookie and turns on the startup animation.
// That used to be a small script written straight into each page, but the
// site's Content-Security-Policy only runs scripts from files (see
// lua/security_headers.lua), so it lives here now.
// With no saved choice yet, follow the phone's or computer's own mode.
// (The phone app sets its splash screen from the same cookie, see
// app/android/.../MainActivity.java, so splash and site always match.)
const savedBackground = document.cookie.split(";").map((cookie) => cookie.trim())
  .find((cookie) => cookie.startsWith("background-theme="));
if (savedBackground
  ? savedBackground === "background-theme=dark"
  : window.matchMedia("(prefers-color-scheme: dark)").matches) {
  document.documentElement.classList.add("is-dark");
}

// Inside the phone app the intro starts where the app's splash screen
// ends: the logo alone, big and centered. --splash-scale is how much
// bigger it is there than its spot in the intro. The splash logo picture
// is 180dp (bright) or 196dp (dark) wide, see LOOKS in
// app/scripts/make-logos.mjs; the intro's is min(44vw, 360px) wide.
// (js/native-app.js marks the page as well, but that runs later than the
// intro's first frame.)
const capacitor = window.Capacitor;
if (capacitor && typeof capacitor.isNativePlatform === "function" && capacitor.isNativePlatform()) {
  const root = document.documentElement;
  root.classList.add("is-native-app");
  const splashLogo = root.classList.contains("is-dark") ? 196 : 180;
  const introLogo = Math.min(window.innerWidth * 0.44, 360);
  root.style.setProperty("--splash-scale", String(splashLogo / introLogo));
}
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.documentElement.classList.add("show-startup");
  // The full intro plays on your first visit of the day. Opening Osiris
  // again later that day gets a quick version (about 1 second instead of
  // 3), so the app feels fast when you pop in to check something.
  try {
    const today = new Date().toDateString();
    if (localStorage.getItem("osiris-intro-day") === today) {
      document.documentElement.classList.add("startup-quick");
    } else {
      localStorage.setItem("osiris-intro-day", today);
    }
  } catch {
    // No storage (private mode): always play the full intro.
  }
}

(() => {
  try {
    const saved = JSON.parse(localStorage.getItem("osiris-appearance") || "null");
    if (!saved) return;
    const root = document.documentElement;
    const look = root.classList.contains("is-dark") ? saved.dark : saved.light;
    if (typeof look === "string") root.dataset.look = look;
    if (typeof saved.heading === "string") root.style.setProperty("--font-display", saved.heading);
    if (typeof saved.text === "string") root.style.setProperty("--font-body", saved.text);
    if (typeof saved.fonts === "string" && saved.fonts.startsWith("https://fonts.googleapis.com/")) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = saved.fonts;
      document.head.append(link);
    }
  } catch {
    // No storage (private window) or nothing saved: the default look.
  }
})();

// The intro waits for its pictures. Without this the animation started
// while the logo and wordmark were still downloading, so on a phone you
// saw them pop in half-drawn instead of the animation. The pictures start
// downloading right here in <head>, long before the styles would ask for
// them; once they are decoded, "startup-waiting" goes and the animation
// plays from its first frame. After 1.5 s it plays anyway (slow network).
// js/profile.js and js/native-app.js wait for "osiris:startup-ready" too.
(() => {
  const root = document.documentElement;
  const ready = () => {
    if (window.osirisStartupReady) return;
    window.osirisStartupReady = true;
    root.classList.remove("startup-waiting");
    document.dispatchEvent(new Event("osiris:startup-ready"));
  };
  if (!root.classList.contains("show-startup")) {
    window.osirisStartupReady = true;
    return;
  }
  root.classList.add("startup-waiting");
  const dark = root.classList.contains("is-dark");
  const pictures = dark
    ? ["/arvid-logo.webp", "/arvid-wordmark.webp"]
    : ["/background-logo.webp", "/arvid-wordmark-bright.webp"];
  Promise.all(pictures.map((src) => {
    const image = new Image();
    image.src = src;
    return image.decode().catch(() => {});
  })).then(() => requestAnimationFrame(ready));
  window.setTimeout(ready, 1500);
})();
