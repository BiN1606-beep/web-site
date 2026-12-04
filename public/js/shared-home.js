// Switch networks: put a network you grow with a friend on the home
// screen, big, where your own network usually is.
//
// - The round button under Customize (top right of the network) opens a
//   small list: "My network" and every shared network you have. A dot on
//   the button says a friend checked in and it's your turn.
// - Picking a shared network hides your own and draws the shared one full
//   screen (js/shared-tree.js draws it, the same way as in Community).
// - The pill at the bottom shows today for both of you. Tap it for the
//   check-in, nudge and side quest: the same card as in Community, as a
//   sheet (phones) or a card on the right (computers).
// - "My network" (top left, or in the list) switches back.
//
// The choice lives only in this page: opening Osiris again always starts
// on your own network and today's step.
//
// Loaded after js/community.js, js/shared-tree.js, js/network.js and
// js/network-style.js, whose names it uses.

const netSwitchButton = document.querySelector("#net-switch-button");
const netSwitchPanel = document.querySelector("#net-switch-panel");
const netSwitchDot = document.querySelector("#net-switch-dot");
const sharedHome = document.querySelector("#shared-home");
const sharedHomePicture = document.querySelector("#shared-home-picture");
const sharedHomeDetails = document.querySelector("#shared-home-details");
const sharedHomeBack = document.querySelector("#shared-home-back");
const sharedHomePill = document.querySelector("#shared-home-pill");
const sharedHomeSheet = document.querySelector("#shared-home-sheet");

// The shared network on the home screen (its id), or null for your own.
let sharedHomeTreeId = null;
// How big each one was when last drawn here, so only new days bloom.
const sharedHomeSizes = new Map();

const sharedHomeTree = () => communityTrees.find((tree) => String(tree.id) === String(sharedHomeTreeId)) || null;

const sharedHomeToday = (tree) => (tree.days || []).find((day) => day.day === tree.today) || {};

// Your turn: your friend checked in today and you haven't (or an invite
// waits for your answer).
const sharedHomeNeedsYou = (tree) => {
  if (tree.status === "invited") return !communityBool(tree.planted_by_me);
  const today = sharedHomeToday(tree);
  return tree.status === "growing" && Boolean(today.partner && !today.me);
};

// One short line for the pill and the list.
const sharedHomeLine = (tree) => {
  if (tree.status === "invited") {
    return communityBool(tree.planted_by_me) ? `Waiting for ${tree.partner_name} to say yes` : `${tree.partner_name} invited you`;
  }
  if (!communityBool(tree.still_friends)) return "Paused";
  const today = sharedHomeToday(tree);
  if (today.me && today.partner) return "You both did it. It grew!";
  if (today.me) return `Waiting for ${tree.partner_name}`;
  if (today.partner) return `${tree.partner_name} did it. Your turn!`;
  return "Tap to check in";
};

const showSwitchDot = () => {
  netSwitchDot.hidden = !communityTrees.some(sharedHomeNeedsYou);
  syncSwitchButton();
};

// The button shows together with Customize (js/network.js shows that one
// once you have a goal).
const syncSwitchButton = () => {
  netSwitchButton.hidden = netStyleButton.hidden;
};

// ---- The list under the button ----

const switchChoice = (label, line, pressed, onPick, icon) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "net-switch-choice";
  button.setAttribute("aria-pressed", String(pressed));
  button.append(icon);
  const text = document.createElement("span");
  text.className = "net-switch-text";
  const name = document.createElement("b");
  name.textContent = label;
  const small = document.createElement("small");
  small.textContent = line;
  text.append(name, small);
  button.append(text);
  button.addEventListener("click", onPick);
  return button;
};

// A little picture for each choice: your own network is one color, a
// shared one is half green (you) and half gold (your friend).
const switchIcon = (shared, needsYou = false) => {
  const icon = document.createElement("span");
  icon.className = `net-switch-icon${shared ? " is-shared" : ""}${needsYou ? " is-your-turn" : ""}`;
  icon.setAttribute("aria-hidden", "true");
  return icon;
};

const renderSwitchPanel = (loading = false) => {
  const head = document.createElement("header");
  head.className = "net-style-head";
  const title = document.createElement("h2");
  title.textContent = "Show";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "net-style-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "✕";
  close.addEventListener("click", () => closeSwitchPanel());
  head.append(title, close);

  const list = document.createElement("div");
  list.className = "net-switch-list";
  list.append(switchChoice("My network", "Your goals and today's step", sharedHomeTreeId === null, () => {
    showMyNetwork();
    closeSwitchPanel(false);
  }, switchIcon(false)));
  for (const tree of communityTrees) {
    list.append(switchChoice(tree.title, `with ${tree.partner_name} · ${sharedHomeLine(tree)}`,
      String(tree.id) === String(sharedHomeTreeId), () => {
        showSharedHome(tree.id);
        closeSwitchPanel(false);
      }, switchIcon(true, sharedHomeNeedsYou(tree))));
  }
  netSwitchPanel.replaceChildren(head, list);
  if (loading) {
    const wait = document.createElement("p");
    wait.className = "net-switch-note";
    wait.textContent = "Loading your shared networks…";
    netSwitchPanel.append(wait);
  } else if (!communityTrees.length) {
    const note = document.createElement("p");
    note.className = "net-switch-note";
    note.textContent = "No shared networks yet. Grow one with a friend: it only grows on days you both check in.";
    netSwitchPanel.append(note);
  }
  const grow = document.createElement("button");
  grow.type = "button";
  grow.className = "net-switch-new";
  grow.textContent = communityTrees.length ? "Start another with a friend" : "Grow one with a friend";
  grow.addEventListener("click", () => {
    closeSwitchPanel(false);
    communityView = "trees";
    launcherByDialog.get("community-panel")?.click();
  });
  netSwitchPanel.append(grow);
};

const openSwitchPanel = async () => {
  closeNetworkStylePanel(false);
  renderSwitchPanel(!communityTrees.length);
  netSwitchPanel.show();
  netSwitchButton.setAttribute("aria-expanded", "true");
  try {
    await loadCommunityTrees();
  } catch {
    // Keep whatever was loaded before.
  }
  if (!netSwitchPanel.open) return;
  renderSwitchPanel();
  showSwitchDot();
  netSwitchPanel.querySelector('.net-switch-choice[aria-pressed="true"]')?.focus();
};

const closeSwitchPanel = (returnFocus = true) => {
  if (!netSwitchPanel.open) return;
  netSwitchPanel.close();
  netSwitchButton.setAttribute("aria-expanded", "false");
  if (returnFocus) netSwitchButton.focus();
};

netSwitchButton.addEventListener("click", (event) => {
  event.stopPropagation();
  if (netSwitchPanel.open) closeSwitchPanel();
  else openSwitchPanel();
});
netSwitchPanel.addEventListener("pointerdown", (event) => event.stopPropagation());
netSwitchPanel.addEventListener("click", (event) => event.stopPropagation());
document.addEventListener("pointerdown", (event) => {
  if (netSwitchPanel.open && !netSwitchPanel.contains(event.target) && !netSwitchButton.contains(event.target)) {
    closeSwitchPanel(false);
  }
});
netSwitchPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeSwitchPanel();
  }
});
makeSheetDraggable(netSwitchPanel, {
  canDrag: () => phoneLayout.matches,
  close: () => closeSwitchPanel(false),
  flyOut: true,
});
// Customize and this list share a corner: opening one closes the other.
netStyleButton.addEventListener("click", () => closeSwitchPanel(false));

// ---- The shared network on the home screen ----

const setSharedSheetOpen = (open) => {
  sharedHomeSheet.hidden = !open;
  sharedHome.classList.toggle("is-sheet-open", open);
  sharedHomePill.setAttribute("aria-expanded", String(open));
};

// The pill: both faces (lit once that person checked in today), the
// title and one line about today.
const renderSharedPill = (tree) => {
  const today = sharedHomeToday(tree);
  const faces = document.createElement("span");
  faces.className = "shared-home-faces";
  const me = communityAvatar({ display_name: "You", picture: communityState?.me_picture }, "small");
  me.classList.add("is-me");
  me.classList.toggle("is-in", Boolean(today.me));
  const friend = communityAvatar({ display_name: tree.partner_name, picture: tree.partner_picture }, "small");
  friend.classList.add("is-friend");
  friend.classList.toggle("is-in", Boolean(today.partner));
  faces.append(me, friend);
  const text = document.createElement("span");
  text.className = "home-goal-text";
  const name = document.createElement("b");
  name.textContent = tree.title;
  const line = document.createElement("small");
  line.textContent = sharedHomeLine(tree);
  text.append(name, line);
  sharedHomePill.replaceChildren(faces, text);
  sharedHomePill.classList.toggle("is-your-turn", tree.status === "growing" && !today.me && communityBool(tree.still_friends));
  sharedHomePill.setAttribute("aria-label", `${tree.title} with ${tree.partner_name}: ${sharedHomeLine(tree)}`);
};

// The sheet: the same card as in Community, without its small picture
// (the big one is right behind it).
const renderSharedSheet = (tree) => {
  const card = sharedTreeCard(tree);
  card.querySelector(".shared-stage")?.remove();
  const close = document.createElement("button");
  close.type = "button";
  close.className = "net-back shared-home-close";
  close.textContent = "✕ Close";
  close.addEventListener("click", () => setSharedSheetOpen(false));
  sharedHomeSheet.replaceChildren(close, card);
};

const drawSharedHome = () => {
  const tree = sharedHomeTree();
  if (!tree) {
    showMyNetwork();
    return;
  }
  const before = sharedHomeSizes.get(tree.id);
  const animateFrom = communityReduceMotion() ? null : before === undefined ? 0 : before < tree.grown ? before : null;
  sharedHomeSizes.set(tree.id, tree.grown);
  sharedHomePicture.setAttribute("aria-label", `${tree.title} with ${tree.partner_name}: ${sharedTreeStage(tree.grown).name.toLowerCase()}, grown ${tree.grown} days`);
  const drawn = { ...tree, waitingSide: sharedWaitingSide(tree) };
  drawSharedTree(sharedHomePicture, drawn, {
    zoom: true,
    animateFrom,
    onSelect: (lines) => {
      sharedHomeDetails.hidden = !lines;
      sharedHomeDetails.replaceChildren(...(lines || []).map((line, index) => communityElement(index ? "span" : "strong", "", line)));
    },
  });
  renderSharedPill(tree);
  if (!sharedHomeSheet.hidden) renderSharedSheet(tree);
};

const showSharedHome = (treeId) => {
  const changed = String(treeId) !== String(sharedHomeTreeId);
  sharedHomeTreeId = treeId;
  closeHomeSheets();
  homeApp.classList.add("is-shared-view");
  sharedHome.hidden = false;
  sharedHomeDetails.hidden = true;
  if (changed) setSharedSheetOpen(false);
  drawSharedHome();
  // An invite or your turn: open the card right away, it's what you came for.
  const tree = sharedHomeTree();
  if (tree && changed && (sharedHomeNeedsYou(tree) || tree.status === "invited")) {
    setSharedSheetOpen(true);
    renderSharedSheet(tree);
  }
  // The first time: three small cards on how growing together works.
  if (tree && !sharedHowToSeen()) window.setTimeout(openSharedHowTo, 500);
};

const showMyNetwork = () => {
  sharedHomeTreeId = null;
  homeApp.classList.remove("is-shared-view");
  sharedHome.hidden = true;
  setSharedSheetOpen(false);
  sharedHomePicture.sharedSimulation?.stop();
  sharedHomePicture.replaceChildren();
  if (network.sim) fitProgressNetwork(false);
};

sharedHomeBack.addEventListener("click", () => showMyNetwork());

sharedHomePill.addEventListener("click", () => {
  const tree = sharedHomeTree();
  if (!tree) return;
  const open = sharedHomeSheet.hidden;
  setSharedSheetOpen(open);
  if (open) renderSharedSheet(tree);
});

// A tap on the empty picture closes the card.
sharedHomePicture.addEventListener("click", (event) => {
  if (event.target === sharedHomePicture) setSharedSheetOpen(false);
});

makeSheetDraggable(sharedHomeSheet, {
  canDrag: () => window.matchMedia("(max-width: 820px)").matches && !sharedHomeSheet.hidden,
  close: () => setSharedSheetOpen(false),
  flyOut: true,
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !sharedHomeSheet.hidden && !document.querySelector("dialog[open]")) setSharedSheetOpen(false);
});

// Checked in, nudged, a side quest, accepted or removed: Community loads
// the trees again and says so. Redraw here (a new day blooms in).
window.addEventListener("osiris:shared-trees", () => {
  showSwitchDot();
  if (sharedHomeTreeId !== null) drawSharedHome();
});

// Customize works here too: the shared network follows its dot size,
// spread, pull, curves and sky, so redraw it after a change.
let sharedRestyleTimer = null;
for (const type of ["click", "input"]) {
  netStylePanel.addEventListener(type, () => {
    if (sharedHomeTreeId === null) return;
    window.clearTimeout(sharedRestyleTimer);
    sharedRestyleTimer = window.setTimeout(drawSharedHome, 250);
  });
}

// Check once, soon after opening, if a friend is waiting for you.
new MutationObserver(syncSwitchButton).observe(netStyleButton, { attributes: true, attributeFilter: ["hidden"] });
syncSwitchButton();
window.setTimeout(() => {
  loadCommunityTrees().then(showSwitchDot).catch(() => {});
}, 2500);
