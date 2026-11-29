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
//      icon: Android gets dark icon layers in mipmap-night-* folders and
//      iOS 18+ gets a dark appearance in AppIcon.appiconset.
//   4. Android 12+ splash: the bare logo (no square, no white circle) on the
//      same color as the site's own intro, in both modes, plus one-color
//      "themed icon" shapes (sun in light mode, planet in dark mode).

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(APP, "..", "public");
const ASSETS = join(APP, "assets");

const LOOKS = {
  // background: the same color as the site's intro screen (--base in
  //   public/css/themes.css), so the splash melts into the intro.
  // scale: the bright logo has its small moon far to the side, so its sun
  //   looks smaller at the same width; this evens the two out.
  // splashDp: how big the whole logo picture is on the Android 12+ splash.
  //   Android cuts that splash icon to a circle (192dp wide on a 288dp
  //   canvas), so this is as big as each logo can be without losing its
  //   edges. public/js/appearance-boot.js uses the same numbers so the
  //   site's intro starts with the logo exactly where the splash left it.
  light: { logo: join(PUBLIC, "background-logo.png"), background: "#f5f2eb", glow: "#f6b94a", scale: 1.12, splashDp: 180 },
  dark: { logo: join(PUBLIC, "arvid-logo.png"), background: "#15140f", glow: "#6f9ff0", scale: 1, splashDp: 196 },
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
    // Only the two layers of the adaptive icon get a dark version. A dark
    // ic_launcher.png here would win over mipmap-anydpi-v26/ic_launcher.xml
    // in dark mode (Android checks "night" before the Android version), so
    // the phone would show a flat square picture instead of the adaptive
    // icon, and the splash would put it inside a white circle.
    for (const file of ["ic_launcher.png", "ic_launcher_round.png"]) rmSync(join(night, file), { force: true });
    for (const file of ["ic_launcher_foreground.png", "ic_launcher_background.png"]) {
      const { width } = await sharp(join(res, folder, file)).metadata();
      const image = file === "ic_launcher_foreground.png"
        ? await scene("dark", width, 0.74, { glow: false, transparent: true })
        : plain("dark", width);
      await image.toFile(join(night, file));
    }
  }
  // The background color of Android 12+'s own splash screen, per mode.
  for (const [folder, look] of [["values", "light"], ["values-night", "dark"]]) {
    mkdirSync(join(res, folder), { recursive: true });
    writeFileSync(join(res, folder, "splash_colors.xml"),
      `<?xml version="1.0" encoding="utf-8"?>\n<!-- Made by app/scripts/make-logos.mjs. -->\n<resources>\n    <color name="splash_background">${LOOKS[look].background}</color>\n    <color name="splash_background_light">${LOOKS.light.background}</color>\n    <color name="splash_background_dark">${LOOKS.dark.background}</color>\n</resources>\n`);
  }
};

// ---- 4. Android 12+ splash logo and the themed icon ----
const androidSplashAndThemedIcon = async () => {
  const res = join(APP, "android", "app", "src", "main", "res");
  // The splash logo: the whole logo picture (not trimmed, so its middle is
  // the same as on the site), on a clear 288dp canvas. xxxhdpi = 4 px per dp.
  // splash_logo.png comes in a bright and a night folder (for Android 12,
  // which picks by the app's mode). Android 13+ gets splash_logo_light and
  // splash_logo_dark with no mode in the folder name: MainActivity picks
  // the splash theme itself, so the logo and background always match.
  for (const [folder, look, name] of [
    ["drawable-xxxhdpi", "light", "splash_logo.png"],
    ["drawable-night-xxxhdpi", "dark", "splash_logo.png"],
    ["drawable-xxxhdpi", "light", "splash_logo_light.png"],
    ["drawable-xxxhdpi", "dark", "splash_logo_dark.png"],
  ]) {
    const canvas = 288 * 4;
    const size = LOOKS[look].splashDp * 4;
    const logo = await sharp(LOOKS[look].logo)
      .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: "lanczos3" })
      .png()
      .toBuffer();
    mkdirSync(join(res, folder), { recursive: true });
    await sharp({ create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: logo, gravity: "center" }])
      .png()
      .toFile(join(res, folder, name));
  }

  // Android 13+ "themed icons" (Samsung: "Apply palette to app icons"):
  // the phone paints this one-color shape in its wallpaper colors. Light
  // mode gets the sun's shape, dark mode the planet's (mipmap-night-*), so
  // even a themed icon changes with the mode. Logo in the safe middle part.
  for (const folder of readdirSync(res).filter((name) => /^mipmap-[a-z]+dpi$/.test(name))) {
    const { width } = await sharp(join(res, folder, "ic_launcher_foreground.png")).metadata();
    for (const [target, look] of [[folder, "light"], [folder.replace("mipmap-", "mipmap-night-"), "dark"]]) {
      const size = Math.round(width * 0.5 * LOOKS[look].scale);
      const alpha = await sharp(LOOKS[look].logo)
        .trim({ threshold: 5 })
        .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .ensureAlpha()
        .extractChannel("alpha")
        .raw()
        .toBuffer();
      // The bright logo is partly see-through (at most about 70%); stretch
      // its shape so the strongest parts are fully solid.
      const strongest = Math.max(1, ...alpha);
      const shape = await sharp(Buffer.from(alpha.map((value) => Math.min(255, Math.round(value * 255 / strongest)))), {
        raw: { width: size, height: size, channels: 1 },
      }).png().toBuffer();
      const white = await sharp({ create: { width: size, height: size, channels: 3, background: "#ffffff" } })
        .joinChannel(shape)
        .png()
        .toBuffer();
      mkdirSync(join(res, target), { recursive: true });
      await sharp({ create: { width, height: width, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: white, gravity: "center" }])
        .png()
        .toFile(join(res, target, "ic_launcher_monochrome.png"));
    }
  }
  const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by app/scripts/make-logos.mjs. The layers have dark versions in
     mipmap-night-*, so the icon follows the phone's light or dark mode. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background>
        <inset android:drawable="@mipmap/ic_launcher_background" android:inset="16.7%" />
    </background>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.7%" />
    </foreground>
    <monochrome>
        <inset android:drawable="@mipmap/ic_launcher_monochrome" android:inset="16.7%" />
    </monochrome>
</adaptive-icon>
`;
  for (const file of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
    writeFileSync(join(res, "mipmap-anydpi-v26", file), adaptive);
  }
};

// ---- 5. Fixed bright and dark icons for the in-app switch ----
// Samsung's home screen ignores the mipmap-night-* layers, so the app also
// carries two fixed icons, ic_launcher_light and ic_launcher_dark, with no
// mode in their folder names. AndroidManifest.xml has one launcher entry
// (activity-alias) for each, and MainActivity turns on the one that
// matches the site's sun/moon switch.
const androidFixedIcons = async () => {
  const res = join(APP, "android", "app", "src", "main", "res");
  const circle = (width) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><circle cx="${width / 2}" cy="${width / 2}" r="${width / 2}"/></svg>`);
  for (const folder of readdirSync(res).filter((name) => /^mipmap-[a-z]+dpi$/.test(name))) {
    const day = join(res, folder);
    const night = join(res, folder.replace("mipmap-", "mipmap-night-"));
    for (const layer of ["foreground", "background", "monochrome"]) {
      copyFileSync(join(day, `ic_launcher_${layer}.png`), join(day, `ic_launcher_${layer}_light.png`));
      copyFileSync(join(night, `ic_launcher_${layer}.png`), join(day, `ic_launcher_${layer}_dark.png`));
    }
    // Old phones (Android 7) without adaptive icons use flat pictures.
    copyFileSync(join(day, "ic_launcher.png"), join(day, "ic_launcher_light.png"));
    copyFileSync(join(day, "ic_launcher_round.png"), join(day, "ic_launcher_light_round.png"));
    const { width } = await sharp(join(day, "ic_launcher.png")).metadata();
    const dark = await (await scene("dark", width, 0.64)).toBuffer();
    await sharp(dark).png().toFile(join(day, "ic_launcher_dark.png"));
    await sharp(dark).composite([{ input: circle(width), blend: "dest-in" }]).png().toFile(join(day, "ic_launcher_dark_round.png"));
  }
  for (const look of ["light", "dark"]) {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by app/scripts/make-logos.mjs: the ${look === "light" ? "bright" : "dark"} icon, whatever the phone's mode. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background>
        <inset android:drawable="@mipmap/ic_launcher_background_${look}" android:inset="16.7%" />
    </background>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground_${look}" android:inset="16.7%" />
    </foreground>
    <monochrome>
        <inset android:drawable="@mipmap/ic_launcher_monochrome_${look}" android:inset="16.7%" />
    </monochrome>
</adaptive-icon>
`;
    writeFileSync(join(res, "mipmap-anydpi-v26", `ic_launcher_${look}.xml`), xml);
    writeFileSync(join(res, "mipmap-anydpi-v26", `ic_launcher_${look}_round.xml`), xml);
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
await androidSplashAndThemedIcon();
await androidFixedIcons();
await iosDarkIcon();
console.log("Bright and dark icons and splash screens are ready. Run `npx cap sync` next.");
