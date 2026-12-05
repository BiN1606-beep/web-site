// The focus goal: drawing the panel, loading and saving, the interview and AI coach, check-ins, undo and step guides.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

const renderTreeConversation = (conversation = []) => {
  treeChat.replaceChildren();
  treeInterviewChoices.replaceChildren();
  const answerCount = conversation.filter((message) => message.role === "user").length;
  const currentQuestion = conversation.at(-1);
  const choices = !progressTreeState?.exists && Array.isArray(currentQuestion?.choices)
    ? currentQuestion.choices
    : [];
  // The interview is shown like a quiz: one question at a time on its own
  // card, with a progress bar on top (the CSS hides the earlier messages).
  // After the goal exists, the same box is a normal chat with the coach.
  const interviewing = !progressTreeState?.exists && choices.length > 0;
  treeAssistant.classList.toggle("is-interview", interviewing);
  treeAssistant.classList.remove("is-thinking");
  treeChat.removeAttribute("aria-busy");
  treeInterviewProgress.hidden = progressTreeState?.exists || choices.length === 0;
  const questionNumber = Math.min(answerCount + 1, 10);
  const bar = document.createElement("span");
  bar.className = "tree-interview-bar";
  const fill = document.createElement("span");
  fill.className = "tree-interview-bar-fill";
  fill.style.width = `${(answerCount / 10) * 100}%`;
  bar.append(fill);
  const count = document.createElement("span");
  count.className = "tree-interview-count";
  count.textContent = `${questionNumber} / 10`;
  treeInterviewProgress.replaceChildren(bar, count);
  treeInterviewProgress.setAttribute("aria-label", `Question ${questionNumber} of 10`);
  treeInterviewChoices.hidden = choices.length === 0;
  conversation.forEach((message, index) => {
    const bubble = document.createElement("div");
    bubble.className = `tree-chat-message${message.role === "user" ? " is-user" : ""}`;
    if (interviewing && index === conversation.length - 1) bubble.classList.add("is-question");
    bubble.textContent = message.content;
    treeChat.append(bubble);
  });
  for (const choice of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tree-interview-choice";
    button.textContent = choice;
    button.addEventListener("click", () => sendTreeAnswer(choice));
    treeInterviewChoices.append(button);
  }
  if (choices.length > 0) treeInterviewChoices.append(...buildOwnAnswer());
  treeChat.scrollTop = treeChat.scrollHeight;
};

// "Describe your own": a button under the choices. Tapping it slides a
// small text field out right below, so the user can write the answer in
// their own words when no choice fits. The server checks the text again.
const OWN_ANSWER_MAX = 160;

const pencilIcon = () => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("tree-own-icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4");
  svg.append(path);
  return svg;
};

const buildOwnAnswer = () => {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "tree-interview-choice tree-own-toggle";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "tree-own-answer");
  const label = document.createElement("span");
  label.textContent = "Describe your own";
  toggle.append(pencilIcon(), label);

  // The outer box animates its height; the form inside keeps its size.
  const drawer = document.createElement("div");
  drawer.className = "tree-own-drawer";
  drawer.id = "tree-own-answer";
  const form = document.createElement("form");
  form.className = "tree-own-form";
  form.noValidate = true;
  // A one-line textarea that grows as the user writes, so a long goal
  // stays readable. Enter sends, like a chat app.
  const input = document.createElement("textarea");
  input.rows = 1;
  input.className = "tree-own-input";
  input.maxLength = OWN_ANSWER_MAX;
  input.autocomplete = "off";
  input.enterKeyHint = "send";
  input.placeholder = "In your own words...";
  input.setAttribute("aria-label", "Your own answer");
  input.tabIndex = -1;
  const count = document.createElement("span");
  count.className = "tree-own-count";
  count.setAttribute("aria-hidden", "true");
  const send = document.createElement("button");
  send.type = "submit";
  send.className = "tree-own-send";
  send.setAttribute("aria-label", "Send your answer");
  send.textContent = "\u2192";
  send.disabled = true;
  send.tabIndex = -1;
  form.append(input, count, send);
  drawer.append(form);

  const refresh = () => {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
    const length = input.value.trim().length;
    send.disabled = length < 2;
    // The counter only shows near the limit, to keep the field calm.
    count.textContent = input.value.length > OWN_ANSWER_MAX - 30
      ? String(OWN_ANSWER_MAX - input.value.length)
      : "";
  };
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-open", open);
    drawer.classList.toggle("is-open", open);
    input.tabIndex = open ? 0 : -1;
    send.tabIndex = open ? 0 : -1;
    if (open) {
      input.focus({ preventScroll: true });
      drawer.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };
  toggle.addEventListener("click", () => setOpen(!drawer.classList.contains("is-open")));
  input.addEventListener("input", refresh);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim().replace(/\s+/g, " ");
    if (text.length < 2) {
      form.classList.remove("is-shaking");
      void form.offsetWidth;
      form.classList.add("is-shaking");
      return;
    }
    sendTreeAnswer(text, { custom: true });
  });
  return [toggle, drawer];
};

const updateTreeChecklist = () => {
  const checkboxes = [...treeStepTasks.querySelectorAll("input[type='checkbox']")];
  const checkedCount = checkboxes.filter((checkbox) => checkbox.checked).length;
  const remaining = checkboxes.length - checkedCount;
  treeStepChecklist.hidden = checkboxes.length === 0;
  treeChecklistStatus.textContent = checkboxes.length
    ? `${checkedCount} of ${checkboxes.length} tasks checked.`
    : "";
  treeCompleteButton.disabled = completingTreeStep || remaining > 0;
  // The button says what is missing instead of just looking disabled.
  treeCompleteButton.textContent = remaining > 0
    ? `${remaining} left to check`
    : "Complete step";
};

const renderProgressTree = (tree) => {
  // If exactly one more step is done than last time, that step's
  // leaves get a "sprout" animation.
  const previousCount = progressTreeState?.exists && progressTreeState.goal === tree.goal
    ? progressTreeState.completed_count
    : null;
  const sproutIndex = previousCount !== null && tree.completed_count === previousCount + 1
    ? previousCount
    : -1;
  const justFinished = tree.finished && progressTreeState?.exists && !progressTreeState.finished
    && progressTreeState.goal === tree.goal;
  progressTreeState = tree;
  // Free or Plus: locks, coach messages left, the ad after the daily task
  // (public/js/plus.js). Before renderStreak, which tells plus.js when
  // today's task gets done.
  if (typeof renderPlus === "function") renderPlus(tree);
  renderHomeGoalPill(tree);
  // No goal yet (or an interview going on) lives in the goal sheet, and so
  // does "Keep evolving" when a goal gets finished: open it for them.
  if (!tree.exists || justFinished) setHomePanelOpen(true);
  const conversation = Array.isArray(tree.conversation) ? tree.conversation : [];
  const hasConversation = conversation.length > 0;
  treeEmptyState.hidden = tree.exists || hasConversation;
  treeView.hidden = !tree.exists && !hasConversation;
  treeDetails.hidden = !tree.exists;
  treeAssistant.hidden = !treeAssistantOpen;
  treeChatForm.hidden = tree.exists === false;
  treeAssistantTitle.textContent = tree.exists ? "Your AI coach" : "Build your personalized skill tree";
  renderTreeConversation(conversation);
  treeStatus.textContent = "";
  if (!tree.exists) {
    treeActions.hidden = true;
    // No goal in focus (for example during an interview): no wilting.
    netStage.style.setProperty("--wilt", "0");
    // During an interview (or before the first goal) the network still
    // shows every other goal, or a single seed when there are none.
    if (window.d3) drawProgressNetwork(tree);
    if (hasConversation) {
      treeAssistantOpen = true;
      treeAssistant.hidden = false;
    }
    return;
  }

  treeActions.hidden = false;
  renderStreak(tree);
  renderWeeklyReview(tree);
  treeGoal.textContent = tree.goal;
  treeSummary.textContent = tree.summary;
  treeProgressCount.textContent = tree.finished
    ? `All ${tree.total_steps} steps done`
    : `Step ${tree.completed_count + 1} of ${tree.total_steps}`;
  treeProgressPercent.textContent = `${tree.progress}%`;
  treeProgressBar.setAttribute("aria-valuenow", String(tree.progress));
  treeProgressFill.style.width = `${tree.progress}%`;
  // Use the moving network when the d3 library loaded; otherwise keep
  // the simpler static tree so the page still works.
  if (window.d3) {
    drawProgressNetwork(tree, sproutIndex);
  } else {
    drawProgressTree(tree, sproutIndex);
  }
  if (tree.current_step) {
    treeCurrentStep.hidden = false;
    treeStepNumber.textContent = `Step ${tree.completed_count + 1} of ${tree.total_steps}`;
    treeStepTitle.textContent = tree.current_step.title;
    treeStepDescription.textContent = tree.current_step.description;
    treeStepWhy.textContent = shortWhy(tree.current_step.why);
    treeStepTip.textContent = tree.current_step.tip || "";
    treeStepTipContainer.hidden = !tree.current_step.tip;
    treeStepTime.textContent = tree.current_step.time ? `About ${tree.current_step.time}` : "";
    treeStepTime.hidden = !tree.current_step.time;
    const how = Array.isArray(tree.current_step.how) ? tree.current_step.how : [];
    treeStepHow.replaceChildren(...how.map((item) => createElement("li", "", item)));
    treeStepHowContainer.hidden = how.length === 0;
    treeStepGuideButton.hidden = how.length > 0;
    treeStepGuideButton.disabled = false;
    treeStepGuideButton.textContent = "How do I do this?";
    treeStepTasks.replaceChildren();
    const tasks = Array.isArray(tree.current_step.tasks) ? tree.current_step.tasks : [];
    for (const [index, task] of tasks.entries()) {
      const taskItem = document.createElement("li");
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(index + 1);
      checkbox.addEventListener("change", updateTreeChecklist);
      const taskText = document.createElement("span");
      taskText.textContent = task;
      label.append(checkbox, taskText);
      taskItem.append(label);
      treeStepTasks.append(taskItem);
    }
    treeCompleteButton.hidden = false;
    updateTreeChecklist();
  } else {
    treeCurrentStep.hidden = true;
    treeFinished.hidden = false;
    treeCompleteButton.hidden = true;
  }
  treeFinished.hidden = !tree.finished;
  treeAskHelpButton.hidden = tree.finished;
  treeAdjustButton.hidden = false;
  treeStartNewButton.hidden = false;
  confirmingUndo = false;
  treeUndoButton.textContent = "Undo last step";
  treeUndoButton.hidden = !(tree.completed_count > 0);
  refreshLesson(tree);
};

const loadProgressTree = async () => {
  if (progressTreeRequest) return progressTreeRequest;
  treeStatus.textContent = "Loading your progress tree...";
  treeEmptyState.hidden = true;
  progressTreeRequest = (async () => {
    try {
      const response = await fetch("/api/progress-tree", { cache: "no-store" });
      const result = await readApiResponse(response, "Progress tree");
      if (!response.ok) throw new Error(result.error || "Could not load your progress tree.");
      useSavedNetworkStyle(result.network_style);
      useSavedAppearance(result.appearance);
      useSavedProofMode(result.proof_mode);
      renderProgressTree(result.tree);
      autoplayTimelapse();
      setupReminders(result.reminders_key);
      showDevToolsButton(result.dev === true);
    } catch (error) {
      treeStatus.textContent = error.message;
      treeEmptyState.hidden = false;
      treeView.hidden = true;
      setHomePanelOpen(true);
    } finally {
      progressTreeRequest = null;
    }
  })();
  return progressTreeRequest;
};

const postProgressTree = async (body) => {
  const response = await fetch("/api/progress-tree", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // "Too many requests" that only needs a short wait: nginx's per-minute
  // limit (a plain page, not JSON) or the AI's (the server says retry).
  // The error says so, and the interview tries again by itself.
  const isJson = (response.headers.get("Content-Type") || "").toLowerCase().includes("application/json");
  if (response.status === 429 && !isJson) {
    const error = new Error("The coach needs a minute. Pick your answer again in a moment.");
    error.retry = true;
    throw error;
  }
  const result = await readApiResponse(response, "Progress tree");
  if (!response.ok) {
    if (result.tree) renderProgressTree(result.tree);
    // A feature of Osiris Plus (lua/osiris/plus.lua): show what Plus is.
    if (result.plus_required && typeof openPlus === "function") openPlus(result.plus_required);
    const error = new Error(result.error || "Could not update your progress tree.");
    error.retry = response.status === 429 && result.retry === true;
    error.proofRejected = result.proof_rejected === true || result.proof_required === true;
    // Proof (js/step-proof.js): the saved way changed on another device,
    // or how long the timer still has to run.
    error.proofMode = result.proof_mode;
    error.waitLeft = result.wait_left;
    throw error;
  }
  renderProgressTree(result.tree);
  return result;
};

const startProgressTree = async () => {
  treeCreateButton.disabled = true;
  treeStatus.textContent = "Preparing your personalized skill-tree interview...";
  treeAssistantOpen = true;
  try {
    await postProgressTree({ action: "begin" });
    treeInterviewChoices.querySelector("button")?.focus();
  } catch (error) {
    treeStatus.textContent = error.message;
  } finally {
    treeCreateButton.disabled = false;
  }
};

const startNewProgressTree = async () => {
  treeStartNewButton.disabled = true;
  treeStatus.textContent = "Starting the interview for your new goal...";
  treeAssistantOpen = true;
  try {
    await postProgressTree({ action: "start_new" });
    treeInterviewChoices.querySelector("button")?.focus();
  } catch (error) {
    treeStatus.textContent = error.message;
  } finally {
    treeStartNewButton.disabled = false;
  }
};

const sendTreeAnswer = async (choice, { custom = false } = {}) => {
  const answerNumber = (progressTreeState?.conversation || [])
    .filter((message) => message.role === "user").length + 1;
  const choiceButtons = [...treeInterviewChoices.querySelectorAll("button, input")];
  for (const button of choiceButtons) button.disabled = true;
  // The pulsing dots (and the growing sprout after the last answer) say
  // the coach is working; screen readers get the words.
  treeChatStatus.textContent = "";
  treeChat.setAttribute("aria-busy", "true");
  treeAssistant.classList.add("is-thinking");
  // The last answer makes the AI build the whole path, which takes a
  // little while: show a seed growing into a sprout meanwhile.
  if (answerNumber >= 10) {
    treeInterviewChoices.hidden = true;
    treeChat.replaceChildren(growingPathPicture());
  }
  try {
    const body = { action: "interview_answer", choice };
    if (custom) body.custom = true;
    const result = await postWithPatience(body);
    if (result.created) {
      treeAssistantOpen = false;
      treeAssistant.hidden = true;
      treeChatStatus.textContent = "";
      treeStatus.textContent = "Your personalized skill tree is ready. Here is the step to focus on now.";
      // Fly into the new goal and point at today's step (js/goal-born.js).
      playGoalBorn();
    } else {
      treeChatStatus.textContent = "";
      treeInterviewChoices.querySelector("button")?.focus();
    }
  } catch (error) {
    treeAssistant.classList.remove("is-thinking");
    treeChat.removeAttribute("aria-busy");
    // Put the question back if the growing picture replaced it.
    if (answerNumber >= 10) renderTreeConversation(progressTreeState?.conversation || []);
    treeChatStatus.textContent = error.message;
    for (const button of treeInterviewChoices.querySelectorAll("button, input")) button.disabled = false;
  }
};

// Answering very quickly can hit a "too many requests" limit. Instead of
// an error, the interview waits and tries again by itself, and shows a
// silly line about what the coach is up to meanwhile. It gives up after
// about a minute and a half, and then shows a normal error.
const PATIENCE_LINES = [
  "Cooking up your goal...",
  "Gathering the best ideas...",
  "Sharpening the coach's pencil...",
  "Watering your seed...",
  "Asking the wise old owl...",
  "Polishing your first step...",
  "Stretching before the big plan...",
  "Mixing motivation and coffee...",
  "Counting all the tiny steps...",
  "Untangling the to-do spaghetti...",
  "Warming up the brain cells...",
  "Planting a few good habits...",
  "Drawing your treasure map...",
  "Tuning the motivation engine...",
  "Brewing a fresh pot of ideas...",
  "Teaching your sprout to grow...",
  "Packing your backpack for the journey...",
  "Stacking the stepping stones...",
  "Lacing up the coach's sneakers...",
  "Loading extra willpower...",
  "Fluffing up the clouds of focus...",
  "Finding the shortcut, not the cheat...",
  "Feeding the streak dragon...",
  "Charging the inspiration batteries...",
  "Folding your plan into a paper plane...",
  "Calibrating the hype meter...",
  "Rolling out the red carpet for day one...",
  "Measuring twice, planning once...",
  "Whispering to your future self...",
  "Sprinkling a little magic on top...",
];

const patienceTimers = [];
const stopPatienceLines = () => {
  while (patienceTimers.length) window.clearInterval(patienceTimers.pop());
  treeAssistant.classList.remove("is-patient");
};
const startPatienceLines = () => {
  if (patienceTimers.length) return;
  treeAssistant.classList.add("is-patient");
  let index = Math.floor(Math.random() * PATIENCE_LINES.length);
  const show = () => {
    treeChatStatus.textContent = PATIENCE_LINES[index % PATIENCE_LINES.length];
    treeChatStatus.classList.remove("is-new-line");
    void treeChatStatus.offsetWidth;
    treeChatStatus.classList.add("is-new-line");
    index += 1;
  };
  show();
  patienceTimers.push(window.setInterval(show, 2600));
};

const postWithPatience = async (body) => {
  const waits = [4000, 6000, 8000, 10000, 12000, 15000, 15000, 15000];
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await postProgressTree(body);
      } catch (error) {
        if (!error.retry || attempt >= waits.length) throw error;
        startPatienceLines();
        await new Promise((resolve) => window.setTimeout(resolve, waits[attempt]));
      }
    }
  } finally {
    stopPatienceLines();
  }
};

const growingPathPicture = () => {
  const box = document.createElement("div");
  box.className = "tree-growing";
  box.innerHTML = `
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <ellipse class="tree-growing-soil" cx="60" cy="100" rx="34" ry="7"></ellipse>
      <path class="tree-growing-stem" d="M60 98 C60 80 58 66 60 46"></path>
      <path class="tree-growing-leaf is-left" d="M59 70 C46 68 38 58 38 48 C50 50 58 58 59 70Z"></path>
      <path class="tree-growing-leaf is-right" d="M61 58 C74 56 82 46 82 36 C70 38 62 46 61 58Z"></path>
      <circle class="tree-growing-bud" cx="60" cy="44" r="5"></circle>
    </svg>
    <b>Growing your path</b>
    <span>Your coach is planning every step. This takes a few seconds.</span>`;
  return box;
};

const sendTreeMessage = async (message, action = treeChatAction) => {
  const content = message.trim();
  if (!content) return;
  treeChatSendButton.disabled = true;
  treeChatInput.disabled = true;
  treeChatStatus.textContent = "Your AI coach is thinking...";
  try {
    const result = await postProgressTree({ action, message: content });
    treeChatAction = action === "adjust" && !result.adjusted ? "adjust" : "chat";
    treeAssistantOpen = true;
    treeAssistant.hidden = false;
    renderTreeConversation(result.tree.conversation || []);
    treeChatInput.value = "";
    if (result.created) {
      treeStatus.textContent = "Your personalized path is ready. Your first step is waiting.";
    }
    if (result.adjusted) {
      treeStatus.textContent = "Your path has been adjusted. Your completed steps are still growing with you.";
    }
    treeChatStatus.textContent = "";
  } catch (error) {
    treeChatStatus.textContent = error.message;
  } finally {
    treeChatSendButton.disabled = false;
    treeChatInput.disabled = false;
    treeChatInput.focus();
  }
};

const treeActions = document.querySelector(".tree-actions");

treeCreateButton.addEventListener("click", startProgressTree);
treeStartNewButton.addEventListener("click", startNewProgressTree);

// Finishing a step sends the ticked tasks and the proof from the lesson,
// in the way picked in Settings (js/step-proof.js, lua/osiris/step_proof.lua):
// proof = { proofMode, proof: "what I did", photo: "data:...", held: true }.
// When the proof isn't enough the answer is 422 with a friendly nudge as
// the error, and nothing is saved. Returns the server's answer
// (coach_reply is the coach's cheer), or throws with error.proofRejected.
const completeTreeStep = async (proof) => {
  if (!progressTreeState?.current_step) return null;
  completingTreeStep = true;
  updateTreeChecklist();
  treeStatus.textContent = "Growing your progress tree...";
  try {
    const result = await postProgressTree({
      action: "complete",
      expectedStep: progressTreeState.completed_count,
      // Finishing a step also counts as today's check-in.
      day: localDay(),
      checkedTasks: [...treeStepTasks.querySelectorAll("input[type='checkbox']:checked")]
        .map((checkbox) => Number(checkbox.value)),
      ...proof,
    });
    treeStatus.textContent = result.completed
      ? "Step complete. A new branch has grown!"
      : "";
    if (result.completed) {
      celebrateStep(treeCompleteButton);
      window.osirisNative?.haptic("success");
    }
    return result;
  } catch (error) {
    treeStatus.textContent = error.message;
    throw error;
  } finally {
    completingTreeStep = false;
    updateTreeChecklist();
  }
};

// The old panel button (kept hidden) opens the lesson, which asks for the line.
treeCompleteButton.addEventListener("click", () => {
  if (typeof openLesson === "function") openLesson();
});

treeStepGuideButton.addEventListener("click", async () => {
  if (!progressTreeState?.current_step) return;
  treeStepGuideButton.disabled = true;
  treeStepGuideButton.textContent = "Asking your AI coach...";
  try {
    await postProgressTree({ action: "step_guide", expectedStep: progressTreeState.completed_count });
  } catch (error) {
    treeStatus.textContent = error.message;
    treeStepGuideButton.disabled = false;
    treeStepGuideButton.textContent = "How do I do this?";
  }
});

treeUndoButton.addEventListener("click", async () => {
  const tree = progressTreeState;
  if (!tree?.exists || !(tree.completed_count > 0)) return;
  const lastStep = tree.completed?.[tree.completed_count - 1];
  if (!confirmingUndo) {
    confirmingUndo = true;
    treeUndoButton.textContent = `Click again to undo "${lastStep?.title || "the last step"}"`;
    return;
  }
  treeUndoButton.disabled = true;
  treeStatus.textContent = "Undoing the step...";
  try {
    await postProgressTree({ action: "undo_step", expectedStep: tree.completed_count, day: localDay() });
    treeStatus.textContent = "Step undone. It's your current step again.";
  } catch (error) {
    treeStatus.textContent = error.message;
  } finally {
    treeUndoButton.disabled = false;
  }
});

// A page left open overnight should notice that a new day began.
const refreshStreakIfVisible = () => {
  if (document.visibilityState === "visible" && progressTreeState?.exists) renderStreak(progressTreeState);
};
document.addEventListener("visibilitychange", refreshStreakIfVisible);
window.addEventListener("focus", refreshStreakIfVisible);

treeAskHelpButton.addEventListener("click", () => {
  const step = progressTreeState?.current_step;
  if (!step) return;
  treeAssistantOpen = true;
  treeAssistant.hidden = false;
  treeChatAction = "chat";
  sendTreeMessage(`I'm working on "${step.title}". Could you help me figure out a manageable way to approach it?`, "help");
});

treeAdjustButton.addEventListener("click", () => {
  treeAssistantOpen = true;
  treeAssistant.hidden = false;
  treeChatAction = "adjust";
  sendTreeMessage("I'd like to adjust my path. Please ask what has changed or what is not working before suggesting a revised set of future steps.", "adjust");
});

treeChatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  sendTreeMessage(treeChatInput.value);
});

treeChatCloseButton.addEventListener("click", () => {
  treeAssistantOpen = false;
  treeAssistant.hidden = true;
});
