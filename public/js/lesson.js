// Today's step as a short game, like a language-learning app, in as few
// taps as possible: one card with the step, why it matters and how to do it,
// then one card where you tap off your tasks (with a countdown timer for
// anything timed) and finish.
//
// The step card in the panel only shows the title and a Start button, so the
// instructions don't crowd the screen. Everything the lesson shows comes from
// the step the server sent (progressTreeState.current_step). Ticking a task
// here ticks the same hidden checkbox the old checklist used, so "Complete
// step" stays locked until every task is done, exactly as before.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

const lessonDialog = document.querySelector("#lesson");
const lessonBar = document.querySelector(".lesson-bar");
const lessonBarFill = document.querySelector("#lesson-bar-fill");
const lessonCard = document.querySelector("#lesson-card");
const lessonLabel = document.querySelector("#lesson-label");
const lessonTitle = document.querySelector("#lesson-title");
const lessonText = document.querySelector("#lesson-text");
const lessonExtra = document.querySelector("#lesson-extra");
const lessonCheer = document.querySelector("#lesson-cheer");
const lessonNext = document.querySelector("#lesson-next");
const lessonSecondary = document.querySelector("#lesson-secondary");
const lessonClose = document.querySelector("#lesson-close");
const lessonStartButton = document.querySelector("#lesson-start");
const lessonStreak = document.querySelector("#lesson-streak");
const lessonStreakCount = document.querySelector("#lesson-streak-count");
const lessonStreakWeek = document.querySelector("#lesson-streak-week");
const stepTaskCount = document.querySelector("#step-task-count");

const CHEERS = ["Nice!", "Great job!", "Keep going!", "That's it!", "You've got this!"];

let lessonCards = [];
let lessonIndex = 0;
// Which step the open lesson is about, to notice when it gets completed.
let lessonStepNumber = null;
// The streak as streak.js last drew it ("osiris:streak"), and whether
// today's step was already done when the lesson opened: only the step that
// lights today's flame gets the streak card.
let lessonStreakNow = null;
let lessonDayWasDone = false;
document.addEventListener("osiris:streak", (event) => {
  lessonStreakNow = event.detail || null;
  drawStepCardDay();
});

// "Done for today": once today's daily step is done, the step card says
// so, and the next step turns into an optional extra instead of a big
// "Start" that makes it look like there's more to do today.
const stepDoneToday = document.querySelector("#step-done-today");
const stepChipToday = document.querySelector("#tree-step-chip-today");
const drawStepCardDay = () => {
  const done = Boolean(lessonStreakNow?.checkedInToday);
  stepDoneToday.hidden = !done;
  treeCurrentStep.classList.toggle("is-done-today", done);
  stepChipToday.textContent = done ? "Up next" : "Today's step";
  const started = taskCheckboxes().some((box) => box.checked);
  lessonStartButton.textContent = started ? "Continue" : done ? "Do the next one" : "Start";
};

const taskCheckboxes = () => [...treeStepTasks.querySelectorAll("input[type='checkbox']")];

// Minutes in a task or a step time like "Walk 10 minutes" or "15 min", for
// the countdown timer. Only plain, short durations count: "20 min a day for
// a week" is about the whole week, not one sitting.
const timerMinutes = (text) => {
  const match = /^\D{0,60}?\b(\d{1,3})\s*(?:min|mins|minute|minutes)\b(?!\s*(?:a|per|each|every)\b)/i.exec(String(text || ""));
  const minutes = match ? Number(match[1]) : 0;
  return minutes >= 1 && minutes <= 90 ? minutes : 0;
};

// Running timers, kept while the lesson is closed so a walk can go on
// with the phone in a pocket: "step number:task" → end time in ms.
const lessonTimers = new Map();
let lessonTimerTick = null;

// Up to three cards: the step (with why and how), the tasks, and the
// proof that you really did it, in the way picked in Settings
// (js/step-proof.js): a line for the coach, a hold button or a photo. The
// timer way has no proof card: the tasks card waits for the time instead.
// A step without tasks gets one "do it" card with a timer when the step
// has a time.
const buildLessonCards = (step) => {
  const how = Array.isArray(step.how) ? step.how : [];
  const cards = [{
    kind: "intro",
    label: "Today's step",
    title: step.title,
    text: step.description,
    why: step.why ? shortWhy(step.why) : "",
    how,
    tip: step.tip || "",
    sources: true,
    button: "Let's go",
    secondary: how.length ? "" : "Show me how",
  }];
  const tasks = Array.isArray(step.tasks) ? step.tasks : [];
  cards.push({
    kind: "tasks",
    label: tasks.length ? "Your turn · tap each one when it's done" : "Your turn",
    title: tasks.length ? "" : step.title,
    tasks,
    minutes: tasks.length ? 0 : timerMinutes(step.time),
    sources: true,
    button: "I did it",
    secondary: "Not yet",
  });
  const proofCards = {
    coach: { label: "Tell your coach", title: "What did you do?", button: "Check it" },
    hold: { label: "Last step", title: "Did you really do it?", button: "" },
    photo: { label: "Show it", title: "Snap a photo of what you did", button: "Send" },
  };
  if (proofCards[proofMode]) {
    cards.push({ kind: "proof", mode: proofMode, secondary: "", ...proofCards[proofMode] });
  } else {
    cards[1].button = "Finish step";
  }
  return cards;
};

const lessonEl = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const formatClock = (ms) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

// A round countdown button. Tap to start; the ring empties as time runs
// out; at zero it cheers and calls done (which ticks the task).
const buildTimer = (key, minutes, done) => {
  const button = lessonEl("button", "lesson-timer");
  button.type = "button";
  button.style.setProperty("--timer-left", "1");
  const clock = lessonEl("b", "", `${minutes}:00`);
  const hint = lessonEl("span", "", "Start");
  button.append(clock, hint);
  button.setAttribute("aria-label", `Start a ${minutes} minute timer`);
  const total = minutes * 60000;
  const draw = () => {
    const end = lessonTimers.get(key);
    if (!end) return;
    const left = end - Date.now();
    button.classList.add("is-running");
    button.style.setProperty("--timer-left", String(Math.max(0, left / total)));
    clock.textContent = formatClock(left);
    hint.textContent = left > 0 ? "Go!" : "Done";
    if (left <= 0 && !button.classList.contains("is-finished")) {
      button.classList.add("is-finished");
      lessonTimers.delete(key);
      window.osirisNative?.haptic("success");
      done();
    }
  };
  button.addEventListener("click", () => {
    if (lessonTimers.has(key) || button.classList.contains("is-finished")) return;
    lessonTimers.set(key, Date.now() + total);
    window.osirisNative?.haptic("tap");
    startTimerTick();
    draw();
  });
  button.osirisDraw = draw;
  draw();
  return button;
};

const drawTimers = () => {
  for (const timer of lessonExtra.querySelectorAll(".lesson-timer")) timer.osirisDraw?.();
  if (!lessonTimers.size && lessonTimerTick) {
    clearInterval(lessonTimerTick);
    lessonTimerTick = null;
  }
};
const startTimerTick = () => {
  if (!lessonTimerTick) lessonTimerTick = setInterval(drawTimers, 250);
};

// The big button on the tasks card is ready once every task is ticked.
// Timer proof: when the step may be finished (ms), from the server's
// start_step answer. null while unknown.
let lessonUnlockAt = null;
let lessonUnlockTick = null;
const timerWaitLeft = () => (proofMode === "timer" && lessonUnlockAt !== null
  ? Math.max(0, lessonUnlockAt - Date.now()) : 0);

// Tells the server the step started (the first time counts) and learns
// how long is left. Only for the timer way.
const startStepClock = async () => {
  if (proofMode !== "timer" || lessonUnlockAt !== null) return;
  try {
    const response = await fetch("/api/progress-tree", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start_step", expectedStep: lessonStepNumber }),
    });
    const result = await readApiResponse(response, "Start step");
    if (!response.ok) throw new Error(result.error || "Could not start the step.");
    lessonUnlockAt = Date.now() + result.wait_left * 1000;
    lessonWaitTotal = result.wait_total * 1000;
  } catch (error) {
    lessonCheer.textContent = error.message;
  }
  if (!lessonUnlockTick) lessonUnlockTick = setInterval(drawTasksButton, 500);
  drawTasksButton();
};
let lessonWaitTotal = 1;

const drawTasksButton = () => {
  const card = lessonCards[lessonIndex];
  if (card?.kind !== "tasks" || completingTreeStep) return;
  const left = taskCheckboxes().filter((box) => !box.checked).length;
  const wait = timerWaitLeft();
  const waitRing = lessonExtra.querySelector(".proof-wait");
  if (waitRing) {
    waitRing.hidden = proofMode !== "timer" || (lessonUnlockAt !== null && wait <= 0);
    waitRing.style.setProperty("--wait", String(lessonUnlockAt === null ? 1 : wait / lessonWaitTotal));
    waitRing.querySelector("b").textContent = lessonUnlockAt === null ? "..." : formatClock(wait);
  }
  if (left === 0 && proofMode === "timer" && (lessonUnlockAt === null || wait > 0)) {
    lessonNext.disabled = true;
    lessonNext.textContent = lessonUnlockAt === null ? "Starting..." : `Ready in ${formatClock(wait)}`;
    return;
  }
  if (lessonNext.classList.contains("is-busy")) return;
  lessonNext.disabled = left > 0;
  lessonNext.textContent = left > 0 ? `${left} to go` : card.button;
  lessonBarFill.style.width = `${Math.round(50 + 50 * (1 - left / Math.max(1, card.tasks.length)))}%`;
};

const tickTask = (index, row) => {
  const box = taskCheckboxes()[index];
  if (box && !box.checked) {
    box.checked = true;
    box.dispatchEvent(new Event("change"));
  }
  row?.classList.add("is-done");
  row?.setAttribute("aria-pressed", "true");
  cheer();
  window.osirisNative?.haptic("bump");
  drawTasksButton();
};

// "Sources": a small fold-out tab under the step and the tasks with the
// trusted pages that back up today's advice. The links come from a checked
// list on the server (lua/osiris/sources.lua), never from the AI, and are
// asked for the first time the tab is opened.
let lessonSourcesOpen = false;
let lessonSourcesError = "";
let lessonSourcesLoading = false;

const fillSources = (box, step) => {
  const list = Array.isArray(step?.sources) ? step.sources : [];
  const body = box.querySelector(".lesson-sources-content");
  const count = box.querySelector(".lesson-sources-count");
  count.textContent = list.length ? String(list.length) : "";
  count.hidden = !list.length;
  if (!step?.sources_checked) {
    body.replaceChildren(lessonEl("p", "lesson-sources-note",
      lessonSourcesError || (lessonSourcesLoading ? "Checking trusted sources..." : "")));
    return;
  }
  if (!list.length) {
    body.replaceChildren(lessonEl("p", "lesson-sources-note",
      "No trusted page fits this exact step. It's your coach's own idea."));
    return;
  }
  const links = lessonEl("ul", "lesson-sources-list");
  for (const source of list) {
    const link = lessonEl("a");
    // Only https links, and only the ones the server picked from its list.
    if (!/^https:\/\//.test(source.url)) continue;
    link.href = source.url;
    // A new tab on the web. In the phone app a plain link is better: the app
    // sends pages from other sites to the phone's own browser.
    if (!window.osirisNative?.isApp) link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.append(lessonEl("b", "", source.title), lessonEl("span", "", source.publisher));
    const item = lessonEl("li");
    item.append(link);
    links.append(item);
  }
  body.replaceChildren(links, lessonEl("p", "lesson-sources-note", "Checked pages from health services, schools and experts."));
};

const askForSources = async (box) => {
  const step = progressTreeState?.current_step;
  if (!step || step.sources_checked || lessonSourcesLoading) return;
  lessonSourcesLoading = true;
  lessonSourcesError = "";
  fillSources(box, step);
  try {
    // The answer redraws the lesson (refreshLesson), which keeps this tab open.
    await postProgressTree({ action: "step_sources", expectedStep: progressTreeState.completed_count });
  } catch (error) {
    lessonSourcesError = `${error.message} Close and open the tab to try again.`;
    fillSources(box, progressTreeState?.current_step);
  } finally {
    lessonSourcesLoading = false;
  }
};

// The tab is a small book icon in the lesson's top bar, next to the progress
// bar, so it never pushes the task down. It opens a little popup.
const lessonSourcesSlot = lessonEl("div", "lesson-sources-slot");
document.querySelector(".lesson-top").append(lessonSourcesSlot);
// Tapping anywhere else in the lesson closes the popup.
lessonDialog.addEventListener("click", (event) => {
  const box = lessonSourcesSlot.querySelector(".lesson-sources");
  if (box?.open && !box.contains(event.target)) box.open = false;
});

const buildSourcesTab = () => {
  const box = lessonEl("details", "lesson-sources");
  const summary = lessonEl("summary");
  const count = lessonEl("span", "lesson-sources-count");
  summary.setAttribute("aria-label", "Sources: where this advice comes from");
  summary.title = "Sources";
  summary.append(lessonEl("span", "lesson-sources-icon"), count);
  const body = lessonEl("div", "lesson-sources-body");
  body.prepend(lessonEl("b", "lesson-sources-heading", "Sources"));
  const content = lessonEl("div", "lesson-sources-content");
  body.append(content);
  box.append(summary, body);
  box.open = lessonSourcesOpen;
  fillSources(box, progressTreeState?.current_step);
  box.addEventListener("toggle", () => {
    lessonSourcesOpen = box.open;
    if (box.open) {
      if (lessonSourcesError) lessonSourcesError = "";
      fillSources(box, progressTreeState?.current_step);
      askForSources(box);
    }
  });
  return box;
};

const drawIntroExtra = (card) => {
  const parts = [];
  if (card.why) parts.push(lessonEl("p", "lesson-why", card.why));
  if (card.how.length) {
    const list = lessonEl("ol", "lesson-how");
    for (const item of card.how) list.append(lessonEl("li", "", item));
    parts.push(list);
  }
  if (card.tip) parts.push(lessonEl("p", "lesson-tip", card.tip));
  lessonExtra.replaceChildren(...parts);
};

const drawTasksExtra = (card) => {
  const parts = [];
  const boxes = taskCheckboxes();
  card.tasks.forEach((task, index) => {
    const row = lessonEl("div", "lesson-task");
    const tap = lessonEl("button", "lesson-task-tap");
    tap.type = "button";
    const done = Boolean(boxes[index]?.checked);
    row.classList.toggle("is-done", done);
    tap.setAttribute("aria-pressed", String(done));
    tap.append(lessonEl("span", "lesson-task-check"), lessonEl("span", "lesson-task-text", task));
    tap.addEventListener("click", () => {
      if (!row.classList.contains("is-done")) tickTask(index, row);
    });
    row.append(tap);
    const minutes = timerMinutes(task);
    if (minutes && !done) {
      row.append(buildTimer(`${lessonStepNumber}:${index}`, minutes, () => {
        if (!row.classList.contains("is-done")) tickTask(index, row);
      }));
      if (lessonTimers.size) startTimerTick();
    }
    parts.push(row);
  });
  if (!card.tasks.length && card.minutes) {
    parts.push(buildTimer(`${lessonStepNumber}:step`, card.minutes, () => cheer()));
    if (lessonTimers.size) startTimerTick();
  }
  if (proofMode === "timer") {
    // Timer proof: a small ring that empties until the step can be finished.
    const wait = lessonEl("div", "proof-wait");
    wait.append(lessonEl("b", "", "..."), lessonEl("span", "", "until you can finish"));
    parts.unshift(wait);
  }
  lessonExtra.replaceChildren(...parts);
  lessonCard.classList.toggle("has-big-timer", !card.tasks.length && card.minutes > 0);
};

// "What did you do?": a text line, the coach's speech bubble, and the
// draft kept per step so closing the lesson doesn't lose it.
const lessonProofDrafts = new Map();
let lessonProofInput = null;
let lessonCoachBubble = null;

const PROOF_HINTS = [
  "Like: walked 15 min by the lake, felt great",
  "Like: read 10 pages, the part about habits",
  "Like: did 3 of 4 tasks, skipped the last one",
  "Like: wrote my plan for the week in my notes",
];

const coachBubble = () => {
  const bubble = lessonEl("div", "lesson-coach");
  bubble.hidden = true;
  bubble.append(lessonEl("span", "lesson-coach-face"), lessonEl("p", "lesson-coach-text"));
  return bubble;
};

// Shows the coach saying something; "thinking" draws three bouncing dots.
const coachSays = (bubble, text, mood) => {
  if (!bubble) return;
  bubble.hidden = false;
  bubble.dataset.mood = mood || "";
  const line = bubble.querySelector(".lesson-coach-text");
  line.replaceChildren();
  if (mood === "thinking") {
    for (let index = 0; index < 3; index += 1) line.append(lessonEl("i", "lesson-coach-dot"));
  } else {
    line.textContent = text;
  }
  bubble.classList.remove("is-popping");
  void bubble.offsetWidth;
  bubble.classList.add("is-popping");
};

const proofReady = () => (lessonProofInput?.value.trim().length || 0) >= 3;

let lessonPhoto = "";
let lessonHoldButton = null;

const drawProofExtra = (card) => {
  lessonCoachBubble = coachBubble();
  if (card.mode === "hold") {
    lessonHoldButton = buildHoldButton(() => finishLessonStep({ held: true }));
    lessonExtra.replaceChildren(lessonCoachBubble, lessonHoldButton,
      lessonEl("p", "proof-hold-hint", "Hold to promise you really did it"));
    return;
  }
  if (card.mode === "photo") {
    const picker = lessonEl("label", "proof-photo");
    const file = lessonEl("input");
    file.type = "file";
    file.accept = "image/*";
    file.setAttribute("capture", "environment");
    const preview = lessonEl("img", "proof-photo-preview");
    preview.alt = "";
    preview.hidden = !lessonPhoto;
    if (lessonPhoto) preview.src = lessonPhoto;
    const hint = lessonEl("span", "proof-photo-hint", lessonPhoto ? "Tap to retake" : "Tap to open the camera");
    picker.append(file, preview, hint);
    picker.classList.toggle("has-photo", Boolean(lessonPhoto));
    file.addEventListener("change", async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      hint.textContent = "Getting it ready...";
      try {
        lessonPhoto = await shrinkProofPhoto(chosen);
        preview.src = lessonPhoto;
        preview.hidden = false;
        picker.classList.add("has-photo");
        hint.textContent = "Tap to retake";
        window.osirisNative?.haptic("bump");
        cheer();
      } catch (error) {
        hint.textContent = error.message;
      }
      file.value = "";
      if (!lessonNext.classList.contains("is-busy")) lessonNext.disabled = !lessonPhoto;
    });
    lessonExtra.replaceChildren(lessonCoachBubble, picker);
    return;
  }
  const input = lessonEl("textarea", "lesson-proof");
  input.rows = 2;
  input.maxLength = 160;
  input.placeholder = PROOF_HINTS[lessonStepNumber % PROOF_HINTS.length];
  input.setAttribute("aria-label", "What did you do?");
  input.value = lessonProofDrafts.get(lessonStepNumber) || "";
  input.addEventListener("input", () => {
    lessonProofDrafts.set(lessonStepNumber, input.value);
    if (!lessonNext.classList.contains("is-busy")) lessonNext.disabled = !proofReady();
  });
  // Enter sends, like a chat; Shift+Enter is still a new line.
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!lessonNext.disabled) lessonNext.click();
    }
  });
  lessonProofInput = input;
  lessonExtra.replaceChildren(lessonCoachBubble, input);
};

const showLessonCard = (index) => {
  lessonIndex = Math.max(0, Math.min(index, lessonCards.length - 1));
  const card = lessonCards[lessonIndex];
  const progress = { intro: 15, tasks: 50, proof: 85 }[card.kind] ?? 100;
  lessonBarFill.style.width = `${progress}%`;
  lessonBar.setAttribute("aria-valuenow", String(progress));
  lessonLabel.textContent = card.label;
  lessonTitle.textContent = card.title || "";
  lessonTitle.hidden = !card.title;
  lessonText.textContent = card.text || "";
  lessonText.hidden = !card.text;
  lessonNext.textContent = card.button;
  lessonNext.disabled = false;
  lessonSecondary.textContent = card.secondary || "";
  lessonSecondary.hidden = !card.secondary;
  lessonSecondary.disabled = false;
  lessonCard.dataset.kind = card.kind;
  lessonProofInput = null;
  lessonHoldButton = null;
  lessonCard.classList.remove("has-big-timer");
  if (card.kind === "intro") drawIntroExtra(card);
  else if (card.kind === "tasks") drawTasksExtra(card);
  else if (card.kind === "proof") drawProofExtra(card);
  else lessonExtra.replaceChildren();
  if (card.sources) lessonSourcesSlot.replaceChildren(buildSourcesTab());
  else lessonSourcesSlot.replaceChildren();
  // Replay the slide-in animation for every new card.
  lessonCard.classList.remove("is-entering");
  void lessonCard.offsetWidth;
  lessonCard.classList.add("is-entering");
  lessonStreak.hidden = card.kind !== "streak";
  lessonCard.classList.toggle("is-streak", card.kind === "streak");
  lessonNext.classList.remove("is-busy");
  drawTasksButton();
  lessonNext.hidden = card.kind === "proof" && card.mode === "hold";
  if (card.kind === "tasks") startStepClock();
  if (card.kind === "proof" && card.mode === "coach") {
    lessonNext.disabled = !proofReady();
    lessonProofInput.focus();
  } else if (card.kind === "proof" && card.mode === "photo") {
    lessonNext.disabled = !lessonPhoto;
  } else if (card.kind === "proof" && card.mode === "hold") {
    lessonHoldButton.focus();
  } else {
    lessonNext.focus();
  }
};

const cheer = () => {
  lessonCheer.textContent = CHEERS[Math.floor(Math.random() * CHEERS.length)];
  lessonCheer.classList.remove("is-showing");
  void lessonCheer.offsetWidth;
  lessonCheer.classList.add("is-showing");
};

// Falling leaves inside the lesson, like the panel's celebration.
const lessonConfetti = () => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let index = 0; index < 22; index += 1) {
    const leaf = document.createElement("span");
    const angle = Math.random() * Math.PI * 2;
    const distance = 70 + Math.random() * 110;
    leaf.className = "tree-leaf-burst";
    leaf.style.left = "50%";
    leaf.style.top = "40%";
    leaf.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    leaf.style.setProperty("--dy", `${Math.sin(angle) * distance - 40}px`);
    leaf.style.setProperty("--turn", `${Math.random() * 360}deg`);
    if (index % 3 === 0) leaf.style.background = "var(--accent)";
    lessonDialog.append(leaf);
    window.setTimeout(() => leaf.remove(), 1100);
  }
};

// Which step the timer clock and photo belong to.
let lessonClockStep = null;

const openLesson = () => {
  const step = progressTreeState?.current_step;
  if (!step) return;
  lessonFinishedStep = false;
  lessonStepNumber = progressTreeState.completed_count;
  lessonDayWasDone = Boolean(lessonStreakNow?.checkedInToday);
  if (lessonStepNumber !== lessonClockStep) {
    lessonUnlockAt = null;
    lessonPhoto = "";
    lessonClockStep = lessonStepNumber;
    lessonSourcesOpen = false;
    lessonSourcesError = "";
  }
  lessonCards = buildLessonCards(step);
  lessonCheer.textContent = "";
  // Coming back: jump to the first task that isn't ticked yet.
  const someDone = taskCheckboxes().some((box) => box.checked);
  const timing = [...lessonTimers.keys()].some((key) => key.startsWith(`${lessonStepNumber}:`));
  const allDone = taskCheckboxes().length > 0 && taskCheckboxes().every((box) => box.checked);
  const start = allDone && lessonCards.length > 2 ? 2 : someDone || timing || allDone ? 1 : 0;
  if (!lessonDialog.open) lessonDialog.showModal();
  showLessonCard(start);
};

// Set when the step was finished in this lesson: closing it then pulls
// the camera back to show the whole network with the new branch.
let lessonFinishedStep = false;
const closeLesson = () => {
  if (lessonDialog.open) lessonDialog.close();
  clearInterval(lessonUnlockTick);
  lessonUnlockTick = null;
  if (lessonFinishedStep) {
    lessonFinishedStep = false;
    window.setTimeout(() => fitProgressNetwork(true), 250);
  }
};

// The week (Monday first) as dots: done days filled, today's dot lights
// up a moment after the card appears, and the number counts up with it.
const drawLessonStreak = (streak) => {
  const days = new Set(streak.days || []);
  const today = localDay();
  const weekday = (new Date().getDay() + 6) % 7;
  lessonStreakWeek.replaceChildren();
  for (let index = 0; index < 7; index += 1) {
    const day = shiftDay(today, index - weekday);
    const item = document.createElement("li");
    item.classList.toggle("is-done", days.has(day) && day !== today);
    item.classList.toggle("is-today", day === today);
    const dot = document.createElement("span");
    dot.className = "lesson-streak-dot";
    const name = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
    item.append(dot, document.createTextNode(name));
    lessonStreakWeek.append(item);
  }
  lessonStreakCount.textContent = String(Math.max(0, streak.current - 1));
  lessonStreak.classList.remove("is-lit");
  window.setTimeout(() => {
    lessonStreakCount.textContent = String(streak.current);
    lessonStreak.classList.add("is-lit");
    window.osirisNative?.haptic("bump");
  }, 450);
};

// The coach's cheer about what you did, under the done/streak card.
const showCoachCheer = (reply) => {
  if (!reply || !lessonDialog.open) return;
  const bubble = coachBubble();
  lessonExtra.append(bubble);
  coachSays(bubble, reply, "happy");
};

// The step is finished: one last card, then back to the network. The step
// that does today's daily task gets the streak moment, like Duolingo.
const showLessonDone = () => {
  lessonFinishedStep = true;
  lessonCheer.textContent = "";
  const streak = lessonStreakNow;
  if (streak?.checkedInToday && !lessonDayWasDone && streak.current > 0) {
    const days = streak.current;
    lessonCards = [{
      kind: "streak",
      label: "Daily step done",
      title: days === 1 ? "Your streak has started!" : `${days}-day streak!`,
      text: "Come back tomorrow to keep the flame lit.",
      button: "Continue",
    }];
    showLessonCard(0);
    drawLessonStreak(streak);
  } else {
    lessonCards = [{
      kind: "done",
      label: "Step complete",
      title: "You did it!",
      text: "A new branch has grown on your network.",
      button: "Back to my network",
    }];
    showLessonCard(0);
  }
  lessonBarFill.style.width = "100%";
  lessonConfetti();
};

// Sends the step with its proof. The server's answer redraws the tree,
// which turns the card into the done/streak card (refreshLesson); the
// coach's cheer follows. When the proof isn't enough, the coach says why
// on this card and you can try again.
const finishLessonStep = async (proof) => {
  const card = lessonCards[lessonIndex];
  lessonNext.disabled = true;
  lessonNext.classList.add("is-busy");
  lessonNext.textContent = card.kind === "proof" && card.mode === "coach" ? "Checking..." : "Growing your network...";
  if (lessonProofInput) lessonProofInput.disabled = true;
  lessonCheer.textContent = "";
  if (card.kind === "proof") coachSays(lessonCoachBubble, "", "thinking");
  try {
    const result = await completeTreeStep({ proofMode, ...proof });
    lessonProofDrafts.delete(lessonStepNumber);
    lessonPhoto = "";
    showCoachCheer(result?.coach_reply);
  } catch (error) {
    if (lessonCards[lessonIndex] !== card) return;
    lessonNext.classList.remove("is-busy");
    lessonNext.textContent = card.button;
    if (lessonProofInput) lessonProofInput.disabled = false;
    lessonHoldButton?.osirisReset?.();
    if (error.proofMode && error.proofMode !== proofMode) {
      // Changed on another device: use the saved way and start over there.
      useSavedProofMode(error.proofMode);
      lessonCards = buildLessonCards(progressTreeState.current_step);
      showLessonCard(1);
      lessonCheer.textContent = error.message;
      return;
    }
    if (typeof error.waitLeft === "number") lessonUnlockAt = Date.now() + error.waitLeft * 1000;
    if (error.proofRejected && card.kind === "proof") {
      coachSays(lessonCoachBubble, error.message, "curious");
      const shake = lessonProofInput && card.mode === "coach" ? lessonProofInput : lessonCard;
      shake.classList.remove("is-shaking");
      void shake.offsetWidth;
      shake.classList.add("is-shaking");
      window.osirisNative?.haptic("bump");
    } else {
      if (lessonCoachBubble) lessonCoachBubble.hidden = true;
      lessonCheer.textContent = error.message;
    }
    if (card.kind === "proof" && card.mode === "coach") {
      lessonNext.disabled = !proofReady();
      lessonProofInput.focus();
    } else if (card.kind === "proof" && card.mode === "photo") {
      lessonNext.disabled = !lessonPhoto;
    }
    drawTasksButton();
  }
};

lessonNext.addEventListener("click", async () => {
  const card = lessonCards[lessonIndex];
  if (card.kind === "done" || card.kind === "streak") {
    closeLesson();
    return;
  }
  if (card.kind === "tasks" && treeCompleteButton.disabled) {
    // Shouldn't happen (the button waits for every task), but say why.
    lessonCheer.textContent = treeCompleteButton.textContent;
    return;
  }
  if (card.kind === "tasks" && proofMode === "timer") {
    finishLessonStep({});
    return;
  }
  if (card.kind === "proof" && card.mode === "coach") {
    if (proofReady()) finishLessonStep({ proof: lessonProofInput.value.trim() });
    return;
  }
  if (card.kind === "proof" && card.mode === "photo") {
    if (lessonPhoto) finishLessonStep({ photo: lessonPhoto });
    return;
  }
  showLessonCard(lessonIndex + 1);
});

lessonSecondary.addEventListener("click", () => {
  const card = lessonCards[lessonIndex];
  if (card.kind === "intro") {
    // Ask the coach; the how-to list appears on this card when the answer
    // arrives (refreshLesson below).
    lessonSecondary.disabled = true;
    lessonSecondary.textContent = "Asking...";
    treeStepGuideButton.click();
  } else {
    // "Not yet": come back later, the ticked tasks and timers are kept.
    closeLesson();
  }
});

lessonClose.addEventListener("click", closeLesson);
// Tapping outside works like "Not yet": ticked tasks are kept.
closeOnOutsideTap(lessonDialog, closeLesson);
lessonStartButton.addEventListener("click", openLesson);

// Called by renderProgressTree (goals.js) every time the server answers.
const refreshLesson = (tree) => {
  // The button on the step card says how far along you are.
  const tasks = Array.isArray(tree.current_step?.tasks) ? tree.current_step.tasks : [];
  const done = taskCheckboxes().filter((box) => box.checked).length;
  stepTaskCount.hidden = tasks.length === 0;
  stepTaskCount.textContent = `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} · about ${tree.current_step?.time || "a little while"}`;
  drawStepCardDay();

  if (!lessonDialog.open) return;
  if (tree.completed_count !== lessonStepNumber) {
    showLessonDone();
    return;
  }
  // Still the same step, for example the coach's how-to arrived: rebuild
  // the cards and stay on the first new one.
  const wasOnIntro = lessonCards[lessonIndex]?.kind === "intro";
  lessonCards = buildLessonCards(tree.current_step);
  if (wasOnIntro) showLessonCard(0);
  // On the tasks card only the Sources tab is redrawn, so ticks and timers stay.
  else lessonSourcesSlot.querySelectorAll(".lesson-sources").forEach((box) => fillSources(box, tree.current_step));
};

// If the coach couldn't answer, put the "ask" card's button back.
const guideObserver = new MutationObserver(() => {
  const card = lessonCards[lessonIndex];
  if (lessonDialog.open && card?.kind === "intro" && lessonSecondary.disabled && !treeStepGuideButton.disabled) {
    lessonSecondary.disabled = false;
    lessonSecondary.textContent = card.secondary;
    lessonCheer.textContent = treeStatus.textContent;
  }
});
guideObserver.observe(treeStepGuideButton, { attributes: true, attributeFilter: ["disabled"] });
