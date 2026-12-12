// Dev tools: a panel for the site owner to see everything about their own
// account and push it back and forth while testing (set the streak, skip a
// day, jump to any step, clear follows, grow a shared tree, ...).
//
// Only the accounts in lua/debug_menu_email.txt can use it. The server
// checks that on every call (lua/osiris/devtools.lua answers 403 to anyone
// else); the Settings button is only shown when the progress tree says
// "dev: true", and the "ä" key just asks the server.
//
// How it works: GET /api/dev gives a "snapshot" of the account, and the
// panel draws it as cards. Each button POSTs { action, ... } and the answer
// carries a fresh snapshot, so the panel always shows what is really saved.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

const devBody = document.querySelector("#dev-body");
const devWho = document.querySelector("#dev-who");
const devToast = document.querySelector("#dev-toast");
const devTabs = [...document.querySelectorAll(".dev-tab")];
const devToolsButton = document.querySelector("#open-dev-tools");
const DEV_TAB_STORAGE = "osiris-dev-tab";

let devSnapshot = null;
let devTab = "goals";
let devBusy = false;
let devToastTimer = null;
// Search results per search action ("plus_find" -> { query, people }), kept
// while the panel is open so the list stays after a button is tapped.
const devFound = new Map();

// ---- Small helpers ----

// Builds an element: devEl("div", { class: "x", text: "hi" }, child, ...).
const devEl = (tag, options = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "onclick") node.addEventListener("click", value);
    else if (key in node && typeof value !== "string") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter(Boolean));
  return node;
};

const showDevToast = (message, isError = false) => {
  devToast.textContent = message;
  devToast.classList.toggle("is-error", isError);
  devToast.classList.remove("is-shown");
  void devToast.offsetWidth;
  devToast.classList.add("is-shown");
  window.clearTimeout(devToastTimer);
  devToastTimer = window.setTimeout(() => devToast.classList.remove("is-shown"), 2600);
};

// Called by goals.js after loading the tree: only dev accounts see the
// Settings button.
const showDevToolsButton = (isDev) => {
  if (devToolsButton) devToolsButton.hidden = !isDev;
  const developerSection = document.querySelector("#developer-section");
  if (developerSection) developerSection.hidden = !isDev;
};

// ---- Talking to the server ----

const fetchDevSnapshot = async () => {
  const response = await fetch(`/api/dev?today=${localDay()}`, { cache: "no-store" });
  const result = await readApiResponse(response, "Dev tools");
  if (!response.ok) {
    const error = new Error(result.error || "Could not load dev tools.");
    error.status = response.status;
    throw error;
  }
  return result.snapshot;
};

// After an action the rest of the page should show the new state too.
const refreshPageAfterDev = (result) => {
  // Only keys this page itself saves, so an action can't clear others.
  if (result.forget === "osiris_plus_ad_day") {
    try { localStorage.removeItem(result.forget); } catch { /* storage may be blocked */ }
  }
  if (result.reload) {
    window.setTimeout(() => window.location.reload(), 700);
    return;
  }
  loadProgressTree();
  if (typeof refreshCommunityCounts === "function") refreshCommunityCounts();
};

// Runs one server action. Actions on the progress tree itself (restart the
// interview) go through /api/progress-tree so the page redraws the same
// way it does normally.
const runDevAction = async (body, button) => {
  if (devBusy) return;
  devBusy = true;
  button?.classList.add("is-working");
  // A search keeps the panel bright so typing doesn't flicker.
  if (!body.query) devBody.classList.add("is-busy");
  try {
    let result;
    if (body.via === "progress") {
      await postProgressTree({ action: body.action });
      devSnapshot = await fetchDevSnapshot();
      result = { message: body.done };
    } else {
      const response = await fetch("/api/dev", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, today: localDay() }),
      });
      result = await readApiResponse(response, "Dev tools");
      if (!response.ok) throw new Error(result.error || "That did not work.");
      devSnapshot = result.snapshot;
    }
    if (result.found) devFound.set(body.action, { query: body.query, people: result.found });
    renderDevTools();
    if (result.message || !result.found) showDevToast(result.message || "Done");
    if (!result.found) refreshPageAfterDev(result);
    return result;
  } catch (error) {
    showDevToast(error.message, true);
    return null;
  } finally {
    devBusy = false;
    button?.classList.remove("is-working");
    devBody.classList.remove("is-busy");
  }
};

// ---- Building blocks for the cards ----

// A big number with a small label under it.
const devStat = (value, label, tone = "") => devEl("div", { class: `dev-stat ${tone}` },
  devEl("strong", { text: String(value) }),
  devEl("span", { text: label }));

const devStats = (...stats) => devEl("div", { class: "dev-stats" }, ...stats);

// A button that runs an action. Dangerous ones need a second tap within
// three seconds ("Tap again"), so nothing is wiped by accident and there's
// no pop-up to click through.
const devButton = (label, body, { danger = false, big = false } = {}) => {
  const button = devEl("button", {
    class: `dev-button${danger ? " is-danger" : ""}${big ? " is-big" : ""}`,
    type: "button",
    text: label,
  });
  let armTimer = null;
  button.addEventListener("click", () => {
    if (danger && !button.classList.contains("is-armed")) {
      button.classList.add("is-armed");
      button.textContent = "Tap again";
      armTimer = window.setTimeout(() => {
        button.classList.remove("is-armed");
        button.textContent = label;
      }, 3000);
      return;
    }
    window.clearTimeout(armTimer);
    button.classList.remove("is-armed");
    button.textContent = label;
    if (typeof body === "function") body(button);
    else runDevAction(body, button);
  });
  return button;
};

const devButtons = (...buttons) => devEl("div", { class: "dev-buttons" }, ...buttons);

const devCard = (title, ...children) => devEl("section", { class: "dev-card" },
  devEl("h2", { text: title }), ...children);

// A yes/no shown as a filled or empty dot.
const devFlag = (on, label) => devEl("span", { class: `dev-flag${on ? " is-on" : ""}`, text: label });

const devShortDate = (value) => (value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-");

// ---- The tabs ----

const renderGoalsTab = (snapshot) => {
  const goals = snapshot.goals.filter((goal) => !goal.interview);
  const active = snapshot.goals.find((goal) => goal.active);
  const finished = goals.filter((goal) => goal.total > 0 && goal.done >= goal.total).length;
  const cards = [];

  cards.push(devStats(
    devStat(`${goals.length}/8`, "goals"),
    devStat(snapshot.steps_finished, "steps done"),
    devStat(finished, "finished", finished ? "is-gold" : ""),
  ));

  if (active && !active.interview) {
    // One dot per step: tap a dot to jump there. Done steps are filled.
    const dots = devEl("div", { class: "dev-steps", role: "group", "aria-label": "Jump to a step" });
    for (let step = 0; step <= active.total; step += 1) {
      const isEnd = step === active.total;
      dots.append(devEl("button", {
        class: `dev-step${step < active.done ? " is-done" : ""}${step === active.done ? " is-current" : ""}${isEnd ? " is-end" : ""}`,
        type: "button",
        text: isEnd ? "End" : String(step + 1),
        title: isEnd ? "Finish the goal" : `Go to step ${step + 1}`,
        onclick: (event) => runDevAction({ action: "set_step", step }, event.currentTarget),
      }));
    }
    cards.push(devCard(active.title || "Active goal",
      devEl("p", { class: "dev-hint", text: `Step ${Math.min(active.done + 1, active.total)} of ${active.total}${active.done >= active.total ? " · finished" : ""}. Tap a dot to jump.` }),
      dots,
      devButtons(
        devButton("Back to start", { action: "set_step", step: 0 }),
        devButton("Next step", { action: "set_step", step: active.done + 1 }),
        devButton("Finish goal", { action: "set_step", step: active.total }),
      )));
  } else {
    cards.push(devCard("Active goal", devEl("p", { class: "dev-hint", text: active ? "In the interview, no steps yet." : "No goal yet." })));
  }

  if (goals.length) {
    const list = devEl("ul", { class: "dev-list" });
    for (const goal of goals) {
      const percent = goal.total ? Math.round((goal.done / goal.total) * 100) : 0;
      list.append(devEl("li", { class: goal.active ? "is-active" : "" },
        devEl("span", { class: "dev-list-title", text: goal.title || "Untitled" }),
        devEl("span", { class: "dev-bar" }, devEl("span", { style: `width: ${percent}%` })),
        devEl("span", { class: "dev-list-meta", text: `${goal.done}/${goal.total}${goal.grows_from ? " · sprout" : ""}` })));
    }
    cards.push(devCard("All goals", list));
  }

  cards.push(devCard("Start over",
    devEl("p", { class: "dev-hint", text: "Deletes every goal and opens the goal interview." }),
    devButtons(devButton("Restart interview", {
      via: "progress", action: "debug_reset", done: "All goals removed",
    }, { danger: true }))));
  cards.push(renderWaitingLinesCard());
  return cards;
};

// Every fun line the goal interview shows while it waits out a "too many
// requests" pause (PATIENCE_LINES in js/goals.js). "Play" swaps them in
// the card like the interview does.
const renderWaitingLinesCard = () => {
  const screen = devEl("p", { class: "dev-waiting-line", text: PATIENCE_LINES[0] });
  let timer = null;
  let index = 0;
  const play = devEl("button", {
    class: "dev-button",
    type: "button",
    text: "Play",
    onclick: () => {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
        play.textContent = "Play";
        return;
      }
      play.textContent = "Stop";
      timer = window.setInterval(() => {
        if (!screen.isConnected) {
          window.clearInterval(timer);
          return;
        }
        index = (index + 1) % PATIENCE_LINES.length;
        screen.textContent = PATIENCE_LINES[index];
        screen.classList.remove("is-new-line");
        void screen.offsetWidth;
        screen.classList.add("is-new-line");
      }, 1400);
    },
  });
  const list = devEl("ol", { class: "dev-waiting-list" },
    ...PATIENCE_LINES.map((line) => devEl("li", { text: line })));
  return devCard(`Waiting lines (${PATIENCE_LINES.length})`,
    devEl("p", { class: "dev-hint", text: "Shown under an interview question while the coach waits out a short limit." }),
    screen, devButtons(play), list);
};

const renderStreakTab = (snapshot) => {
  const today = localDay();
  const streak = computeStreak(snapshot.checkins, today);
  const cards = [];

  cards.push(devStats(
    devStat(streak.current, "streak", streak.current ? "is-gold" : ""),
    devStat(streak.best, "best"),
    devStat(streak.freezes, "freezes", streak.freezes ? "is-blue" : ""),
    devStat(streak.missed, "missed", streak.missed ? "is-red" : ""),
  ));

  // The last 4 weeks, oldest first. Tap a day to add or remove a check-in.
  const calendar = devEl("div", { class: "dev-calendar", role: "group", "aria-label": "Check-ins, last 28 days" });
  for (let offset = 27; offset >= 0; offset -= 1) {
    const day = shiftDay(today, -offset);
    const state = streak.days.has(day) ? "is-done" : streak.frozenDays.has(day) ? "is-frozen" : "";
    calendar.append(devEl("button", {
      class: `dev-day ${state}${day === today ? " is-today" : ""}`,
      type: "button",
      text: String(Number(day.slice(8))),
      title: `${day}: ${state === "is-done" ? "checked in" : state === "is-frozen" ? "freeze used" : "no check-in"}`,
      onclick: (event) => runDevAction({ action: "toggle_day", day }, event.currentTarget),
    }));
  }
  cards.push(devCard("Last 4 weeks",
    calendar,
    devEl("p", { class: "dev-legend" },
      devFlag(true, "checked in"), devEl("span", { class: "dev-flag is-frozen", text: "freeze" }),
      devEl("span", { class: "dev-flag is-today", text: "today" }))));

  cards.push(devCard("Set the streak",
    devEl("p", { class: "dev-hint", text: "Ends yesterday, so today's check-in stays open to test." }),
    devButtons(
      devButton("0", { action: "set_streak", days: 0 }),
      devButton("3", { action: "set_streak", days: 3 }),
      devButton("6", { action: "set_streak", days: 6 }),
      devButton("7", { action: "set_streak", days: 7 }),
      devButton("14", { action: "set_streak", days: 14 }),
      devButton("30", { action: "set_streak", days: 30 }),
      devButton("100", { action: "set_streak", days: 100 }),
    )));

  cards.push(devCard("Time",
    devEl("p", { class: "dev-hint", text: "Skip a day moves all your dates one day back, like a day went by without you." }),
    devButtons(
      devButton("Skip a day", { action: "skip_day" }, { big: true }),
      devButton(streak.checkedInToday ? "Undo today's check-in" : "Check in today", { action: "toggle_day", day: today }),
      devButton("Remove all check-ins", { action: "clear_checkins" }, { danger: true }),
    ),
    devEl("p", { class: "dev-hint", text: `${snapshot.checkin_total} check-ins saved in total.` })));
  return cards;
};

const renderFriendsTab = (snapshot) => {
  const social = snapshot.social;
  const cards = [];
  cards.push(devStats(
    devStat(social.following, "following"),
    devStat(social.followers, "followers"),
    devStat(social.friends, "friends", social.friends ? "is-gold" : ""),
    devStat(social.requests_in + social.requests_out, "requests"),
  ));

  const trees = snapshot.shared_trees;
  const treeList = devEl("ul", { class: "dev-list" });
  for (const tree of trees) {
    treeList.append(devEl("li", {},
      devEl("span", { class: "dev-list-title", text: `${tree.title} · ${tree.partner}` }),
      devEl("span", { class: "dev-list-meta", text: `${tree.status} · grown ${tree.grown}` }),
      devEl("span", { class: "dev-today" },
        devFlag(tree.me_today, "you"), devFlag(tree.partner_today, "them"))));
  }
  cards.push(devCard("Shared trees",
    trees.length ? treeList : devEl("p", { class: "dev-hint", text: "No shared trees. Plant one with a friend in Community." }),
    devButtons(
      devButton("Grow +1 day", { action: "grow_shared", days: 1 }),
      devButton("Grow +7 days", { action: "grow_shared", days: 7 }),
      devButton("Unwater today", { action: "unwater_today" }),
      devButton("Remove all", { action: "clear_shared_trees" }, { danger: true }),
    )));

  cards.push(devCard("Follows and bell",
    devEl("p", { class: "dev-hint", text: `${social.requests_in} requests to you, ${social.requests_out} from you. ${social.unread} of ${social.notifications} notifications unread. Profile is ${social.visibility || "private"}.` }),
    devButtons(
      devButton("Mark all unread", { action: "unread_notifications" }),
      devButton("Clear notifications", { action: "clear_notifications" }),
      devButton("Clear community posts", { action: "clear_activities" }, { danger: true }),
      devButton("Clear all follows", { action: "clear_follows" }, { danger: true }),
    )));
  return cards;
};

const renderAccountTab = (snapshot) => {
  const account = snapshot.account;
  const reminders = snapshot.reminders;
  const cards = [];
  cards.push(devStats(
    devStat(`#${account.id}`, "account"),
    devStat(account.sessions, "sign-ins"),
    devStat(snapshot.reviews.total, "reviews"),
    devStat(reminders.length, "reminders"),
  ));

  cards.push(devCard("You",
    devEl("p", { class: "dev-flags" },
      devFlag(account.onboarding_seen, "welcome done"),
      devFlag(account.google, "Google"),
      devFlag(account.password, "password"),
      devFlag(account.picture, "picture"),
      devFlag(account.custom_look, "own theme"),
      devFlag(account.custom_network, "own network look")),
    devEl("p", { class: "dev-hint", text: `Joined ${devShortDate(account.joined)}.` }),
    devButtons(
      devButton("Show welcome again", { action: "reset_onboarding" }),
      devButton("Reset look", { action: "reset_look" }),
      devButton("Forget this browser", () => {
        // Saved tab, reminder hour and a copy of the look live in this
        // browser only (localStorage). Clearing it shows first-visit behavior.
        try { localStorage.clear(); } catch { /* storage may be blocked */ }
        showDevToast("Browser memory cleared");
        window.setTimeout(() => window.location.reload(), 700);
      }, { danger: true }),
    )));

  cards.push(renderNewcomerTipsCard());
  cards.push(renderStartPageCard());

  cards.push(devCard("Weekly review",
    devEl("p", { class: "dev-flags" }, devFlag(snapshot.reviews.this_week, "done this week")),
    devButtons(devButton("Remove this week's", { action: "clear_week_review" }))));

  const reminderLine = reminders.length
    ? reminders.map((reminder) => `${String(reminder.hour).padStart(2, "0")}:00 ${reminder.timezone}, last sent ${reminder.last_sent || "never"}`).join(" · ")
    : "Not turned on in any browser.";
  cards.push(devCard("Reminder",
    devEl("p", { class: "dev-hint", text: reminderLine }),
    devButtons(devButton("Let it send again today", { action: "reset_reminder" }))));

  // Everything the server sent, for the details the cards leave out.
  const raw = devEl("details", { class: "dev-raw" },
    devEl("summary", { text: "Raw data" }),
    devEl("pre", { text: JSON.stringify(snapshot, null, 2) }));
  cards.push(devCard("More", devButtons(devEl("a", { class: "dev-button", href: "/stats.html", text: "Site stats" })), raw));
  return cards;
};

// The start page (/welcome) and the animated intro (the logo screen that
// plays when Osiris opens, js/appearance-boot.js + css/startup.css). Both
// only show by themselves now and then (first visit, first open of the
// day), so these buttons bring them back on demand. "Swap light/dark" flips
// the same switch as the header (js/theme.js), and the start page follows
// it too (js/welcome-theme.js), so you can check both looks.
const renderStartPageCard = () => {
  const isDark = document.documentElement.classList.contains("is-dark");
  const playIntro = (quick) => {
    try {
      // appearance-boot.js plays the quick version when this is today.
      if (quick) localStorage.setItem("osiris-intro-day", new Date().toDateString());
      else localStorage.removeItem("osiris-intro-day");
    } catch { /* storage may be blocked: the full intro plays */ }
    window.location.reload();
  };
  return devCard("Start page and intro",
    devEl("p", { class: "dev-flags" }, devFlag(!isDark, "light"), devFlag(isDark, "dark")),
    devButtons(
      devButton(isDark ? "Swap to light" : "Swap to dark", () => {
        backgroundToggle.click();
        renderDevTools();
      }),
      devEl("a", { class: "dev-button", href: "/welcome", text: "Open start page" }),
      devButton("Play intro", () => playIntro(false), { big: true }),
      devButton("Play quick intro", () => playIntro(true)),
    ));
};

// The four quick tips for newcomers (js/newcomer-tips.js). They are kept
// in this browser only, so this card works without the server. "Show"
// closes Dev tools and points the tip at its button right away.
const renderNewcomerTipsCard = () => {
  const seen = readTipsSeen();
  const off = tipsTurnedOff();
  return devCard("Newcomer tips",
    devEl("p", { class: "dev-flags" },
      ...NEWCOMER_TIPS.map((tip) => devFlag(seen.includes(tip.id), tip.id)),
      devFlag(off, "skipped all")),
    devEl("p", { class: "dev-hint", text: "Each tip shows once, at most two per visit. Show previews one now." }),
    devButtons(
      ...NEWCOMER_TIPS.map((tip) => devButton(`Show ${tip.id}`, () => {
        document.querySelector("#debug-panel")?.close();
        window.setTimeout(() => {
          if (!previewNewcomerTip(tip.id)) showDevToast(`The ${tip.id} button isn't on screen right now`, true);
        }, 350);
      })),
      devButton("Show tips again", () => {
        resetNewcomerTips();
        showDevToast("Tips will show again");
        renderDevTools();
      }),
    ));
};

// Cards that other features add on the server (lua/osiris/devtools.lua,
// EXTRA_SECTIONS), for example gems: numbers plus buttons, nothing else
// needed here.
const renderExtrasTab = (snapshot) => snapshot.extras.map((extra) => {
  // Someone the search found isn't listed a second time below it.
  const found = extra.search ? devFound.get(extra.search.action)?.people || [] : [];
  const foundIds = new Set(found.map((person) => person.id));
  const listed = (extra.people || []).filter((person) => !foundIds.has(person.id));
  return devCard(extra.title || "Extra",
    devStats(...(extra.stats || []).map((stat) => devStat(stat.value, stat.label))),
    extra.search ? devSearch(extra.search) : null,
    devPeople(found, extra.search?.action),
    devPeople(listed, extra.search?.action),
    extra.hint ? devEl("p", { class: "dev-hint", text: extra.hint }) : null,
    extra.reports?.length ? devReports(extra.reports) : null,
    extra.actions?.length ? devButtons(...extra.actions.map((action) => devButton(action.label, {
      ...action, label: undefined, danger: undefined,
    }, { danger: action.danger === true }))) : null);
});

// A search box for a card that sends { search }: typing waits a moment,
// then runs search.action with { query } and shows who it found.
const devSearch = (search) => {
  const input = devEl("input", {
    class: "dev-search-input",
    type: "search",
    placeholder: search.placeholder || "Search",
    "aria-label": search.placeholder || "Search",
    autocomplete: "off",
    spellcheck: "false",
    maxlength: "80",
  });
  input.value = devFound.get(search.action)?.query || "";
  let timer = null;
  const run = () => {
    if (devBusy) {
      timer = window.setTimeout(run, 250);
      return;
    }
    const query = input.value.trim();
    if (!query) {
      devFound.delete(search.action);
      renderDevTools();
      return;
    }
    runDevAction({ action: search.action, query }).then(() => {
      const again = devBody.querySelector(".dev-search-input");
      if (again) {
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      }
    });
  };
  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 350);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      window.clearTimeout(timer);
      run();
    }
  });
  return devEl("label", { class: "dev-search" }, devEl("span", { class: "dev-search-icon", "aria-hidden": "true", text: "⌕" }), input);
};

// "till 5 Jan" or "forever" for someone's Plus.
const devPlusLength = (endsAt) => (endsAt
  ? `till ${new Date(endsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
  : "forever");

// People with a Plus pill and Give / Remove buttons (the "Give Plus" card).
// After a tap, the open search runs again so the pills are up to date.
const devPeople = (people, searchAction) => {
  if (!people?.length) return null;
  const again = async (body, button) => {
    const result = await runDevAction(body, button);
    const found = devFound.get(searchAction);
    if (result && found?.query) runDevAction({ action: searchAction, query: found.query });
  };
  return devEl("ul", { class: "dev-people" }, ...people.map((person) => {
    const name = person.name || person.username || person.email || "?";
    const has = Boolean(person.plan);
    return devEl("li", { class: `dev-person${has ? " has-plus" : ""}` },
      devEl("span", { class: "dev-person-face", "aria-hidden": "true", text: name.trim().charAt(0).toUpperCase() || "?" }),
      devEl("span", { class: "dev-person-words" },
        devEl("b", { text: name }),
        devEl("small", { text: [person.username && `@${person.username}`, person.email].filter(Boolean).join(" · ") })),
      has ? devEl("span", { class: "dev-plus-pill", text: `Plus ${devPlusLength(person.ends_at)}` }) : null,
      devButtons(...(has
        ? [devButton("Remove", (button) => again({ action: "plus_take", user_id: person.id }, button), { danger: true })]
        : [
          devButton("1 month", (button) => again({ action: "plus_gift", user_id: person.id, days: 30 }, button)),
          devButton("Forever", (button) => again({ action: "plus_gift", user_id: person.id }, button), { big: true }),
        ])));
  }));
};

// Reports about people (the "Reports" card, lua/osiris/moderation.lua):
// who was reported and why, with what others can see of them, and three
// ways to handle it. The terms promise an answer within a few days.
const devReports = (reports) => devEl("ul", { class: "dev-reports" }, ...reports.map((report) => {
  const person = report.person || {};
  const name = person.name || person.username || "?";
  const face = person.picture
    ? devEl("img", { class: "dev-report-picture", src: person.picture, alt: `${name}'s picture` })
    : devEl("span", { class: "dev-person-face", "aria-hidden": "true", text: name.trim().charAt(0).toUpperCase() || "?" });
  const when = report.created_at
    ? new Date(report.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : "";
  return devEl("li", { class: "dev-report" },
    devEl("div", { class: "dev-report-who" },
      face,
      devEl("span", { class: "dev-person-words" },
        devEl("b", { text: name }),
        devEl("small", { text: [person.username && `@${person.username}`, person.email].filter(Boolean).join(" · ") }))),
    person.bio ? devEl("p", { class: "dev-report-bio", text: `Bio: ${person.bio}` }) : null,
    devEl("p", { class: "dev-report-reason", text: `"${report.reason}"` }),
    devEl("small", { class: "dev-hint", text: `From @${report.reporter || "?"} · ${when}${report.times > 1 ? ` · reported ${report.times} times` : ""}` }),
    devButtons(
      devButton("Dismiss", { action: "report_dismiss", report_id: report.id }),
      devButton("Remove picture, name & bio", { action: "report_clear", report_id: report.id }),
      devButton("Close account", { action: "report_ban", report_id: report.id }, { danger: true }),
    ));
}));

const DEV_TABS = {
  goals: renderGoalsTab,
  streak: renderStreakTab,
  friends: renderFriendsTab,
  account: renderAccountTab,
  extras: renderExtrasTab,
};

const renderDevTools = () => {
  const snapshot = devSnapshot;
  if (!snapshot) return;
  const account = snapshot.account;
  devWho.textContent = `${account.name || "No name"} · ${account.email}`;

  const hasExtras = snapshot.extras?.length > 0;
  devTabs.find((tab) => tab.dataset.devTab === "extras").hidden = !hasExtras;
  if (devTab === "extras" && !hasExtras) devTab = "goals";
  for (const tab of devTabs) tab.setAttribute("aria-selected", String(tab.dataset.devTab === devTab));

  devBody.replaceChildren(...DEV_TABS[devTab](snapshot));
};

for (const tab of devTabs) {
  tab.addEventListener("click", () => {
    devTab = tab.dataset.devTab;
    try { localStorage.setItem(DEV_TAB_STORAGE, devTab); } catch { /* fine */ }
    renderDevTools();
    devBody.classList.remove("is-entering");
    void devBody.offsetWidth;
    devBody.classList.add("is-entering");
  });
}

// ---- Opening ----

let devOpenRequest = null;

// Called by the "ä" key (panels.js) and the Settings button. For anyone
// who isn't a dev account the server says 403 and nothing opens.
const openDebugMenu = async () => {
  if (devOpenRequest) return devOpenRequest;
  devOpenRequest = (async () => {
    try {
      devSnapshot = await fetchDevSnapshot();
    } catch (error) {
      if (error.status !== 401 && error.status !== 403) console.error("Could not open dev tools:", error);
      return;
    }
    try { devTab = localStorage.getItem(DEV_TAB_STORAGE) || "goals"; } catch { devTab = "goals"; }
    if (!DEV_TABS[devTab]) devTab = "goals";
    devFound.clear();
    renderDevTools();
    openPanel(debugMenuDialog, null);
  })();
  try {
    await devOpenRequest;
  } finally {
    devOpenRequest = null;
  }
};

devToolsButton?.addEventListener("click", openDebugMenu);
