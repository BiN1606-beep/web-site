// Paints the start page (/welcome) light or dark before it is shown.
// It follows the same light/dark cookie as the rest of the site
// (js/theme.js sets it), so the start page matches what you picked in the
// app, and Dev tools > Account > "Swap light/dark" changes both at once.
// With no saved choice yet, follow the phone's or computer's own mode.
// Runs in <head>, before the styles (the site's Content-Security-Policy
// only runs scripts from files, see lua/security_headers.lua).
const welcomeBackground = document.cookie.split(";").map((cookie) => cookie.trim())
  .find((cookie) => cookie.startsWith("background-theme="));
if (welcomeBackground
  ? welcomeBackground === "background-theme=dark"
  : window.matchMedia("(prefers-color-scheme: dark)").matches) {
  document.documentElement.classList.add("is-dark");
}
