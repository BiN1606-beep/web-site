// Makes every app icon and splash screen from the two Osiris logos that the
// website already uses, so the app looks like the site in both modes:
//
//   bright (light mode)  public/background-logo.png  orange sun on warm paper
//   dark                 public/arvid-logo.png       blue planet on night blue
//
// Run it with `npm run assets` (it is the whole job of that command):
//   1. draws the source images in assets/ (icons, splash screens), each
//      logo trimmed to its real edges and lit by a soft glow, like the
//      sunrise on the site's own loading screen (public/css/startup.css)
//   2. runs @capacitor/assets, which cuts the bright set (and the dark
//      splash) into every size Android and iOS need
//   3. adds the dark icons itself, because @capacitor/assets only makes one
//      icon: Android gets mipmap-night-* folders (used when the phone is
//      in dark mode, if its home screen app supports it) and iOS 18+ gets a
//      dark appearance in AppIcon.appiconset.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(APP, "..", "public");
const ASSETS = join(APP, "assets");

const LOOKS = {
  // scale: the bright logo has its small moon far to the side, so its sun
  // looks smaller at the same width; this evens the two out.
  light: { logo: join(PUBLIC, "background-logo.png"), background: "#f5f2eb", glow: "#f6b94a", scale: 1.12 },
  dark: { logo: join(PUBLIC, "arvid-logo.png"), background: "#100f19", glow: "#6f9ff0", scale: 1 },
};

// The logo cut down to its drawn edges (the PNGs have empty space around).
const trimmedLogo = (look, size) => sharp(LOOKS[look].logo)
  .trim({ threshold: 5 })
  .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: "lanczos3" })
  .sharpen({ sigma: 0.5 })
  .png()
  .toBuffer();

// A soft round light behind the logo.
const glowSvg = (look, canvas, radius) => Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="${canvas}" height="${canvas}">
    <defs><radialGradient id="g">
      <stop offset="0" stop-color="${LOOKS[look].glow}" stop-opacity="0.42"/>
      <stop offset="0.55" stop-color="${LOOKS[look].glow}" stop-opacity="0.14"/>
      <stop offset="1" stop-color="${LOOKS[look].glow}" stop-opacity="0"/>
    </radialGradient></defs>
    <circle cx="${canvas / 2}" cy="${canvas / 2}" r="${radius}" fill="url(#g)"/>
  </svg>`);

// A square picture: background color, glow, and the logo in the middle.
// logoShare is how much of the width the logo takes.
const scene = async (look, canvas, logoShare, { glow = true, transparent = false } = {}) => {
  const logoSize = Math.round(canvas * Math.min(0.95, logoShare * LOOKS[look].scale));
  const layers = [];
  if (glow) layers.push({ input: glowSvg(look, canvas, logoSize * 0.95) });
  layers.push({ input: await trimmedLogo(look, logoSize), gravity: "center" });
  const background = transparent ? { r: 0, g: 0, b: 0, alpha: 0 } : LOOKS[look].background;
  return sharp({ create: { width: canvas, height: canvas, channels: 4, background } })
    .composite(layers)
    .png();
};

const plain = (look, canvas) => sharp({
  create: { width: canvas, height: canvas, channels: 4, background: LOOKS[look].background },
}).png();

// ---- 1. Source images ----
const drawSources = async () => {
  mkdirSync(ASSETS, { recursive: true });
  // Home-screen icon: the logo fills about 64% so it reads well when small.
  await (await scene("light", 1024, 0.64)).toFile(join(ASSETS, "icon-only.png"));
  // Android adaptive icon layers. The app draws the foreground inset, so
  // here the logo can fill most of its canvas.
  await (await scene("light", 1024, 0.74, { glow: false, transparent: true })).toFile(join(ASSETS, "icon-foreground.png"));
  await plain("light", 1024).toFile(join(ASSETS, "icon-background.png"));
  // Splash screens: phones crop the middle of this square, so the logo
  // stays small and centered.
  await (await scene("light", 2732, 0.26)).toFile(join(ASSETS, "splash.png"));
  await (await scene("dark", 2732, 0.26)).toFile(join(ASSETS, "splash-dark.png"));
};

// ---- 2. @capacitor/assets ----
const runCapacitorAssets = () => {
  const bin = join(APP, "node_modules", ".bin", process.platform === "win32" ? "capacitor-assets.cmd" : "capacitor-assets");
  execFileSync(bin, [
    "generate", "--android", "--ios",
    "--iconBackgroundColor", LOOKS.light.background,
    "--iconBackgroundColorDark", LOOKS.dark.background,
    "--splashBackgroundColor", LOOKS.light.background,
    "--splashBackgroundColorDark", LOOKS.dark.background,
  ], { cwd: APP, stdio: "inherit", shell: process.platform === "win32" });
};

// ---- 3. Dark icons ----
const androidNightIcons = async () => {
  const res = join(APP, "android", "app", "src", "main", "res");
  for (const folder of readdirSync(res).filter((name) => /^mipmap-[a-z]+dpi$/.test(name))) {
    const night = join(res, folder.replace("mipmap-", "mipmap-night-"));
    mkdirSync(night, { recursive: true });
    for (const file of readdirSync(join(res, folder)).filter((name) => name.endsWith(".png"))) {
      const { width } = await sharp(join(res, folder, file)).metadata();
      let image;
      if (file === "ic_launcher_foreground.png") {
        image = await scene("dark", width, 0.74, { glow: false, transparent: true });
      } else if (file === "ic_launcher_background.png") {
        image = plain("dark", width);
      } else {
        image = await scene("dark", width, 0.64);
        if (file === "ic_launcher_round.png") {
          const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><circle cx="${width / 2}" cy="${width / 2}" r="${width / 2}"/></svg>`);
          image = sharp(await image.toBuffer()).composite([{ input: circle, blend: "dest-in" }]).png();
        }
      }
      await image.toFile(join(night, file));
    }
  }
  // The background color of Android 12+'s own splash screen, per mode.
  for (const [folder, look] of [["values", "light"], ["values-night", "dark"]]) {
    mkdirSync(join(res, folder), { recursive: true });
    writeFileSync(join(res, folder, "splash_colors.xml"),
      `<?xml version="1.0" encoding="utf-8"?>\n<!-- Made by app/scripts/make-logos.mjs. -->\n<resources>\n    <color name="splash_background">${LOOKS[look].background}</color>\n</resources>\n`);
  }
};

const iosDarkIcon = async () => {
  const folder = join(APP, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset");
  if (!existsSync(folder)) return;
  await (await scene("dark", 1024, 0.64)).toFile(join(folder, "AppIcon-dark.png"));
  const contents = JSON.parse(readFileSync(join(folder, "Contents.json"), "utf8"));
  contents.images = contents.images.filter((image) => !image.appearances);
  contents.images.push({
    idiom: "universal",
    size: "1024x1024",
    filename: "AppIcon-dark.png",
    platform: "ios",
    appearances: [{ appearance: "luminosity", value: "dark" }],
  });
  writeFileSync(join(folder, "Contents.json"), `${JSON.stringify(contents, null, 2)}\n`);
};

await drawSources();
runCapacitorAssets();
await androidNightIcons();
await iosDarkIcon();
console.log("Bright and dark icons and splash screens are ready. Run `npx cap sync` next.");
