// Daily streak and streak freezes. The pure functions here are tested by tests/unit/streak_test.mjs.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

// ---- Daily streak ----
// Like Duolingo: finishing today's step is what keeps the streak. The
// server saves that as the day's check-in ("Finished step: ..."), one per
// day as "YYYY-MM-DD" in the user's own time zone. Everything here works on those date strings,
// so daylight-saving changes and time zones can't shift a day.

// Today (or another moment) as "YYYY-MM-DD" in the local time zone.
const localDay = (date = new Date()) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, "0"),
  String(date.getDate()).padStart(2, "0"),
].join("-");

// Whole days between two "YYYY-MM-DD" dates (later minus earlier).
// Both are read as UTC midnight, where every day is exactly 24 hours.
const dayNumber = (day) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86400000;
const daysBetween = (earlier, later) => Math.round(dayNumber(later) - dayNumber(earlier));
const shiftDay = (day, offset) => new Date((dayNumber(day) + offset) * 86400000).toISOString().slice(0, 10);

// How many missed days make the network fully wilted.
const FULL_WILT_DAYS = 5;

// Streak freezes: every FREEZE_EVERY days in a row earns one, and you
// can hold up to MAX_FREEZES. A missed day uses one up automatically,
// so the streak survives (it doesn't grow that day) and the network
// doesn't wilt. One sick day shouldn't wipe out a 40-day streak.
const FREEZE_EVERY = 7;
const MAX_FREEZES = 2;

// Streak freezes can also be bought with topaz gems (public/js/topaz.js).
// You can hold up to MAX_BOUGHT_FREEZES of those. Earned freezes are used
// up first, because bought ones cost you something. lua/osiris/topaz.lua
// runs the same replay to check the limit before a purchase.
const MAX_BOUGHT_FREEZES = 3;

// Works out the streak by replaying every day from the first check-in
// to today. Only the days of bought freezes are stored: the same days
// always give the same result, so there's nothing to get out of sync.
// purchases are the days ("YYYY-MM-DD") freezes were bought on; a freeze
// covers missed days from the day it was bought, never earlier ones.
//  current: the streak now. Today counts once you've checked in, and a
//           missing today doesn't break anything until the day is over.
//  best:    the longest streak ever.
//  missed:  missed days in a row that no freeze covered (for wilting).
//  freezes: earned freezes you hold now.
//  boughtFreezes: bought freezes you hold now.
//  frozenDays: the days a freeze was used on.
const computeStreak = (checkins, today = localDay(), purchases = []) => {
  const days = new Set(checkins.map((checkin) => checkin.day).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)));
  const first = [...days].filter((day) => day <= today).sort()[0];
  const frozenDays = new Set();
  let current = 0;
  let best = 0;
  let freezes = 0;
  let missed = 0;
  // Bought freezes, sorted, waiting for their day to come.
  const bought = (Array.isArray(purchases) ? purchases : [])
    .filter((day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)).sort();
  let boughtFreezes = first ? 0 : bought.length;
  let nextBought = 0;
  if (first) {
    for (let day = first; day <= today; day = shiftDay(day, 1)) {
      while (nextBought < bought.length && bought[nextBought] <= day) {
        boughtFreezes += 1;
        nextBought += 1;
      }
      if (days.has(day)) {
        current += 1;
        missed = 0;
        if (current % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
      } else if (day === today) {
        // Today is still open.
      } else if (current > 0 && freezes > 0) {
        freezes -= 1;
        frozenDays.add(day);
      } else if (current > 0 && boughtFreezes > 0) {
        // Only while there is a streak to save: a bought freeze isn't
        // wasted on a day when the streak is already 0.
        boughtFreezes -= 1;
        frozenDays.add(day);
      } else {
        current = 0;
        missed += 1;
      }
      best = Math.max(best, current);
    }
  }
  return {
    current,
    best,
    missed,
    freezes,
    boughtFreezes,
    frozenDays,
    checkedInToday: days.has(today),
    days,
    todayNote: checkins.find((checkin) => checkin.day === today)?.note || "",
  };
};

// The flame in the header. Grey until today's step is done, then it
// lights up and glows. It gives a little burst on the moment it lights.
const renderStreakFlame = (streak) => {
  const wasLit = streakFlame.classList.contains("is-lit");
  streakFlame.hidden = false;
  streakFlame.classList.toggle("is-lit", streak.checkedInToday);
  streakFlame.classList.toggle("is-wilting", streak.missed > 0);
  streakFlameCount.textContent = String(streak.current);
  if (streak.checkedInToday && !wasLit && streakFlame.dataset.shown) {
    streakFlame.classList.remove("is-lighting");
    void streakFlame.offsetWidth;
    streakFlame.classList.add("is-lighting");
  }
  streakFlame.dataset.shown = "true";
  const days = `${streak.current} day${streak.current === 1 ? "" : "s"}`;
  streakFlame.setAttribute("aria-label", streak.checkedInToday
    ? `${days} streak. Today's step is done.`
    : `${days} streak. Finish today's step to keep it.`);
  streakFlame.title = streak.checkedInToday ? "Streak kept today" : "Finish today's step to light it";
};

const renderStreak = (tree) => {
  const checkins = Array.isArray(tree?.checkins) ? tree.checkins : [];
  const today = localDay();
  const streak = computeStreak(checkins, today, tree?.topaz?.purchases);
  const wilt = Math.min(streak.missed, FULL_WILT_DAYS) / FULL_WILT_DAYS;
  netStage.style.setProperty("--wilt", String(wilt));
  streakCard.classList.toggle("is-wilting", streak.missed > 0);
  // A dot on the Today tab until today's step is done.
  setPanelTabDot("today", !streak.checkedInToday);

  // The number gives a little bump when the streak grows.
  if (Number(streakCount.textContent) < streak.current && streakCount.dataset.shown) {
    streakCount.classList.remove("is-bumping");
    void streakCount.offsetWidth;
    streakCount.classList.add("is-bumping");
  }
  streakCount.dataset.shown = "true";
  streakCount.textContent = String(streak.current);
  streakCountLabel.textContent = "day streak";
  const allFreezes = streak.freezes + streak.boughtFreezes;
  streakBest.textContent = [
    allFreezes ? `${allFreezes} ${allFreezes === 1 ? "freeze" : "freezes"}` : "",
    streak.best > streak.current ? `Best: ${streak.best}` : "",
  ].filter(Boolean).join(" · ");
  streakBest.title = `Every ${FREEZE_EVERY} days in a row earns a freeze (you can hold ${MAX_FREEZES}). A freeze covers one missed day. You can also buy freezes with topaz.`;

  streakWeek.replaceChildren();
  for (let offset = -6; offset <= 0; offset += 1) {
    const day = shiftDay(today, offset);
    const item = document.createElement("li");
    item.className = "streak-day";
    item.classList.toggle("is-done", streak.days.has(day));
    item.classList.toggle("is-frozen", streak.frozenDays.has(day));
    item.classList.toggle("is-today", offset === 0);
    const weekday = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
    const dayState = streak.days.has(day) ? "step done" : streak.frozenDays.has(day) ? "covered by a freeze" : "no check-in";
    item.setAttribute("aria-label", `${new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" })}: ${dayState}`);
    const dot = document.createElement("span");
    dot.className = "streak-dot";
    item.append(dot, document.createTextNode(weekday));
    streakWeek.append(item);
  }

  renderStreakFlame(streak);
  renderTopaz(tree?.topaz, streak);
  // Lets the phone app book its reminders around today's check-in
  // (js/reminders.js). Nothing listens to this in a browser.
  document.dispatchEvent(new CustomEvent("osiris:streak", {
    detail: { checkedInToday: streak.checkedInToday, current: streak.current, everCheckedIn: checkins.length > 0, days: [...streak.days] },
  }));
  return streak;
};


// Tapping the flame opens your goal card on Progress, where the week of
// streak days and the freezes are.
streakFlame.addEventListener("click", () => {
  if (network.selected) selectNetworkNode(null);
  showPanelTab("progress");
  setHomePanelOpen(true);
});
