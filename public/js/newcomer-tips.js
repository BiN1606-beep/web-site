// ---- Quick tips for newcomers ----
// Four tiny tips, each shown once, the first time someone reaches that part
// of the app: a glowing ring around the real button and a bubble with one
// short line. "Got it" (or tapping the button itself) closes a tip for
// good; "Skip tips" turns all of them off. Nothing here goes to the server:
// what you've seen is kept in this browser (localStorage).
//
// Tips teach by pointing, not by a long tour at the start, so they stay
// out of the way of the first-day flow: they never show while a dialog,
// sheet, the lesson, the orb, the reminder ask or the "Start here" bubble
// (js/goal-born.js) is open, at most two show per visit, and there is a
// pause between them.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

const TIPS_SEEN_KEY = "osiris-tips-seen";
const TIPS_OFF_KEY = "osiris-tips-off";
const TIPS_PER_VISIT = 2;
// Quiet time after the page opens and after each tip, so tips never land
// on top of something else that is just arriving (the profile offer, the
// orb after a lesson, the app chip).
const TIPS_FIRST_WAIT = 4000;
const TIPS_GAP = 6000;

const tipVisible = (element) => {
  if (!element || element.hidden || !element.isConnected) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
};

const tipStreakLit = () => streakFlame.classList.contains("is-lit") && !streakFlame.hidden;

// In the order they are offered. `ready` says when the tip makes sense.
const NEWCOMER_TIPS = [
  {
    id: "goal",
    target: () => document.querySelector("#home-goal-pill"),
    text: "Your goal lives here. Tap it for today's step.",
    ready: (target) => !target.classList.contains("is-empty"),
  },
  {
    id: "flame",
    target: () => streakFlame,
    text: "Finish a step every day to keep your flame alive.",
    ready: () => tipStreakLit(),
  },
  {
    id: "topaz",
    target: () => document.querySelector(".topaz-chip"),
    text: "Orbs give topaz. Spend it on streak freezes.",
    ready: () => (topazState?.balance || 0) > 0,
  },
  {
    id: "together",
    target: () => document.querySelector("#net-switch-button"),
    text: "Grow a network together with a friend.",
    // Only after the first finished step, so day one stays about you.
    ready: () => newcomerTipSeen("flame") || tipStreakLit(),
  },
];

const readTipsSeen = () => {
  try {
    const seen = JSON.parse(localStorage.getItem(TIPS_SEEN_KEY) || "[]");
    return Array.isArray(seen) ? seen : [];
  } catch {
    return [];
  }
};
const newcomerTipSeen = (id) => readTipsSeen().includes(id);
const rememberTipSeen = (id) => {
  try {
    localStorage.setItem(TIPS_SEEN_KEY, JSON.stringify([...new Set([...readTipsSeen(), id])]));
  } catch { /* storage may be blocked; the tip may come back next visit */ }
};
const tipsTurnedOff = () => {
  try { return localStorage.getItem(TIPS_OFF_KEY) === "yes"; } catch { return false; }
};

// Something else has the screen: a dialog (lesson, orb, reminder ask,
// profile, Plus...), an open sheet or card, the intro, or the "Start
// here" bubble from a new goal.
const tipsBlocked = () => document.querySelector("dialog[open]") !== null
  || document.querySelector(".goal-born-hint, .install-sheet[open]") !== null
  || homeApp.classList.contains("is-panel-open")
  || (typeof network !== "undefined" && network.selected)
  || (document.documentElement.classList.contains("show-startup") && document.querySelector("#startup-screen") !== null)
  || document.visibilityState !== "visible";

const tipLayer = { ring: null, bubble: null, tip: null, target: null };
let tipsShownThisVisit = 0;
let tipQuietUntil = Date.now() + TIPS_FIRST_WAIT;

// Ring around the button, bubble above or below it with an arrow that
// points at its middle. Called on every check, so it follows the button.
const placeTip = () => {
  const { ring, bubble, target } = tipLayer;
  if (!ring || !target) return;
  const box = target.getBoundingClientRect();
  const pad = 6;
  ring.style.left = `${box.left - pad}px`;
  ring.style.top = `${box.top - pad}px`;
  ring.style.width = `${box.width + pad * 2}px`;
  ring.style.height = `${box.height + pad * 2}px`;
  const radius = getComputedStyle(target).borderRadius;
  ring.style.borderRadius = radius && radius !== "0px" ? `calc(${radius} + ${pad}px)` : "14px";

  const below = box.top + box.height / 2 < window.innerHeight / 2;
  bubble.classList.toggle("is-below", below);
  const width = bubble.offsetWidth;
  const margin = 10;
  const middle = box.left + box.width / 2;
  const left = Math.min(window.innerWidth - width - margin, Math.max(margin, middle - width / 2));
  bubble.style.left = `${left}px`;
  bubble.style.setProperty("--arrow-x", `${Math.min(width - 22, Math.max(22, middle - left))}px`);
  if (below) {
    bubble.style.top = `${box.bottom + pad + 14}px`;
    bubble.style.bottom = "";
  } else {
    bubble.style.top = "";
    bubble.style.bottom = `${window.innerHeight - box.top + pad + 14}px`;
  }
};

const removeTipLayer = () => {
  const { ring, bubble, target } = tipLayer;
  target?.removeEventListener("click", onTipTargetTap, true);
  for (const element of [ring, bubble]) {
    if (!element) continue;
    element.classList.add("is-leaving");
    window.setTimeout(() => element.remove(), 260);
  }
  tipLayer.ring = null;
  tipLayer.bubble = null;
  tipLayer.tip = null;
  tipLayer.target = null;
};

// Done with this tip: it never shows again.
const finishTip = () => {
  if (!tipLayer.tip) return;
  rememberTipSeen(tipLayer.tip.id);
  removeTipLayer();
  tipQuietUntil = Date.now() + TIPS_GAP;
};

// Tapping the button the tip points at does what it always does, and
// counts as "got it".
function onTipTargetTap() {
  finishTip();
}

const skipAllTips = () => {
  try { localStorage.setItem(TIPS_OFF_KEY, "yes"); } catch { /* storage may be blocked */ }
  removeTipLayer();
};

const showTip = (tip, target) => {
  const ring = createElement("div", "newcomer-tip-ring");
  ring.setAttribute("aria-hidden", "true");

  const bubble = createElement("div", "newcomer-tip");
  bubble.setAttribute("role", "status");
  const index = NEWCOMER_TIPS.indexOf(tip);
  const dots = createElement("span", "newcomer-tip-dots");
  dots.setAttribute("aria-hidden", "true");
  NEWCOMER_TIPS.forEach((item, at) => {
    const dot = createElement("i");
    if (at === index) dot.className = "is-now";
    else if (newcomerTipSeen(item.id)) dot.className = "is-done";
    dots.append(dot);
  });
  const text = createElement("p", "newcomer-tip-text", tip.text);
  const ok = createElement("button", "newcomer-tip-ok", "Got it");
  ok.type = "button";
  ok.addEventListener("click", () => {
    window.osirisNative?.haptic("tap");
    finishTip();
  });
  const skip = createElement("button", "newcomer-tip-skip", "Skip tips");
  skip.type = "button";
  skip.addEventListener("click", skipAllTips);
  const row = createElement("div", "newcomer-tip-row");
  row.append(dots, skip, ok);
  bubble.append(text, row);

  document.body.append(ring, bubble);
  Object.assign(tipLayer, { ring, bubble, tip, target });
  target.addEventListener("click", onTipTargetTap, true);
  placeTip();
  tipsShownThisVisit += 1;
};

// Shows a tip by its id right away (Dev tools uses this to preview one).
// Returns false when its button isn't on screen.
const previewNewcomerTip = (id) => {
  const tip = NEWCOMER_TIPS.find((item) => item.id === id);
  const target = tip?.target();
  if (!tip || !tipVisible(target)) return false;
  removeTipLayer();
  showTip(tip, target);
  return true;
};

const resetNewcomerTips = () => {
  try {
    localStorage.removeItem(TIPS_SEEN_KEY);
    localStorage.removeItem(TIPS_OFF_KEY);
  } catch { /* storage may be blocked */ }
  tipsShownThisVisit = 0;
  tipQuietUntil = Date.now() + 1500;
};

const checkNewcomerTips = () => {
  if (tipLayer.tip) {
    // Tucked away (not "seen") while something opens on top or the button
    // goes away; it comes back once the screen is calm again.
    if (tipsBlocked() || !tipVisible(tipLayer.target)) {
      removeTipLayer();
      tipsShownThisVisit -= 1;
      tipQuietUntil = Date.now() + 1500;
    } else {
      placeTip();
    }
    return;
  }
  if (tipsTurnedOff() || tipsShownThisVisit >= TIPS_PER_VISIT || Date.now() < tipQuietUntil || tipsBlocked()) return;
  const seen = readTipsSeen();
  for (const tip of NEWCOMER_TIPS) {
    if (seen.includes(tip.id)) continue;
    const target = tip.target();
    if (tipVisible(target) && tip.ready(target)) {
      showTip(tip, target);
      return;
    }
  }
};

// A light check twice a second; placing the bubble again on resize and
// scroll keeps it glued to its button in between.
window.setInterval(checkNewcomerTips, 500);
window.addEventListener("resize", placeTip);
window.addEventListener("scroll", placeTip, true);
