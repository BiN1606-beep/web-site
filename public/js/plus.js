// Osiris Plus on the page: the Plus screen, the small "Plus" locks on
// buttons, the free coach messages left today, and the ad screen after the
// daily task for free accounts.
//
// The server decides everything (lua/osiris/plus.lua) and sends it as
// tree.plus. This file only draws it. If someone removes a lock here, the
// server still answers 403 with plus_required, and postProgressTree
// (goals.js) opens the Plus screen for that feature.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

// What the server last said: { active, wished, max_goals, free_goals,
// plus_goals, coach_limit, coach_left }. null before the first load.
let plusState = null;
let plusGoalCount = 0;

const PLUS_AD_DAY_KEY = "osiris_plus_ad_day";
// Seconds before the ad screen can be closed, like other free apps.
const PLUS_AD_SECONDS = 5;

const plusEl = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const plusSvg = (markup, className = "plus-icon") => {
  const wrap = document.createElement("span");
  wrap.className = className;
  wrap.setAttribute("aria-hidden", "true");
  // Fixed markup written in this file, never user text.
  wrap.innerHTML = markup;
  return wrap;
};

// The Plus emblem: a gold plus inside a glowing ring with three orbiting
// leaves. The ring and leaves move (plus.css), the plus pops in.
const PLUS_EMBLEM = `
<svg viewBox="0 0 120 120">
  <circle class="plus-emblem-glow" cx="60" cy="60" r="44"/>
  <circle class="plus-emblem-ring" cx="60" cy="60" r="44"/>
  <g class="plus-emblem-orbit">
    <circle class="plus-emblem-leaf" cx="60" cy="10" r="5"/>
    <circle class="plus-emblem-leaf" cx="103" cy="85" r="4"/>
    <circle class="plus-emblem-leaf" cx="17" cy="85" r="3.5"/>
  </g>
  <g class="plus-emblem-cross">
    <rect x="50" y="30" width="20" height="60" rx="8"/>
    <rect x="30" y="50" width="60" height="20" rx="8"/>
  </g>
</svg>`;

const PLUS_FEATURES = [
  {
    id: "goals",
    title: "More goals",
    text: () => `Grow up to ${plusState?.plus_goals || 8} goals, not ${plusState?.free_goals || 3}`,
    icon: '<svg viewBox="0 0 24 24"><circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="17" r="2.5"/><path d="M8 8.5 10.5 15M16.5 8 13.5 15M8.5 7h7"/></svg>',
  },
  {
    id: "evolve",
    title: "Keep evolving",
    text: () => "Grow a finished goal into a bigger one",
    icon: '<svg viewBox="0 0 24 24"><path d="M12 21v-9"/><path d="M12 12c0-4 3-7 7-7 0 4-3 7-7 7Z"/><path d="M12 15c0-3-2.5-5.5-6-5.5 0 3 2.5 5.5 6 5.5Z"/></svg>',
  },
  {
    id: "review",
    title: "Weekly review",
    text: () => "Your coach looks back at your week",
    icon: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4"/></svg>',
  },
  {
    id: "coach",
    title: "Unlimited coach",
    text: () => `Chat as much as you like, not ${plusState?.coach_limit || 5} a day`,
    icon: '<svg viewBox="0 0 24 24"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M8 11h8"/></svg>',
  },
  {
    id: "ads",
    title: "No ads",
    text: () => "No ad screen after your daily task",
    icon: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 20 20 4"/></svg>',
  },
];

// ---- The Plus screen ----

const plusDialog = document.createElement("dialog");
plusDialog.className = "plus-dialog";
plusDialog.setAttribute("aria-labelledby", "plus-title");
document.body.append(plusDialog);

// `gift` = true draws the one-time "You got Plus!" screen for someone the
// owner gave Plus to (dev tools, lua/osiris/plus_dev.lua).
const renderPlusDialog = (highlight, gift = false) => {
  const active = Boolean(plusState?.active);
  const close = plusEl("button", "plus-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => closePlusDialog());

  const emblem = plusSvg(PLUS_EMBLEM, "plus-emblem");
  const title = plusEl("h2", "plus-title", gift ? "A gift for you!" : active ? "You have Plus" : "Osiris Plus");
  title.id = "plus-title";
  const until = plusState?.ends_at
    ? ` until ${new Date(plusState.ends_at).toLocaleDateString(undefined, { day: "numeric", month: "long" })}`
    : "";
  const lead = plusEl("p", "plus-lead", gift
    ? `You got Osiris Plus${until || " forever"}. Everything is unlocked.`
    : active ? `Everything is unlocked${until}. Keep growing.` : "Grow further, faster.");

  const list = plusEl("ul", "plus-features");
  PLUS_FEATURES.forEach((feature, index) => {
    const item = plusEl("li", "plus-feature");
    item.style.setProperty("--i", String(index));
    if (feature.id === highlight && !active) item.classList.add("is-wanted");
    if (active) item.classList.add("is-unlocked");
    const words = plusEl("span", "plus-feature-words");
    words.append(plusEl("b", "", feature.title), plusEl("small", "", feature.text()));
    item.append(plusSvg(feature.icon), words);
    list.append(item);
  });

  const parts = [close, emblem, title, lead, list];
  if (active) {
    const done = plusEl("button", "save-button game-button plus-cta", gift ? "Let's grow" : "Keep growing");
    done.type = "button";
    done.addEventListener("click", () => closePlusDialog());
    parts.push(done);
  } else {
    const price = plusEl("p", "plus-price");
    price.append(plusEl("b", "", "39 kr"), document.createTextNode(" a month "),
      plusEl("span", "plus-soon", "Coming soon"));
    const wish = plusEl("button", "save-button game-button plus-cta");
    wish.type = "button";
    const status = plusEl("p", "plus-status");
    status.setAttribute("role", "status");
    const showWished = () => {
      wish.textContent = "You're on the list";
      wish.disabled = true;
      wish.classList.add("is-wished");
    };
    if (plusState?.wished) showWished();
    else wish.textContent = "I want Plus";
    wish.addEventListener("click", async () => {
      wish.disabled = true;
      status.textContent = "";
      try {
        const response = await fetch("/api/progress-tree", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "plus_wish" }),
        });
        const result = await readApiResponse(response, "Osiris Plus");
        if (!response.ok) throw new Error(result.error || "Could not save that.");
        if (result.plus) plusState = result.plus;
        showWished();
        status.textContent = "We'll tell you when Plus opens.";
      } catch (error) {
        wish.disabled = false;
        status.textContent = error.message;
      }
    });
    const free = plusEl("p", "plus-free",
      "Check-ins, streaks, orbs, friends and your network stay free.");
    parts.push(price, wish, status, free);
  }
  if (gift) {
    // A burst of gold sparks behind the emblem.
    const sparks = plusEl("span", "plus-gift-sparks");
    sparks.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 12; index += 1) {
      const spark = plusEl("i");
      spark.style.setProperty("--a", `${index * 30}deg`);
      sparks.append(spark);
    }
    parts.splice(1, 0, sparks);
  }
  plusDialog.replaceChildren(...parts);
  plusDialog.classList.toggle("is-active", active);
  plusDialog.classList.toggle("is-gift", gift);
};

// Opens the Plus screen. `feature` ("goals", "evolve", ...) is the lock that
// was tapped; that row pulses so you see why the screen opened.
const openPlus = (feature = null, gift = false) => {
  renderPlusDialog(feature, gift);
  plusDialog.classList.remove("is-closing");
  if (!plusDialog.open) plusDialog.showModal();
  plusDialog.querySelector(".plus-cta")?.focus();
};

const closePlusDialog = () => {
  if (!plusDialog.open || plusDialog.classList.contains("is-closing")) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    plusDialog.close();
    return;
  }
  plusDialog.classList.add("is-closing");
  window.setTimeout(() => {
    plusDialog.classList.remove("is-closing");
    plusDialog.close();
  }, 180);
};

closeOnOutsideTap(plusDialog, closePlusDialog);
plusDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePlusDialog();
});

// ---- Locks on buttons ----

// Which feature each button needs, and when it is locked.
const plusLocks = [
  { selector: "#tree-start-new", feature: "goals" },
  { selector: "#evolve-new-tree", feature: "goals" },
  { selector: "#evolve-yes", feature: "evolve" },
  { selector: "#review-button", feature: "review" },
  { selector: "#tree-adjust", feature: "coach" },
  { selector: "#review-adjust", feature: "coach" },
  { selector: "#tree-chat-send", feature: "coach" },
];

const plusIsLocked = (feature) => {
  if (!plusState || plusState.active) return false;
  if (feature === "goals") return plusGoalCount >= plusState.max_goals;
  if (feature === "coach") return plusState.coach_left === 0;
  return feature === "evolve" || feature === "review";
};

const renderPlusLocks = () => {
  for (const lock of plusLocks) {
    const button = document.querySelector(lock.selector);
    if (!button) continue;
    const locked = plusIsLocked(lock.feature);
    // The "Plus" pill is drawn by CSS (.is-plus-locked::after in
    // plus.css), so it stays when other scripts change the button's text.
    button.classList.toggle("is-plus-locked", locked);
    if (locked) button.setAttribute("aria-description", "Part of Osiris Plus");
    else button.removeAttribute("aria-description");
  }
};

// A tap on a locked button opens the Plus screen instead. This listens on
// the whole page in the capture phase, so it runs before the button's own
// click handler.
document.addEventListener("click", (event) => {
  const button = event.target.closest?.(".is-plus-locked");
  if (!button) return;
  const lock = plusLocks.find((entry) => button.matches(entry.selector));
  if (!lock) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openPlus(lock.feature);
}, true);

// Enter in the coach chat sends the form without a click.
document.addEventListener("submit", (event) => {
  if (event.target?.id !== "tree-chat-form" || !plusIsLocked("coach")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  openPlus("coach");
}, true);

// "3 free messages left today" under the coach chat, as dots.
const plusCoachMeter = plusEl("p", "plus-coach-meter");
plusCoachMeter.hidden = true;
document.querySelector("#tree-chat-form")?.append(plusCoachMeter);

const renderPlusCoachMeter = () => {
  const limit = plusState?.coach_limit;
  if (!plusState || plusState.active || !limit) {
    plusCoachMeter.hidden = true;
    return;
  }
  const left = plusState.coach_left ?? limit;
  const dots = plusEl("span", "plus-coach-dots");
  for (let index = 0; index < limit; index += 1) {
    dots.append(plusEl("i", index < left ? "is-left" : ""));
  }
  const words = left === 0
    ? "No free coach messages left today"
    : `${left} free coach ${left === 1 ? "message" : "messages"} left today`;
  plusCoachMeter.replaceChildren(dots, plusEl("span", "", words));
  plusCoachMeter.hidden = false;
};

// Settings > Osiris Plus.
const plusSettingsStatus = document.querySelector("#plus-settings-status");
document.querySelector("#plus-settings-open")?.addEventListener("click", () => openPlus());

const renderPlusSettings = () => {
  if (!plusSettingsStatus || !plusState) return;
  plusSettingsStatus.textContent = plusState.active
    ? "You have Plus. Everything is unlocked."
    : `Free plan: ${plusState.free_goals} goals and ${plusState.coach_limit} coach messages a day.`;
};

// Called by renderProgressTree (goals.js) with every new tree.
const renderPlus = (tree) => {
  if (!tree?.plus) return;
  plusState = tree.plus;
  plusGoalCount = Array.isArray(tree.goals) ? tree.goals.length : 0;
  renderPlusLocks();
  renderPlusCoachMeter();
  renderPlusSettings();
  if (plusState.active && plusState.new_gift) showPlusGiftWhenClear();
};

// ---- "A gift for you!" (Plus given by the owner) ----
//
// Shown once, when nothing else is on screen (the startup logo, the intro,
// a lesson or another dialog), then the server remembers it was seen.

let plusGiftShown = false;
const showPlusGiftWhenClear = () => {
  if (plusGiftShown) return;
  const busy = document.querySelector("#startup-screen, dialog[open]");
  if (busy) {
    window.setTimeout(showPlusGiftWhenClear, 1200);
    return;
  }
  plusGiftShown = true;
  openPlus(null, true);
  plusDialog.addEventListener("close", () => {
    fetch("/api/progress-tree", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "plus_gift_seen" }),
    }).catch(() => { /* it shows again next time, that's fine */ });
  }, { once: true });
};

// ---- The ad screen after the daily task (free accounts only) ----
//
// Like other free apps: once a day, after your daily task, a short screen
// that can be closed after a few seconds. For now it only shows Osiris
// Plus itself. A real ad network could later fill the same screen.

const plusAdDialog = document.createElement("dialog");
plusAdDialog.className = "plus-ad";
plusAdDialog.setAttribute("aria-label", "Ad");
document.body.append(plusAdDialog);

let plusAdTimer = null;

const closePlusAd = () => {
  window.clearInterval(plusAdTimer);
  if (plusAdDialog.open) plusAdDialog.close();
};

const showPlusAd = () => {
  try { localStorage.setItem(PLUS_AD_DAY_KEY, localDay()); } catch { /* storage may be blocked */ }
  const tag = plusEl("span", "plus-ad-tag", "Ad");
  const skip = plusEl("button", "plus-ad-skip");
  skip.type = "button";
  skip.disabled = true;
  const ring = plusSvg('<svg viewBox="0 0 36 36"><circle class="plus-ad-track" cx="18" cy="18" r="15"/><circle class="plus-ad-left" cx="18" cy="18" r="15"/></svg>', "plus-ad-ring");
  const count = plusEl("b", "plus-ad-count", String(PLUS_AD_SECONDS));
  skip.append(ring, count);
  skip.setAttribute("aria-label", `Close in ${PLUS_AD_SECONDS} seconds`);
  skip.addEventListener("click", closePlusAd);

  const emblem = plusSvg(PLUS_EMBLEM, "plus-emblem is-big");
  const title = plusEl("h2", "plus-ad-title", "Skip this screen forever");
  const perks = plusEl("ul", "plus-ad-perks");
  for (const feature of PLUS_FEATURES.slice(0, 4)) {
    const item = plusEl("li");
    item.append(plusSvg(feature.icon), plusEl("span", "", feature.title));
    perks.append(item);
  }
  const cta = plusEl("button", "save-button game-button plus-cta", "Get Osiris Plus");
  cta.type = "button";
  cta.addEventListener("click", () => {
    closePlusAd();
    openPlus("ads");
  });
  const later = plusEl("button", "plus-ad-later", "No thanks");
  later.type = "button";
  later.disabled = true;
  later.addEventListener("click", closePlusAd);

  plusAdDialog.replaceChildren(tag, skip, emblem, title, perks, cta, later);
  plusAdDialog.style.setProperty("--ad-seconds", `${PLUS_AD_SECONDS}s`);
  plusAdDialog.showModal();
  cta.focus();

  let left = PLUS_AD_SECONDS;
  plusAdTimer = window.setInterval(() => {
    left -= 1;
    count.textContent = String(Math.max(left, 0));
    if (left > 0) {
      skip.setAttribute("aria-label", `Close in ${left} seconds`);
      return;
    }
    window.clearInterval(plusAdTimer);
    skip.disabled = false;
    later.disabled = false;
    skip.classList.add("is-ready");
    count.textContent = "×";
    skip.setAttribute("aria-label", "Close");
  }, 1000);
};

// Escape only works once the countdown is over.
plusAdDialog.addEventListener("cancel", (event) => {
  if (plusAdDialog.querySelector(".plus-ad-skip")?.disabled) event.preventDefault();
  else window.clearInterval(plusAdTimer);
});

// Waits until the step lesson and the orb are closed, so the ad never
// covers the moment you finish something.
const showPlusAdWhenClear = () => {
  const busy = document.querySelector("dialog.lesson[open], dialog.orb-dialog[open], dialog.plus-dialog[open], dialog.reminder-ask[open]");
  if (busy) {
    // The orb opens a moment after the lesson closes (js/topaz.js), so
    // wait a little longer than that before looking again.
    busy.addEventListener("close", () => window.setTimeout(showPlusAdWhenClear, 1500), { once: true });
    return;
  }
  if (!plusAdDialog.open) showPlusAd();
};

const plusAdShownToday = () => {
  try { return localStorage.getItem(PLUS_AD_DAY_KEY) === localDay(); } catch { return false; }
};

// No ads in someone's first week: they should fall for Osiris before
// anything asks them to pay. The week counts from their first finished
// daily step (the oldest check-in).
const PLUS_AD_FREE_DAYS = 7;
const plusInFirstWeek = () => {
  const days = (progressTreeState?.checkins || []).map((checkin) => checkin.day).filter(Boolean).sort();
  if (!days.length) return true;
  return daysBetween(days[0], localDay()) < PLUS_AD_FREE_DAYS;
};

// streak.js says "osiris:streak" each time the streak is drawn. When today
// turns from not done to done, the daily task was just finished.
let plusDoneToday = null;
document.addEventListener("osiris:streak", (event) => {
  const done = Boolean(event.detail?.checkedInToday);
  const justDone = plusDoneToday === false && done;
  plusDoneToday = done;
  if (!justDone || !plusState || plusState.active || plusAdShownToday() || plusInFirstWeek()) return;
  window.setTimeout(showPlusAdWhenClear, 900);
});
