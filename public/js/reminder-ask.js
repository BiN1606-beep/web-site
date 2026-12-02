// "Want a nudge tomorrow?": asked once, right after you finish a daily step
// for the first time, because a reminder is what brings most people back on
// day two. Picking a time turns on the same reminder as Settings > Reminders
// (js/reminders.js does the real work), so it works for web push in the
// browser and for the phone app's own notifications alike.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

const REMINDER_ASKED_KEY = "osiris-reminder-asked";

const reminderAskDialog = document.createElement("dialog");
reminderAskDialog.className = "reminder-ask";
reminderAskDialog.setAttribute("aria-labelledby", "reminder-ask-title");
document.body.append(reminderAskDialog);

const reminderAskedBefore = () => {
  try { return localStorage.getItem(REMINDER_ASKED_KEY) === "yes"; } catch { return false; }
};
const rememberReminderAsked = () => {
  try { localStorage.setItem(REMINDER_ASKED_KEY, "yes"); } catch { /* storage may be blocked */ }
};

// Reminders are only offered where they can work (Settings shows the row),
// and not to someone who already has them on.
const remindersCanBeAsked = () => !reminderRow.hidden && reminderToggle.textContent.trim() === "Turn on";

const hourLabel = (hour) => new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const closeReminderAsk = () => {
  if (reminderAskDialog.open) reminderAskDialog.close();
};

const showReminderAsk = () => {
  rememberReminderAsked();
  // Same time tomorrow is the easiest promise to keep; the other times
  // are there for people who did this at an odd hour.
  const now = Math.min(23, Math.max(6, new Date().getHours()));
  const hours = [...new Set([now, 8, 12, 18, 20])].slice(0, 4).sort((a, b) => a - b);

  const bell = document.createElement("div");
  bell.className = "reminder-ask-bell";
  bell.setAttribute("aria-hidden", "true");
  bell.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.4 15.4A1 1 0 0 0 5.3 17h13.4a1 1 0 0 0 .9-1.6L18 12.6V9a6 6 0 0 0-6-6Z"/><path d="M9.5 19a2.5 2.5 0 0 0 5 0"/></svg>';
  const title = document.createElement("h2");
  title.id = "reminder-ask-title";
  title.textContent = "Want a nudge tomorrow?";
  const text = document.createElement("p");
  text.textContent = "Only on days your step isn't done yet.";
  const times = document.createElement("div");
  times.className = "reminder-ask-times";
  const status = document.createElement("p");
  status.className = "reminder-ask-status";
  status.setAttribute("role", "status");

  for (const hour of hours) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = hour === now ? "save-button game-button" : "profile-secondary-button";
    button.textContent = hourLabel(hour);
    button.addEventListener("click", async () => {
      // The Settings controls do the rest: the hour first, then "Turn on",
      // which asks the browser or phone for permission.
      reminderHour.value = String(hour);
      try { localStorage.setItem(REMINDER_HOUR_STORAGE, reminderHour.value); } catch { /* storage may be blocked */ }
      reminderToggle.click();
      status.textContent = "Setting it up...";
      const deadline = Date.now() + 15000;
      while (reminderToggle.disabled && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
      }
      if (reminderToggle.textContent.trim() === "Turn off") {
        status.textContent = `See you tomorrow at ${hourLabel(hour)}.`;
        window.osirisNative?.haptic("success");
        window.setTimeout(closeReminderAsk, 1200);
      } else {
        status.textContent = reminderHint.textContent || "Reminders couldn't be turned on. You can try again in Settings.";
      }
    });
    times.append(button);
  }

  const later = document.createElement("button");
  later.type = "button";
  later.className = "reminder-ask-later";
  later.textContent = "Not now";
  later.addEventListener("click", closeReminderAsk);

  reminderAskDialog.replaceChildren(bell, title, text, times, status, later);
  reminderAskDialog.showModal();
};

// Waits until the lesson and the orb are closed, so it never covers the
// moment you finish something. The orb opens a moment after the lesson
// closes (js/topaz.js), so wait a little longer than that before looking.
const showReminderAskWhenClear = () => {
  const busy = document.querySelector("dialog.lesson[open], dialog.orb-dialog[open]");
  if (busy) {
    busy.addEventListener("close", () => window.setTimeout(showReminderAskWhenClear, 1100), { once: true });
    return;
  }
  if (!reminderAskDialog.open && remindersCanBeAsked()) showReminderAsk();
};

// streak.js says "osiris:streak" each time the streak is drawn. When today
// turns from not done to done, the daily step was just finished.
let reminderAskDoneToday = null;
document.addEventListener("osiris:streak", (event) => {
  const done = Boolean(event.detail?.checkedInToday);
  const justDone = reminderAskDoneToday === false && done;
  reminderAskDoneToday = done;
  if (!justDone || reminderAskedBefore()) return;
  // The orb for this step arrives with the same answer; give it a moment
  // to open first, then wait for it.
  window.setTimeout(showReminderAskWhenClear, 800);
});

closeOnOutsideTap(reminderAskDialog, closeReminderAsk);
